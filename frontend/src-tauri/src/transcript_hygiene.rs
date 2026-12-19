//! Cleaning of transcript lines before they reach a model or the search index.
//!
//! Two kinds of line add nothing there:
//!
//! * **Echo.** Without headphones the microphone also picks up the other
//!   people from the speakers, so the same sentence is transcribed twice: once
//!   on the system channel (right speaker) and once on the microphone (labelled
//!   as the user). The microphone copy is the echo.
//! * **Filler only.** "yeah.", "mm-hmm.", "uh", "é." alone on a line. Speech
//!   models write Portuguese "é"/"aham" as English fillers, and they are a
//!   large share of the short lines of a real meeting.
//!
//! The readers skip these lines when they build model input; the saved
//! transcript and the recording stay as they are. During a recording the live
//! worker does not emit a microphone line of three or more words that repeats
//! a system line just emitted, so that echo is not in the saved transcript
//! either (the audio still has it). Shorter lines are always emitted: a quick
//! "Tá bom" from the user can match the other person by chance.

use std::collections::{HashSet, VecDeque};

/// Two lines farther apart than this (start to start, seconds) are not echo.
pub const ECHO_WINDOW_SECONDS: f64 = 4.0;
/// Word overlap (Jaccard) from which two lines of two or more words match.
const ECHO_SIMILARITY: f64 = 0.6;
/// A one-word line is echo only when it starts this close to the other one.
const SHORT_ECHO_WINDOW_SECONDS: f64 = 1.5;
/// System lines remembered by the live guard.
const GUARD_CAPACITY: usize = 48;
/// The live guard only drops microphone lines with at least this many words.
const LIVE_MIN_WORDS: usize = 3;

/// Whole-line fillers: acknowledgements and hesitations, in Portuguese and as
/// speech models spell them in English.
const FILLERS: &[&str] = &[
    "yeah", "yep", "mm", "mmm", "hmm", "mhm", "mm-hmm", "mmhmm", "uh", "uhm", "um", "uh-huh",
    "oh", "ah", "eh", "okay", "ok", "é", "ãh", "aham", "ahã", "uhum", "hum", "hã", "né", "tá",
];
/// Words that are fillers only when the line has nothing else and at most two
/// words ("so", "and", "but"): fragments cut by the voice detector.
const FRAGMENTS: &[&str] = &["so", "and", "but", "well", "i", "then", "e", "mas", "então", "aí"];

/// Lower-case words, punctuation dropped, inner hyphens kept ("mm-hmm").
pub fn words(text: &str) -> Vec<String> {
    let mut cleaned = String::with_capacity(text.len());
    for ch in text.chars() {
        if ch.is_alphanumeric() || ch == '-' || ch == '\'' {
            cleaned.extend(ch.to_lowercase());
        } else {
            cleaned.push(' ');
        }
    }
    cleaned
        .split_whitespace()
        .map(|word| word.trim_matches(|ch| ch == '-' || ch == '\'').to_string())
        .filter(|word| !word.is_empty())
        .collect()
}

/// True when every word of the line is a filler ("Yeah, yeah.", "Mm-hmm.").
pub fn is_filler_only(text: &str) -> bool {
    let found = words(text);
    if found.is_empty() {
        return false;
    }
    let short = found.len() <= 2;
    found.iter().all(|word| {
        FILLERS.contains(&word.as_str()) || (short && FRAGMENTS.contains(&word.as_str()))
    })
}

fn jaccard(left: &[String], right: &[String]) -> f64 {
    let a: HashSet<&str> = left.iter().map(String::as_str).collect();
    let b: HashSet<&str> = right.iter().map(String::as_str).collect();
    let union = a.union(&b).count();
    if union == 0 {
        return 0.0;
    }
    a.intersection(&b).count() as f64 / union as f64
}

