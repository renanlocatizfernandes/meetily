//! Suggests who is who from what people say ("meu nome é Ana", "obrigada,
//! Maria"). Everything is a suggestion the user confirms: nothing here renames
//! a speaker, and nothing logs transcript content.

use std::collections::HashMap;

use once_cell::sync::Lazy;
use regex::Regex;
use serde::Serialize;
use sqlx::Row;
use tauri::Manager;

use crate::database::repositories::transcript::TranscriptsRepository;

/// One transcript segment in order, as the suggester needs it.
#[derive(Debug, Clone)]
pub struct Turn {
    pub speaker_key: String,
    pub label: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SpeakerNameSuggestion {
    pub speaker_key: String,
    /// Current label, e.g. "Pessoa 2".
    pub label: String,
    pub name: String,
    /// 0.0 to 1.0.
    pub confidence: f32,
    /// Short explanation in pt-BR for the confirmation prompt.
    pub reason: String,
    /// The words that gave the name away, shortened ("…meu nome é Carla e…").
    /// Shown only on this computer, never logged. Empty for elimination.
    pub excerpt: String,
}

const NAME: &str = r"(\p{Lu}[\p{L}]{1,19})";
const MIN_CONFIDENCE: f32 = 0.4;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Evidence {
    Introduced,
    Thanked,
    Addressed,
    HandedOver,
}

impl Evidence {
    fn reason(self) -> &'static str {
        match self {
            Evidence::Introduced => "Disse o próprio nome",
            Evidence::Thanked => "Foi agradecida(o) pelo nome logo depois de falar",
            Evidence::Addressed => "Foi chamada(o) pelo nome antes de responder",
            Evidence::HandedOver => "Recebeu a palavra pelo nome e falou em seguida",
        }
    }
}

const REASON_ONLY_ONE_LEFT: &str = "É a única pessoa dos participantes que ainda não tem voz";
const REASON_PARTICIPANT_SUFFIX: &str = " · está nos participantes";

static INTRODUCED: Lazy<Regex> = Lazy::new(|| {
    Regex::new(&format!(
        r"(?i:meu nome (?:completo )?(?:é|e)|me chamo|aqui (?:é|e) (?:o|a)|aqui quem fala (?:é|e)|meu nome:)\s+{NAME}"
    ))
    .unwrap()
});
static INTRODUCED_WEAK: Lazy<Regex> =
    Lazy::new(|| Regex::new(&format!(r"(?i:\bsou (?:o|a))\s+{NAME}")).unwrap());
static THANKED: Lazy<Regex> = Lazy::new(|| {
    Regex::new(&format!(r"(?i:obrigad[oa]|valeu|agrade[cç]o)[,\s]+{NAME}")).unwrap()
});
static ADDRESSED_AFTER_GREETING: Lazy<Regex> = Lazy::new(|| {
    Regex::new(&format!(
        r"(?i:\boi|\bol[aá]|bom dia|boa tarde|boa noite|\bfala|\be a[ií]|vamos l[aá]|tudo bem)[,\s]+{NAME}"
    ))
    .unwrap()
});
static ADDRESSED_QUESTION: Lazy<Regex> = Lazy::new(|| {
    Regex::new(&format!(
        r"(?:^|[.!?]\s+){NAME},\s+(?i:o que|como|voc[eê]|pode|poderia|qual|quer|tem|consegue|me conta|vamos)"
    ))
    .unwrap()
});

/// Giving the floor to someone: "passo a palavra para a Carla", "sua vez, Rui".
static HANDED_OVER: Lazy<Regex> = Lazy::new(|| {
    Regex::new(&format!(
        r"(?i:passo a palavra (?:para|pra|pro)|(?:vou )?passar a palavra (?:para|pra|pro)|passo (?:para|pra|pro)|vou passar (?:para|pra|pro)|com a palavra|agora (?:é|e) (?:com )?(?:o|a)|sua vez|tua vez|deixo com|fica com)(?:\s+(?i:o|a))?[,:\s]+{NAME}"
    ))
    .unwrap()
});
/// The same, with the name first: "Carla, com você", "Rui, sua vez".
static HANDED_OVER_NAME_FIRST: Lazy<Regex> = Lazy::new(|| {
    Regex::new(&format!(
        r"(?:^|[.!?]\s+){NAME},\s+(?i:com voc[eê]|contigo|sua vez|tua vez|(?:é|e) com voc[eê]|pode (?:falar|continuar|seguir|come[cç]ar)|fica com voc[eê]|a palavra (?:é|e) sua)"
    ))
    .unwrap()
});

