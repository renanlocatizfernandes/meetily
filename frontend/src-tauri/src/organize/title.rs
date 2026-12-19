//! Title rendering from the user's template.

use chrono::NaiveDateTime;

use super::text::{capitalize_first, clamp_chars, fold, squash};

pub const DEFAULT_TEMPLATE: &str = "{cliente} · {assunto} · {data}";
const FALLBACK_TEMPLATE: &str = "{assunto} · {data}";
const MAX_TITLE_CHARS: usize = 140;
const PLACEHOLDERS: [&str; 5] = ["cliente", "projeto", "assunto", "data", "hora"];

#[derive(Debug, Clone, Copy)]
pub struct TitleParts<'a> {
    pub client: Option<&'a str>,
    pub project: Option<&'a str>,
    pub subject: &'a str,
    /// Takes the client's place when there is no client.
    pub category: Option<&'a str>,
    /// Meeting start, already in local time.
    pub when: NaiveDateTime,
}

pub fn template_has_placeholder(template: &str) -> bool {
    tokenize(template).iter().any(|(_, name)| name.is_some())
}

/// Splits the template into `(literal before, placeholder)` pairs. The last
/// pair has no placeholder and carries the trailing literal.
fn tokenize(template: &str) -> Vec<(String, Option<&'static str>)> {
    let mut pairs = Vec::new();
    let mut literal = String::new();
    let mut rest = template;
    while let Some(open) = rest.find('{') {
        let after = &rest[open + 1..];
        let known = after.find('}').and_then(|close| {
            let name = after[..close].trim().to_lowercase();
            PLACEHOLDERS
                .iter()
                .find(|candidate| **candidate == name)
                .map(|candidate| (*candidate, close))
        });
        match known {
            Some((name, close)) => {
                literal.push_str(&rest[..open]);
                pairs.push((std::mem::take(&mut literal), Some(name)));
                rest = &after[close + 1..];
            }
            None => {
                literal.push_str(&rest[..open + 1]);
                rest = after;
            }
        }
    }
    literal.push_str(rest);
    pairs.push((literal, None));
    pairs
}

/// Words that tie the client to the rest of the subject ("para a Nortec",
/// "com o Boreal", "Nortec: ..."). They go away together with the client.
const CLIENT_LINKS: &[&str] = &[
    "para", "pra", "com", "da", "do", "das", "dos", "de", "na", "no", "nas", "nos", "a", "o", "as", "os", "à", "ao",
    "pela", "pelo", "junto", "e", "-", "–", "—", ":", "|", "/", "·",
];

fn is_link(word: &str) -> bool {
    let folded = fold(word);
    CLIENT_LINKS.contains(&folded.as_str()) || CLIENT_LINKS.contains(&word)
}

/// Letters and digits only, folded: "Nortec:" and "nortec" are the same word.
fn bare(word: &str) -> String {
    fold(word).chars().filter(|c| c.is_alphanumeric()).collect()
}

/// The subject without the client's name, for titles that already start with
/// the client: "Desafio de dados para Nortec" with client "Nortec" becomes
/// "Desafio de dados". When too little would be left (the subject was only the
/// client, say), the subject stays as it was.
pub fn subject_without_client(subject: &str, client: &str) -> String {
    let subject = squash(subject);
    let needle: Vec<String> = client.split_whitespace().map(bare).filter(|word| !word.is_empty()).collect();
    if needle.is_empty() {
        return subject;
    }
    let words: Vec<&str> = subject.split(' ').collect();
    let mut keep = vec![true; words.len()];
    let mut found = false;
    let mut index = 0;
    while index + needle.len() <= words.len() {
        let matches = needle
            .iter()
            .enumerate()
            .all(|(offset, wanted)| keep[index + offset] && bare(words[index + offset]) == *wanted);
        if !matches {
            index += 1;
            continue;
        }
        found = true;
        for slot in &mut keep[index..index + needle.len()] {
            *slot = false;
        }
        // "para a Nortec": the links right before the name.
        let mut before = index;
        while before > 0 && keep[before - 1] && is_link(words[before - 1]) {
            before -= 1;
            keep[before] = false;
        }
        // "Nortec: migração" or "Nortec - piloto": a separator right after it.
        let after = index + needle.len();
        if after < words.len() && words[after].chars().all(|c| !c.is_alphanumeric()) {
            keep[after] = false;
        }
        index = after;
    }
    if !found {
        return subject;
    }
    let mut kept: Vec<&str> = words.iter().zip(&keep).filter(|(_, keep)| **keep).map(|(word, _)| *word).collect();
    while kept.last().is_some_and(|word| is_link(word)) {
        kept.pop();
    }
    while kept.first().is_some_and(|word| is_link(word)) {
        kept.remove(0);
    }
    let text = kept.join(" ");
    let text = text.trim_matches(|c: char| !c.is_alphanumeric() && c != ')' && c != '"');
    if text.split_whitespace().count() < 2 {
        return subject;
    }
    capitalize_first(text)
}