/// Whether a microphone line repeats a system line: same words (or most of
/// them) starting at about the same time.
pub fn is_echo(mic_words: &[String], mic_start: f64, system_words: &[String], system_start: f64) -> bool {
    if mic_words.is_empty() || system_words.is_empty() {
        return false;
    }
    let gap = (mic_start - system_start).abs();
    if gap > ECHO_WINDOW_SECONDS {
        return false;
    }
    if mic_words.len() < 2 || system_words.len() < 2 {
        return gap <= SHORT_ECHO_WINDOW_SECONDS && mic_words == system_words;
    }
    mic_words == system_words || jaccard(mic_words, system_words) >= ECHO_SIMILARITY
}

/// One saved transcript line, as the readers load it.
#[derive(Debug, Clone, Copy)]
pub struct LineView<'a> {
    pub text: &'a str,
    pub speaker_key: Option<&'a str>,
    pub start: Option<f64>,
}

/// One saved line with its speaker, owned, as the transcript readers load it.
#[derive(Debug, Clone)]
pub struct SavedLine {
    pub text: String,
    pub speaker: Option<String>,
    pub speaker_key: Option<String>,
    pub start: Option<f64>,
}

pub fn views(lines: &[SavedLine]) -> Vec<LineView<'_>> {
    lines
        .iter()
        .map(|line| LineView { text: &line.text, speaker_key: line.speaker_key.as_deref(), start: line.start })
        .collect()
}

fn channel_of(key: Option<&str>) -> Option<&str> {
    key.and_then(|key| key.split(':').next())
}