/// Capitalized words that are not names.
const NOT_NAMES: &[&str] = &[
    "bom", "boa", "bem", "oi", "olá", "ola", "obrigado", "obrigada", "então", "entao", "tudo",
    "você", "voce", "pessoal", "gente", "sim", "não", "nao", "ok", "eu", "ele", "ela", "senhor",
    "senhora", "doutor", "doutora", "dr", "dra", "time", "equipe", "galera", "todos", "todas",
    "claro", "certo", "pois", "mas", "agora", "hoje", "ontem", "amanhã", "amanha", "aqui", "lá",
    "la", "bora", "valeu", "legal", "ótimo", "otimo", "perfeito", "desculpa", "desculpe", "por",
    "para", "com", "que", "como", "quando", "onde", "porque", "sobre", "também", "tambem",
    // Fillers that open a sentence like a vocative ("Olha, você pode…").
    "olha", "beleza", "enfim", "show", "nossa", "cara", "tipo", "veja", "escuta", "opa", "pronto",
    "exato", "isso", "entendi", "bacana", "tranquilo", "massa", "uai", "poxa",
    // What a hand-over phrase can point at besides a person ("passo para a próxima").
    "próxima", "próximo", "proxima", "proximo", "frente", "slide", "pauta", "parte", "etapa",
    "fase", "tela", "vez", "palavra", "deus",
];

/// An all-caps word of two or more letters is an acronym ("CPU", "API",
/// "OCI"), not a name.
fn is_acronym(word: &str) -> bool {
    word.chars().filter(|c| c.is_alphabetic()).count() >= 2 && !word.chars().any(|c| c.is_lowercase())
}

fn plausible_name(word: &str) -> bool {
    !is_acronym(word) && !NOT_NAMES.contains(&word.to_lowercase().as_str())
}

/// Names a pattern found, each with the shortened words around the match.
fn names_in<'a>(re: &'a Regex, text: &'a str) -> impl Iterator<Item = (String, String)> + 'a {
    re.captures_iter(text)
        .filter_map(|caps| {
            let whole = caps.get(0)?;
            let name = caps.get(1)?.as_str().to_string();
            Some((name, excerpt(text, whole.start(), whole.end())))
        })
        .filter(|(name, _)| plausible_name(name))
}

/// Characters kept on each side of the match in an excerpt.
const EXCERPT_CONTEXT: usize = 30;

/// The match plus a little context on each side, cut at whole characters and
/// marked with "…" where it was shortened.
fn excerpt(text: &str, start: usize, end: usize) -> String {
    let before: Vec<(usize, char)> = text[..start].char_indices().collect();
    let from = before.len().checked_sub(EXCERPT_CONTEXT).map_or(0, |index| before[index].0);
    let after_end = text[end..]
        .char_indices()
        .nth(EXCERPT_CONTEXT)
        .map_or(text.len(), |(offset, _)| end + offset);
    let mut out = String::new();
    if from > 0 {
        out.push('…');
    }
    out.push_str(text[from..after_end].trim());
    if after_end < text.len() {
        out.push('…');
    }
    out
}

/// Compares speaker keys; a missing neighbour (no different speaker around)
/// yields no vote.
fn previous_other(turns: &[Turn], index: usize) -> Option<&Turn> {
    turns[..index].iter().rev().find(|t| t.speaker_key != turns[index].speaker_key)
}

fn next_other(turns: &[Turn], index: usize) -> Option<&Turn> {
    turns[index + 1..].iter().find(|t| t.speaker_key != turns[index].speaker_key)
}