fn value_for(name: &str, parts: &TitleParts<'_>) -> String {
    let clean = |value: Option<&str>| value.map(squash).unwrap_or_default();
    match name {
        "cliente" => {
            let client = clean(parts.client);
            if client.is_empty() {
                // "Outros" says nothing about the meeting: the title starts
                // with the subject instead ("Outros · Ajuste de backup" was 14
                // of 107 real titles).
                let category = clean(parts.category);
                if fold(&category) == fold(super::classify::DEFAULT_CATEGORY) {
                    String::new()
                } else {
                    category
                }
            } else {
                client
            }
        }
        "projeto" => clean(parts.project),
        "assunto" => squash(parts.subject),
        "data" => parts.when.format("%d/%m/%Y").to_string(),
        "hora" => parts.when.format("%H:%M").to_string(),
        _ => String::new(),
    }
}

fn render_once(template: &str, parts: &TitleParts<'_>) -> String {
    let pairs = tokenize(template);
    let placeholder_count = pairs.iter().filter(|(_, name)| name.is_some()).count();
    let mut out = String::new();
    let mut kept_any = false;
    let mut last_kept = false;
    let mut index = 0;
    for (literal, name) in &pairs {
        let Some(name) = name else {
            // Trailing literal: only when the last placeholder was kept, or
            // when the template has no placeholder at all.
            if last_kept || placeholder_count == 0 {
                out.push_str(literal);
            }
            break;
        };
        let value = value_for(name, parts);
        if value.is_empty() {
            last_kept = false;
        } else {
            // The literal before a kept value is a prefix (first placeholder)
            // or the separator from the previous kept value. A separator that
            // belonged to a dropped value is dropped with it.
            if kept_any || index == 0 {
                out.push_str(literal);
            }
            out.push_str(&value);
            kept_any = true;
            last_kept = true;
        }
        index += 1;
    }
    squash(&out)
}