/// For each line, whether it should reach a model or the index. Lines must be
/// in time order. Lines without a time or a speaker key are only checked for
/// fillers, so meetings saved before speaker keys existed keep every sentence.
pub fn keep_mask(lines: &[LineView<'_>]) -> Vec<bool> {
    let tokens: Vec<Vec<String>> = lines.iter().map(|line| words(line.text)).collect();
    let mut keep: Vec<bool> = lines.iter().map(|line| !is_filler_only(line.text)).collect();
    for (index, line) in lines.iter().enumerate() {
        if !keep[index] || channel_of(line.speaker_key) != Some("mic") {
            continue;
        }
        let Some(start) = line.start else { continue };
        let echoes = |other: usize| {
            let candidate = &lines[other];
            channel_of(candidate.speaker_key) == Some("system")
                && candidate
                    .start
                    .is_some_and(|other_start| is_echo(&tokens[index], start, &tokens[other], other_start))
        };
        // Lines are sorted by start: look both ways until the window closes.
        let mut found = false;
        for other in (0..index).rev() {
            if lines[other].start.is_some_and(|value| start - value > ECHO_WINDOW_SECONDS) {
                break;
            }
            if echoes(other) {
                found = true;
                break;
            }
        }
        if !found {
            for other in index + 1..lines.len() {
                if lines[other].start.is_some_and(|value| value - start > ECHO_WINDOW_SECONDS) {
                    break;
                }
                if echoes(other) {
                    found = true;
                    break;
                }
            }
        }
        if found {
            keep[index] = false;
        }
    }
    // A transcript made only of fillers still goes as it is, so nothing that
    // used to work now fails for lack of text.
    if !keep.is_empty() && keep.iter().all(|kept| !kept) {
        return vec![true; keep.len()];
    }
    keep
}

/// Live side: remembers the latest system lines so a microphone line that
/// repeats one of them is not emitted. A microphone line transcribed before
/// its system twin still goes through; the saved-transcript readers catch it.
#[derive(Debug, Default)]
pub struct EchoGuard {
    recent: VecDeque<(Vec<String>, f64)>,
}

impl EchoGuard {
    pub fn remember_system(&mut self, text: &str, start: f64) {
        let found = words(text);
        if found.is_empty() {
            return;
        }
        if self.recent.len() == GUARD_CAPACITY {
            self.recent.pop_front();
        }
        self.recent.push_back((found, start));
    }

    pub fn is_mic_echo(&self, text: &str, start: f64) -> bool {
        let found = words(text);
        if found.len() < LIVE_MIN_WORDS {
            return false;
        }
        self.recent
            .iter()
            .rev()
            .any(|(system, system_start)| is_echo(&found, start, system, *system_start))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line<'a>(text: &'a str, key: &'a str, start: f64) -> LineView<'a> {
        LineView { text, speaker_key: Some(key), start: Some(start) }
    }

    #[test]
    fn fillers_alone_are_dropped_and_sentences_kept() {
        for filler in ["Yeah.", "Mm-hmm.", "uh", "Yeah, yeah.", "Okay.", "É.", "So", "Aham."] {
            assert!(is_filler_only(filler), "{filler}");
        }
        for sentence in ["Yeah, vamos fechar amanhã.", "So what happened?", "Beleza, combinado.", "Não.", "Sim, pode mandar."] {
            assert!(!is_filler_only(sentence), "{sentence}");
        }
        assert!(!is_filler_only(""));
        assert!(!is_filler_only("..."));
    }

    #[test]
    fn microphone_copy_of_a_system_line_is_echo_in_either_order() {
        let lines = [
            line("A gente sobe a versão nova na sexta.", "system:1", 10.0),
            line("a gente sobe a versão nova na sexta", "mic:0", 10.6),
            line("Eu acho que dá, sim.", "mic:0", 14.0),
            line("Pode ser na segunda também", "mic:2", 20.0),
            line("Pode ser na segunda também.", "system:1", 21.2),
        ];
        assert_eq!(keep_mask(&lines), vec![true, false, true, false, true]);
    }

    #[test]
    fn same_words_far_apart_or_on_one_channel_are_not_echo() {
        let lines = [
            line("Vamos revisar o contrato.", "system:1", 0.0),
            line("Vamos revisar o contrato.", "mic:0", 30.0),
            line("Combinado então.", "mic:0", 40.0),
            line("Combinado então.", "mic:0", 40.5),
        ];
        assert_eq!(keep_mask(&lines), vec![true, true, true, true]);
    }

    #[test]
    fn one_word_echo_needs_the_same_word_almost_at_once() {
        assert!(is_echo(&words("Perfeito."), 5.0, &words("perfeito"), 4.2));
        assert!(!is_echo(&words("Perfeito."), 5.0, &words("perfeito"), 2.0));
        assert!(!is_echo(&words("Perfeito."), 5.0, &words("Ótimo"), 5.0));
    }

    #[test]
    fn lines_without_keys_or_times_only_lose_fillers() {
        let lines = [
            LineView { text: "Mm-hmm.", speaker_key: None, start: None },
            LineView { text: "Fechado o escopo.", speaker_key: None, start: None },
            LineView { text: "Fechado o escopo.", speaker_key: Some("mic:0"), start: None },
        ];
        assert_eq!(keep_mask(&lines), vec![false, true, true]);
    }

    #[test]
    fn a_transcript_of_fillers_only_is_kept_whole() {
        let lines = [line("Yeah.", "system:1", 0.0), line("Mm-hmm.", "mic:0", 2.0)];
        assert_eq!(keep_mask(&lines), vec![true, true]);
    }

    #[test]
    fn live_guard_drops_a_microphone_repeat_of_a_recent_system_line() {
        let mut guard = EchoGuard::default();
        guard.remember_system("O relatório sai amanhã cedo.", 100.0);
        assert!(guard.is_mic_echo("o relatório sai amanhã cedo", 100.8));
        assert!(!guard.is_mic_echo("o relatório sai amanhã cedo", 130.0));
        assert!(!guard.is_mic_echo("Eu mando o relatório hoje.", 101.0));
        guard.remember_system("Tá bom.", 110.0);
        assert!(!guard.is_mic_echo("Tá bom.", 110.2));
        for index in 0..GUARD_CAPACITY {
            guard.remember_system(&format!("linha número {index} da reunião"), 200.0 + index as f64);
        }
        assert!(!guard.is_mic_echo("o relatório sai amanhã cedo", 100.8));
    }
}