/// Suggests names for speakers whose label is still the default "Pessoa N".
/// `already_named` holds the keys the user has already renamed. Microphone
/// voices are the person at this computer ("Você"), so they get none.
pub fn suggest(turns: &[Turn], already_named: &dyn Fn(&str) -> bool) -> Vec<SpeakerNameSuggestion> {
    let eligible = |turn: &Turn| {
        turn.label.starts_with("Pessoa")
            && !crate::database::repositories::transcript::is_mic_key(&turn.speaker_key)
            && !already_named(&turn.speaker_key)
    };

    // (speaker_key, name) -> (confidence so far, strongest evidence, strongest weight, its excerpt)
    let mut votes: HashMap<(String, String), (f32, Evidence, f32, String)> = HashMap::new();
    let mut vote = |turn: &Turn, (name, excerpt): (String, String), weight: f32, evidence: Evidence| {
        if !eligible(turn) {
            return;
        }
        let entry = votes
            .entry((turn.speaker_key.clone(), name))
            .or_insert((0.0, evidence, 0.0, String::new()));
        entry.0 = 1.0 - (1.0 - entry.0) * (1.0 - weight);
        if weight > entry.2 {
            entry.1 = evidence;
            entry.2 = weight;
            entry.3 = excerpt;
        }
    };

    for (i, turn) in turns.iter().enumerate() {
        for found in names_in(&INTRODUCED, &turn.text) {
            vote(turn, found, 0.9, Evidence::Introduced);
        }
        for found in names_in(&INTRODUCED_WEAK, &turn.text) {
            vote(turn, found, 0.55, Evidence::Introduced);
        }
        for found in names_in(&THANKED, &turn.text) {
            if let Some(other) = previous_other(turns, i) {
                vote(other, found, 0.45, Evidence::Thanked);
            }
        }
        for found in names_in(&ADDRESSED_AFTER_GREETING, &turn.text)
            .chain(names_in(&ADDRESSED_QUESTION, &turn.text))
        {
            if let Some(other) = next_other(turns, i) {
                vote(other, found, 0.45, Evidence::Addressed);
            }
        }
        // Handing over the floor is a stronger cue than a greeting: whoever
        // speaks next was invited to.
        for found in names_in(&HANDED_OVER, &turn.text)
            .chain(names_in(&HANDED_OVER_NAME_FIRST, &turn.text))
        {
            if let Some(other) = next_other(turns, i) {
                vote(other, found, 0.55, Evidence::HandedOver);
            }
        }
    }

    // Best name per speaker, reduced when a second name competes closely.
    let mut per_speaker: HashMap<&str, Vec<(&str, f32, Evidence, &str)>> = HashMap::new();
    for ((key, name), (confidence, evidence, _, excerpt)) in &votes {
        per_speaker.entry(key).or_default().push((name, *confidence, *evidence, excerpt));
    }
    let mut chosen: Vec<(String, String, f32, Evidence, String)> = Vec::new();
    for (key, mut names) in per_speaker {
        names.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.cmp(b.0)));
        let (name, mut confidence, evidence, excerpt) = names[0];
        if let Some(second) = names.get(1) {
            if confidence - second.1 < 0.15 {
                confidence -= 0.2;
            }
        }
        if confidence >= MIN_CONFIDENCE {
            chosen.push((key.to_string(), name.to_string(), confidence, evidence, excerpt.to_string()));
        }
    }

    // One name belongs to one speaker: the most confident wins.
    chosen.sort_by(|a, b| b.2.total_cmp(&a.2).then_with(|| a.0.cmp(&b.0)));
    let mut used_names: Vec<String> = Vec::new();
    let mut result = Vec::new();
    for (key, name, confidence, evidence, excerpt) in chosen {
        let lowered = name.to_lowercase();
        if used_names.contains(&lowered) {
            continue;
        }
        used_names.push(lowered);
        let label = turns
            .iter()
            .find(|t| t.speaker_key == key)
            .map(|t| t.label.clone())
            .unwrap_or_default();
        result.push(SpeakerNameSuggestion {
            speaker_key: key,
            label,
            name,
            confidence: (confidence.min(0.95) * 100.0).round() / 100.0,
            reason: evidence.reason().to_string(),
            excerpt,
        });
    }
    result.sort_by(|a, b| a.label.cmp(&b.label).then_with(|| a.speaker_key.cmp(&b.speaker_key)));
    result
}

fn fold_name(name: &str) -> String {
    crate::organize::text::fold(name.trim())
}

fn first_word(folded: &str) -> &str {
    folded.split_whitespace().next().unwrap_or("")
}

/// "Carla" and "Carla Souza" are the same person; so are "carla" and "Carla".
fn same_person(a: &str, b: &str) -> bool {
    let (a, b) = (fold_name(a), fold_name(b));
    if a.is_empty() || b.is_empty() {
        return false;
    }
    a == b
        || (!a.contains(' ') && a == first_word(&b))
        || (!b.contains(' ') && b == first_word(&a))
}