/// Renders the title. Empty placeholders disappear together with the
/// separator next to them, so there is never a dangling " · ".
pub fn render_title(template: &str, parts: &TitleParts<'_>) -> String {
    let template = if template.trim().is_empty() { DEFAULT_TEMPLATE } else { template };
    // With the client in the title, the subject does not repeat it
    // ("Nortec · Desafio de dados para Nortec").
    let client = parts.client.map(squash).unwrap_or_default();
    let shows_client = !client.is_empty() && tokenize(template).iter().any(|(_, name)| *name == Some("cliente"));
    let subject = if shows_client {
        subject_without_client(parts.subject, &client)
    } else {
        parts.subject.to_string()
    };
    let parts = &TitleParts { subject: &subject, ..*parts };
    let mut title = render_once(template, parts);
    if title.is_empty() {
        title = render_once(FALLBACK_TEMPLATE, parts);
    }
    clamp_chars(&title, MAX_TITLE_CHARS)
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveDate;

    fn when() -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 11, 18)
            .unwrap()
            .and_hms_opt(14, 5, 0)
            .unwrap()
    }

    fn parts<'a>(client: Option<&'a str>, project: Option<&'a str>, subject: &'a str, category: Option<&'a str>) -> TitleParts<'a> {
        TitleParts { client, project, subject, category, when: when() }
    }

    #[test]
    fn default_template_with_client() {
        let title = render_title(
            DEFAULT_TEMPLATE,
            &parts(Some("Boreal"), None, "Revisão de custos OCI", Some("Cliente")),
        );
        assert_eq!(title, "Boreal · Revisão de custos OCI · 18/11/2026");
    }

    #[test]
    fn category_takes_the_place_of_a_missing_client() {
        let title = render_title(
            DEFAULT_TEMPLATE,
            &parts(None, None, "Planejamento do trimestre", Some("Interna")),
        );
        assert_eq!(title, "Interna · Planejamento do trimestre · 18/11/2026");
    }

    #[test]
    fn the_catch_all_category_does_not_open_the_title() {
        let title = render_title(DEFAULT_TEMPLATE, &parts(None, None, "Ajuste de backup", Some("Outros")));
        assert_eq!(title, "Ajuste de backup · 18/11/2026");
    }

    #[test]
    fn empty_placeholders_take_their_separator_with_them() {
        let none = parts(None, None, "Ajuste de backup", None);
        assert_eq!(render_title(DEFAULT_TEMPLATE, &none), "Ajuste de backup · 18/11/2026");
        assert_eq!(
            render_title("{cliente} · {projeto} · {assunto} · {data}", &parts(Some("Lume"), None, "Carga do DW", None)),
            "Lume · Carga do DW · 18/11/2026"
        );
        assert_eq!(
            render_title("{data} - {assunto} - {projeto}", &none),
            "18/11/2026 - Ajuste de backup"
        );
        assert_eq!(
            render_title("[{cliente}] {assunto}", &none),
            "Ajuste de backup"
        );
        assert_eq!(
            render_title("[{cliente}] {assunto}", &parts(Some("Cedro"), None, "ETL", None)),
            "[Cedro] ETL"
        );
    }

    #[test]
    fn hour_project_and_unknown_placeholders() {
        let title = render_title(
            "{data} {hora} | {projeto} | {assunto} {x}",
            &parts(Some("Boreal"), Some("FinOps"), "Fechamento mensal", None),
        );
        assert_eq!(title, "18/11/2026 14:05 | FinOps | Fechamento mensal {x}");
    }

    #[test]
    fn blank_or_placeholder_free_templates() {
        let some = parts(Some("Boreal"), None, "Custos", None);
        assert_eq!(render_title("   ", &some), "Boreal · Custos · 18/11/2026");
        assert_eq!(render_title("Reunião", &some), "Reunião");
        assert!(!template_has_placeholder("Reunião {nada}"));
        assert!(template_has_placeholder("x {Assunto}"));
        // Only empty placeholders: falls back to subject and date.
        assert_eq!(
            render_title("{projeto}", &parts(None, None, "Custos", None)),
            "Custos · 18/11/2026"
        );
    }

    #[test]
    fn long_titles_are_clamped() {
        let subject = "palavra ".repeat(60);
        let title = render_title(DEFAULT_TEMPLATE, &parts(None, None, &subject, None));
        assert!(title.chars().count() <= 140);
    }

    #[test]
    fn the_subject_does_not_repeat_the_client() {
        assert_eq!(subject_without_client("Desafio de dados para Nortec", "Nortec"), "Desafio de dados");
        assert_eq!(subject_without_client("Nortec: migração de planilhas para portal web", "Nortec"), "Migração de planilhas para portal web");
        assert_eq!(subject_without_client("Piloto com a Boreal Sul de custos OCI", "Boreal Sul"), "Piloto de custos OCI");
        assert_eq!(subject_without_client("Proposta da nortec - Lakehouse", "NORTEC"), "Proposta Lakehouse");
        // Nothing to remove, or too little left: unchanged.
        assert_eq!(subject_without_client("Migração de planilhas para portal web", "Nortec"), "Migração de planilhas para portal web");
        assert_eq!(subject_without_client("Nortec", "Nortec"), "Nortec");
        assert_eq!(subject_without_client("Reunião Nortec", "Nortec"), "Reunião Nortec");
        // Part of another word is not the client.
        assert_eq!(subject_without_client("Nortecnologia e automação", "Nortec"), "Nortecnologia e automação");
    }

    #[test]
    fn titles_with_the_client_drop_it_from_the_subject() {
        let title = render_title(
            DEFAULT_TEMPLATE,
            &parts(Some("Nortec"), Some("Migração de dados"), "Desafio de dados para Nortec", Some("Suporte")),
        );
        assert_eq!(title, "Nortec · Desafio de dados · 18/11/2026");
        // A template without the client keeps the subject whole.
        assert_eq!(
            render_title("{assunto} · {data}", &parts(Some("Nortec"), None, "Desafio de dados para Nortec", None)),
            "Desafio de dados para Nortec · 18/11/2026"
        );
    }
}