/// A label somebody chose: not "Pessoa N", "Você", the channel name or "Participante".
fn chosen_label(label: &str) -> bool {
    let lowered = label.trim().to_lowercase();
    !crate::database::repositories::transcript::is_default_speaker_label(label)
        && !matches!(lowered.as_str(), "system" | "participante" | "participantes")
}

/// Uses the meeting's participant list (`participants`) on top of what was said:
///
/// - a first name heard in the call that belongs to exactly one participant
///   becomes that participant's full name, with more confidence;
/// - when exactly one frequent unnamed voice and exactly one participant
///   without a voice are left, they are suggested for each other.
///
/// `me` holds the names of the person at this computer: their participant
/// entry is the microphone, never a voice of the call.
pub fn with_participants(
    mut suggestions: Vec<SpeakerNameSuggestion>,
    turns: &[Turn],
    participants: &[String],
    me: &[String],
    already_named: &dyn Fn(&str) -> bool,
) -> Vec<SpeakerNameSuggestion> {
    let participants: Vec<&String> = participants.iter().filter(|name| !name.trim().is_empty()).collect();
    if participants.is_empty() {
        return suggestions;
    }
    let mut claimed: Vec<String> = me.iter().filter(|name| !name.trim().is_empty()).cloned().collect();
    for turn in turns {
        if chosen_label(&turn.label) && !claimed.contains(&turn.label) {
            claimed.push(turn.label.clone());
        }
    }
    let is_claimed = |person: &str| claimed.iter().any(|name| same_person(name, person));

    for item in &mut suggestions {
        let heard = fold_name(&item.name);
        let matches: Vec<&&String> = participants
            .iter()
            .filter(|person| {
                let folded = fold_name(person);
                folded == heard || first_word(&folded) == heard
            })
            .collect();
        if let [person] = matches.as_slice() {
            if !is_claimed(person) {
                item.name = person.trim().to_string();
                item.confidence = ((item.confidence + 0.15).min(0.95) * 100.0).round() / 100.0;
                item.reason.push_str(REASON_PARTICIPANT_SUFFIX);
            }
        }
    }

    // Elimination. Voices with only a few lines are left out, as in the
    // Conversa (`buildTurns`): they are usually noise or a split of a voice.
    let mut counts: HashMap<&str, usize> = HashMap::new();
    let mut system_lines = 0usize;
    for turn in turns {
        let key = turn.speaker_key.trim();
        if turn.text.trim().is_empty()
            || key.is_empty()
            || key == "system"
            || key == "unknown"
            || crate::database::repositories::transcript::is_mic_key(key)
        {
            continue;
        }
        *counts.entry(key).or_default() += 1;
        system_lines += 1;
    }
    // Same rule as `minorVoiceThreshold` in lib/workspace.ts: 3 lines or 3% of the call.
    let threshold = 3usize.max((system_lines * 3).div_ceil(100));
    let mut open_voices: Vec<&str> = counts
        .iter()
        .filter(|(key, count)| {
            **count >= threshold
                && !already_named(key)
                && !suggestions.iter().any(|item| item.speaker_key == **key)
                && turns
                    .iter()
                    .find(|turn| turn.speaker_key.trim() == **key)
                    .is_some_and(|turn| turn.label.starts_with("Pessoa"))
        })
        .map(|(key, _)| *key)
        .collect();
    open_voices.sort_unstable();
    let open_people: Vec<&&String> = participants
        .iter()
        .filter(|person| !is_claimed(person) && !suggestions.iter().any(|item| same_person(&item.name, person)))
        .collect();
    if let ([key], [person]) = (open_voices.as_slice(), open_people.as_slice()) {
        let label = turns
            .iter()
            .find(|turn| turn.speaker_key.trim() == *key)
            .map(|turn| turn.label.clone())
            .unwrap_or_default();
        suggestions.push(SpeakerNameSuggestion {
            speaker_key: key.to_string(),
            label,
            name: person.trim().to_string(),
            confidence: 0.5,
            reason: REASON_ONLY_ONE_LEFT.to_string(),
            excerpt: String::new(),
        });
    }
    suggestions.sort_by(|a, b| a.label.cmp(&b.label).then_with(|| a.speaker_key.cmp(&b.speaker_key)));
    suggestions
}

/// Reads a saved meeting and suggests names for its unnamed speakers.
#[tauri::command]
pub async fn api_suggest_speaker_names(
    app: tauri::AppHandle<tauri::Wry>,
    meeting_id: String,
) -> Result<Vec<SpeakerNameSuggestion>, String> {
    let Some(state) = app.try_state::<crate::state::AppState>() else {
        return Ok(Vec::new());
    };
    let pool = state.db_manager.pool();
    let rows = sqlx::query(
        "SELECT transcript, speaker, speaker_key FROM transcripts
         WHERE meeting_id = ? AND speaker_key IS NOT NULL
         ORDER BY audio_start_time IS NULL, audio_start_time, rowid",
    )
    .bind(&meeting_id)
    .fetch_all(pool)
    .await
    .map_err(|_| "Não foi possível ler a transcrição.".to_string())?;
    let aliases = TranscriptsRepository::speaker_aliases(pool, &meeting_id)
        .await
        .unwrap_or_default();
    let turns: Vec<Turn> = rows
        .iter()
        .filter_map(|row| {
            let text: String = row.try_get("transcript").ok()?;
            let speaker_key: String = row.try_get("speaker_key").ok()?;
            let label: String = row.try_get::<Option<String>, _>("speaker").ok().flatten().unwrap_or_default();
            Some(Turn { speaker_key, label, text })
        })
        .collect();
    let participants: Vec<String> = sqlx::query_scalar("SELECT name FROM meeting_participants WHERE meeting_id = ?")
        .bind(&meeting_id)
        .fetch_all(pool)
        .await
        .unwrap_or_default();
    let me: Vec<String> = crate::workspace::load_settings(pool)
        .await
        .map(|settings| std::iter::once(settings.user_name).chain(settings.user_aliases).collect())
        .unwrap_or_default();
    // Matching is pure CPU over the whole transcript: keep it off the async workers.
    // Saving a meeting stores the default "Pessoa N" as the voice's name too:
    // only a name somebody chose counts as already named.
    let named = move |key: &str| {
        aliases
            .get(key)
            .is_some_and(|name| !crate::database::repositories::transcript::is_default_speaker_label(name))
    };
    tokio::task::spawn_blocking(move || {
        let found = suggest(&turns, &named);
        with_participants(found, &turns, &participants, &me, &named)
    })
    .await
    .map_err(|_| "Não foi possível analisar a transcrição.".to_string())
}

/// One segment of the recording in progress, as the live transcript holds it.
#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveTurn {
    pub speaker_key: String,
    pub label: String,
    pub text: String,
}

/// The most recent segments looked at during a recording: enough for the
/// introductions and thanks of the current part of the call, and a bounded
/// amount of work every time the live panel asks.
const LIVE_TURN_LIMIT: usize = 1500;

/// Suggests names while the meeting is still being recorded. The recording
/// has no meeting yet, so only what was said counts (no participant list).
/// A name the person already gave shows up as the label, which `suggest`
/// already skips.
#[tauri::command]
pub async fn api_suggest_speaker_names_live(turns: Vec<LiveTurn>) -> Result<Vec<SpeakerNameSuggestion>, String> {
    let skip = turns.len().saturating_sub(LIVE_TURN_LIMIT);
    let turns: Vec<Turn> = turns
        .into_iter()
        .skip(skip)
        .filter(|turn| !turn.speaker_key.trim().is_empty() && !turn.text.trim().is_empty())
        .map(|turn| Turn { speaker_key: turn.speaker_key, label: turn.label, text: turn.text })
        .collect();
    tokio::task::spawn_blocking(move || suggest(&turns, &|_| false))
        .await
        .map_err(|_| "Não foi possível analisar a transcrição.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn turn(key: &str, label: &str, text: &str) -> Turn {
        Turn { speaker_key: key.into(), label: label.into(), text: text.into() }
    }
    fn none_named(_: &str) -> bool {
        false
    }

    #[test]
    fn microphone_voices_get_no_suggestion() {
        let turns = [
            turn("system:1", "Pessoa 1", "Boa tarde, Tavares. Tudo bem?"),
            turn("mic:3", "Pessoa 3", "Tudo ótimo, e com vocês?"),
            turn("mic:3", "Pessoa 3", "Meu nome é Tavares, sou da equipe de dados."),
        ];
        assert!(suggest(&turns, &none_named).iter().all(|item| !item.speaker_key.starts_with("mic")));
    }

    #[test]
    fn self_introduction_names_the_speaker() {
        let turns = [
            turn("a", "Pessoa 1", "Bom dia a todos, meu nome é Carla e vou apresentar."),
            turn("b", "Pessoa 2", "Bom dia."),
        ];
        let out = suggest(&turns, &none_named);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].speaker_key, "a");
        assert_eq!(out[0].name, "Carla");
        assert!(out[0].confidence >= 0.85);
    }

    #[test]
    fn fillers_are_not_names() {
        let turns = [
            turn("a", "Pessoa 1", "Olha, você pode mandar a proposta hoje?"),
            turn("b", "Pessoa 2", "Posso sim, mando à tarde."),
            turn("a", "Pessoa 1", "Beleza, como fica o prazo?"),
            turn("b", "Pessoa 2", "Fica para sexta."),
        ];
        assert!(suggest(&turns, &none_named).is_empty());
    }

    #[test]
    fn thanks_name_the_previous_speaker() {
        let turns = [
            turn("a", "Pessoa 1", "O relatório está pronto e enviado."),
            turn("b", "Pessoa 2", "Obrigado, Maria. Vamos ao próximo item."),
        ];
        let out = suggest(&turns, &none_named);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].speaker_key, "a");
        assert_eq!(out[0].name, "Maria");
    }

    #[test]
    fn question_to_a_name_goes_to_the_next_speaker() {
        let turns = [
            turn("a", "Pessoa 1", "Pedro, o que você acha do prazo?"),
            turn("b", "Pessoa 2", "Acho apertado."),
        ];
        let out = suggest(&turns, &none_named);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].speaker_key, "b");
        assert_eq!(out[0].name, "Pedro");
    }

    #[test]
    fn repeated_evidence_raises_confidence() {
        let one = [
            turn("a", "Pessoa 1", "Pronto."),
            turn("b", "Pessoa 2", "Obrigado, Maria."),
        ];
        let two = [
            turn("a", "Pessoa 1", "Pronto."),
            turn("b", "Pessoa 2", "Obrigado, Maria."),
            turn("a", "Pessoa 1", "De nada."),
            turn("b", "Pessoa 2", "Valeu, Maria."),
        ];
        assert!(suggest(&two, &none_named)[0].confidence > suggest(&one, &none_named)[0].confidence);
    }

    #[test]
    fn already_named_or_custom_labels_get_no_suggestion() {
        let turns = [
            turn("a", "Ana", "Meu nome é Carla."),
            turn("b", "Pessoa 2", "Meu nome é Davi."),
            turn("c", "Você", "Meu nome é Rui."),
        ];
        let out = suggest(&turns, &|key| key == "b");
        assert!(out.is_empty());
    }

    #[test]
    fn acronyms_are_not_names() {
        let turns = [
            turn("system:1", "Pessoa 1", "Boa tarde, CPU. Obrigado, API."),
            turn("system:2", "Pessoa 2", "OCI, você pode ver isso?"),
        ];
        assert!(suggest(&turns, &none_named).is_empty());
        assert!(plausible_name("Bia"));
        assert!(!plausible_name("CPU"));
    }

    #[test]
    fn common_capitalized_words_are_not_names() {
        let turns = [
            turn("a", "Pessoa 1", "Olá, Pessoal. Obrigado, Gente."),
            turn("b", "Pessoa 2", "Bom dia, Então vamos."),
        ];
        assert!(suggest(&turns, &none_named).is_empty());
    }

    #[test]
    fn a_name_is_suggested_for_one_speaker_only() {
        let turns = [
            turn("a", "Pessoa 1", "Meu nome é Ana."),
            turn("b", "Pessoa 2", "Obrigado, Ana."),
        ];
        let out = suggest(&turns, &none_named);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].speaker_key, "a");
    }

    #[test]
    fn conflicting_names_lower_confidence() {
        let clean = [turn("a", "Pessoa 1", "Oi."), turn("b", "Pessoa 2", "Obrigado, Lia.")];
        let mixed = [
            turn("a", "Pessoa 1", "Oi."),
            turn("b", "Pessoa 2", "Obrigado, Lia."),
            turn("c", "Pessoa 3", "Valeu, Bia."),
            turn("a", "Pessoa 1", "Tchau."),
        ];
        let c = suggest(&clean, &none_named);
        let m = suggest(&mixed, &none_named);
        assert!(c[0].confidence >= 0.4);
        assert!(m.iter().all(|s| s.confidence >= 0.4));
    }

    #[test]
    fn handing_over_the_floor_names_the_next_speaker() {
        let turns = [
            turn("system:1", "Pessoa 1", "Terminei a minha parte. Passo a palavra para a Carla."),
            turn("system:2", "Pessoa 2", "Obrigada. Vou mostrar os números do trimestre."),
        ];
        let out = suggest(&turns, &none_named);
        assert_eq!(out.len(), 1);
        assert_eq!((out[0].speaker_key.as_str(), out[0].name.as_str()), ("system:2", "Carla"));
        assert_eq!(out[0].reason, Evidence::HandedOver.reason());
        assert!(out[0].confidence >= 0.5);
    }

    #[test]
    fn handing_over_with_the_name_first_counts_too() {
        let turns = [
            turn("system:1", "Pessoa 1", "Pronto, era isso. Bruno, com você."),
            turn("system:3", "Pessoa 3", "Certo, vou compartilhar a tela."),
        ];
        let out = suggest(&turns, &none_named);
        assert_eq!(out.len(), 1);
        assert_eq!((out[0].speaker_key.as_str(), out[0].name.as_str()), ("system:3", "Bruno"));
    }

    #[test]
    fn hand_over_phrases_without_a_person_suggest_nothing() {
        let turns = [
            turn("system:1", "Pessoa 1", "Passo para a Próxima tela. Com você, tudo certo?"),
            turn("system:2", "Pessoa 2", "Tudo certo. Fica com Deus, até amanhã."),
            turn("system:1", "Pessoa 1", "Agora é a vez da pauta."),
            turn("system:2", "Pessoa 2", "Sua vez, Pessoal."),
        ];
        assert!(suggest(&turns, &none_named).is_empty());
    }

    #[test]
    fn suggestions_carry_the_words_that_gave_the_name_away() {
        let turns = [
            turn("a", "Pessoa 1", "Bom dia a todos, obrigado pela presença de cada um, meu nome é Carla e eu cuido do financeiro da empresa desde o ano passado."),
            turn("b", "Pessoa 2", "Bom dia."),
        ];
        let out = suggest(&turns, &none_named);
        assert!(out[0].excerpt.contains("meu nome é Carla"));
        assert!(out[0].excerpt.starts_with('…') && out[0].excerpt.ends_with('…'));
        assert!(out[0].excerpt.chars().count() < turns[0].text.chars().count());
    }

    #[test]
    fn excerpt_is_cut_at_whole_characters() {
        let text = "ãéíõú ".repeat(20) + "me chamo Ítalo " + &"çãõ ".repeat(20);
        let start = text.find("me chamo").unwrap();
        let end = start + "me chamo Ítalo".len();
        let cut = excerpt(&text, start, end);
        assert!(cut.contains("me chamo Ítalo"));
        let short = excerpt("me chamo Ítalo", 0, "me chamo Ítalo".len());
        assert_eq!(short, "me chamo Ítalo");
    }

    fn named_keys(keys: &'static [&'static str]) -> impl Fn(&str) -> bool {
        move |key| keys.contains(&key)
    }

    #[test]
    fn a_first_name_of_one_participant_becomes_the_full_name() {
        let turns = [
            turn("system:1", "Pessoa 1", "O relatório está pronto."),
            turn("system:2", "Pessoa 2", "Obrigado, Carla."),
        ];
        let participants = ["Carla Souza".to_string(), "Bruno Reis".to_string()];
        let found = suggest(&turns, &none_named);
        let plain = found[0].confidence;
        let out = with_participants(found, &turns, &participants, &[], &none_named);
        assert_eq!(out[0].name, "Carla Souza");
        assert!(out[0].confidence > plain);
        assert!(out[0].reason.ends_with(REASON_PARTICIPANT_SUFFIX));
    }

    #[test]
    fn a_first_name_shared_by_two_participants_stays_as_heard() {
        let turns = [
            turn("system:1", "Pessoa 1", "O relatório está pronto."),
            turn("system:2", "Pessoa 2", "Obrigado, Carla."),
        ];
        let participants = ["Carla Souza".to_string(), "Carla Dias".to_string()];
        let out = with_participants(suggest(&turns, &none_named), &turns, &participants, &[], &none_named);
        assert_eq!(out[0].name, "Carla");
        assert_eq!(out[0].reason, Evidence::Thanked.reason());
    }

    fn call_with_two_voices(second_label: &str) -> Vec<Turn> {
        let mut turns = Vec::new();
        for _ in 0..4 {
            turns.push(turn("system:1", "Bruno Reis", "Vamos ver o cronograma."));
            turns.push(turn("system:2", second_label, "Concordo, mas o prazo é curto."));
            turns.push(turn("mic:0", "Você", "Eu fecho a proposta hoje."));
        }
        turns
    }

    #[test]
    fn the_only_participant_left_is_suggested_for_the_only_voice_left() {
        let turns = call_with_two_voices("Pessoa 2");
        let participants = ["Bruno Reis".to_string(), "Ana Lima".to_string(), "Davi Torres".to_string()];
        let me = ["Davi Torres".to_string()];
        let out = with_participants(suggest(&turns, &none_named), &turns, &participants, &me, &named_keys(&["system:1"]));
        assert_eq!(out.len(), 1);
        assert_eq!((out[0].speaker_key.as_str(), out[0].name.as_str()), ("system:2", "Ana Lima"));
        assert_eq!(out[0].reason, REASON_ONLY_ONE_LEFT);
        assert!(out[0].excerpt.is_empty());
    }

    #[test]
    fn elimination_needs_exactly_one_voice_and_one_person_left() {
        let turns = call_with_two_voices("Pessoa 2");
        // Two people without a voice: no guess.
        let two_left = ["Bruno Reis".to_string(), "Ana Lima".to_string(), "Rita Alves".to_string()];
        assert!(with_participants(suggest(&turns, &none_named), &turns, &two_left, &[], &named_keys(&["system:1"])).is_empty());
        // Everybody already has a voice: nothing to suggest.
        let named = call_with_two_voices("Ana Lima");
        let all = ["Bruno Reis".to_string(), "Ana Lima".to_string()];
        assert!(with_participants(suggest(&named, &none_named), &named, &all, &[], &named_keys(&["system:1", "system:2"])).is_empty());
        // A voice with only one line is noise, not a person.
        let mut short = vec![turn("system:1", "Bruno Reis", "Oi.")];
        short.push(turn("system:2", "Pessoa 2", "Oi."));
        let one_left = ["Bruno Reis".to_string(), "Ana Lima".to_string()];
        assert!(with_participants(suggest(&short, &none_named), &short, &one_left, &[], &named_keys(&["system:1"])).is_empty());
    }

    #[test]
    fn a_whole_meeting_gets_the_full_name_and_the_elimination_together() {
        // The same fictional meeting used to check the app by hand.
        let turns = vec![
            turn("system:1", "Rita Alves", "Bom dia a todos, vamos começar a revisão do trimestre."),
            turn("mic:0", "Você", "Bom dia, estou aqui."),
            turn("system:1", "Rita Alves", "Terminei a minha parte. Passo a palavra para a Carla."),
            turn("system:2", "Pessoa 2", "Obrigada. Vou mostrar os números do trimestre agora."),
            turn("system:2", "Pessoa 2", "As vendas subiram doze por cento em relação ao anterior."),
            turn("system:3", "Pessoa 3", "O custo de frete ainda preocupa bastante."),
            turn("system:2", "Pessoa 2", "Concordo, precisamos renegociar o contrato."),
            turn("system:3", "Pessoa 3", "Eu posso levantar as cotações até sexta."),
            turn("system:1", "Rita Alves", "Ótimo, fica combinado então."),
            turn("mic:0", "Você", "Mando o resumo para todos hoje."),
            turn("system:3", "Pessoa 3", "Também vou revisar a planilha de frete."),
        ];
        let participants = ["Carla Souza".to_string(), "Bruno Reis".to_string(), "Rita Alves".to_string()];
        let named = named_keys(&["system:1"]);
        let out = with_participants(suggest(&turns, &named), &turns, &participants, &[], &named);
        let pairs: Vec<(&str, &str)> = out.iter().map(|item| (item.speaker_key.as_str(), item.name.as_str())).collect();
        assert_eq!(pairs, vec![("system:2", "Carla Souza"), ("system:3", "Bruno Reis")]);
        assert!(out[0].reason.starts_with(Evidence::HandedOver.reason()));
        assert!(out[0].excerpt.contains("Passo a palavra para a Carla"));
        assert_eq!(out[1].reason, REASON_ONLY_ONE_LEFT);
    }

    #[test]
    fn lowercase_words_after_thanks_do_not_match() {
        let turns = [
            turn("a", "Pessoa 1", "Falei tudo."),
            turn("b", "Pessoa 2", "Obrigado a todos, valeu pela ajuda."),
        ];
        assert!(suggest(&turns, &none_named).is_empty());
    }
}
