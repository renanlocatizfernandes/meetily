use std::collections::HashMap;

use crate::api::{TranscriptSearchResult, TranscriptSegment};
use chrono::Utc;
use sqlx::{Connection, Error as SqlxError, Row, SqlitePool};
use log::{error, info};
use uuid::Uuid;

pub struct TranscriptsRepository;

impl TranscriptsRepository {
    /// Saves a new meeting and its associated transcript segments.
    /// This function uses a transaction to ensure that either both the meeting
    /// and all its transcripts are saved, or none of them are.
    pub async fn save_transcript(
        pool: &SqlitePool,
        meeting_title: &str,
        transcripts: &[TranscriptSegment],
        folder_path: Option<String>,
    ) -> Result<String, SqlxError> {
        // The recovery screen can offer a meeting that was in fact saved (the
        // "saved" mark was lost). Saving it again made a second copy of the same
        // recording: 7 such pairs in real use, each with the same recording folder
        // and transcript. Give back the existing one.
        if let Some(existing) = Self::existing_copy(pool, folder_path.as_deref(), transcripts).await? {
            info!("Meeting already saved with the same transcript: {}", existing);
            return Ok(existing);
        }

        let meeting_id = format!("meeting-{}", Uuid::new_v4());

        let mut conn = pool.acquire().await?;
        let mut transaction = conn.begin().await?;

        let now = Utc::now();

        // 1. Create the new meeting
        let result = sqlx::query(
            "INSERT INTO meetings (id, title, created_at, updated_at, folder_path) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(&meeting_id)
        .bind(meeting_title)
        .bind(now)
        .bind(now)
        .bind(&folder_path)
        .execute(&mut *transaction)
        .await;

        if let Err(e) = result {
            error!("Failed to create meeting with id: {}", meeting_id);
            transaction.rollback().await?;
            return Err(e);
        }

        info!("Successfully created meeting with id: {}", meeting_id);

        // 2. Save each transcript segment with audio timing fields
        for segment in transcripts {
            let transcript_id = format!("transcript-{}", Uuid::new_v4());
            let result = sqlx::query(
                "INSERT INTO transcripts (id, meeting_id, transcript, timestamp, audio_start_time, audio_end_time, duration, speaker, speaker_key)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
            )
            .bind(&transcript_id)
            .bind(&meeting_id)
            .bind(&segment.text)
            .bind(&segment.timestamp)
            .bind(segment.audio_start_time)
            .bind(segment.audio_end_time)
            .bind(segment.duration)
            .bind(segment.speaker.as_deref())
            .bind(segment.speaker_key.as_deref())
            .execute(&mut *transaction)
            .await;

            if let Err(e) = result {
                error!("Failed to save transcript segment for meeting {}", meeting_id);
                transaction.rollback().await?;
                return Err(e);
            }
            if let (Some(key), Some(name)) = (segment.speaker_key.as_deref(), segment.speaker.as_deref()) {
                let key = key.trim();
                let name = name.trim();
                if !key.is_empty() && !name.is_empty() {
                    let alias = sqlx::query(
                        "INSERT INTO speaker_aliases (meeting_id, speaker_key, display_name) VALUES (?, ?, ?)
                         ON CONFLICT(meeting_id, speaker_key) DO UPDATE SET display_name = excluded.display_name",
                    )
                    .bind(&meeting_id)
                    .bind(key)
                    .bind(name)
                    .execute(&mut *transaction)
                    .await;
                    if let Err(e) = alias {
                        error!("Failed to save speaker name for meeting {}", meeting_id);
                        transaction.rollback().await?;
                        return Err(e);
                    }
                }
            }
        }

        info!(
            "Successfully saved {} transcript segments for meeting {}",
            transcripts.len(),
            meeting_id
        );

        // Commit the transaction
        transaction.commit().await?;

        Ok(meeting_id)
    }

    /// The meeting already saved from the same recording folder with exactly
    /// these segments (same texts, in any order), if there is one. Without a
    /// folder nothing matches: two short recordings can say the same "Yeah.".
    async fn existing_copy(
        pool: &SqlitePool,
        folder_path: Option<&str>,
        transcripts: &[TranscriptSegment],
    ) -> Result<Option<String>, SqlxError> {
        let Some(folder) = folder_path.map(str::trim).filter(|folder| !folder.is_empty()) else {
            return Ok(None);
        };
        let texts: Vec<&str> = transcripts.iter().map(|segment| segment.text.as_str()).collect();
        if texts.iter().all(|text| text.trim().is_empty()) {
            return Ok(None);
        }
        let candidates: Vec<String> = sqlx::query_scalar(
            "SELECT m.id FROM meetings m JOIN transcripts t ON t.meeting_id = m.id
             WHERE m.folder_path = ? GROUP BY m.id HAVING COUNT(*) = ?",
        )
        .bind(folder)
        .bind(texts.len() as i64)
        .fetch_all(pool)
        .await?;
        if candidates.is_empty() {
            return Ok(None);
        }
        let mut wanted = texts.clone();
        wanted.sort_unstable();
        for candidate in candidates {
            let mut saved: Vec<String> = sqlx::query_scalar("SELECT transcript FROM transcripts WHERE meeting_id = ?")
                .bind(&candidate)
                .fetch_all(pool)
                .await?;
            saved.sort_unstable();
            if saved.iter().map(String::as_str).eq(wanted.iter().copied()) {
                return Ok(Some(candidate));
            }
        }
        Ok(None)
    }

    pub async fn speaker_aliases(
        pool: &SqlitePool,
        meeting_id: &str,
    ) -> Result<HashMap<String, String>, SqlxError> {
        let rows = sqlx::query(
            "SELECT speaker_key, display_name FROM speaker_aliases WHERE meeting_id = ?",
        )
        .bind(meeting_id)
        .fetch_all(pool)
        .await?;
        let mut aliases = HashMap::new();
        for row in rows {
            let key: String = row.try_get("speaker_key")?;
            let name: String = row.try_get("display_name")?;
            aliases.insert(key, name);
        }
        Ok(aliases)
    }

    /// The name shown for a segment: the name given to its voice, else the
    /// label saved with it.
    ///
    /// A microphone voice keeps "Você" until someone names it. The voice
    /// clusters split one microphone into several "Pessoa N" (the timbre
    /// changes with distance, volume and headset), and the person at this
    /// computer would otherwise show up as "Pessoa 3".
    pub fn display_speaker(
        aliases: &HashMap<String, String>,
        speaker: Option<String>,
        speaker_key: Option<String>,
    ) -> Option<String> {
        let label = speaker_key
            .as_ref()
            .and_then(|key| aliases.get(key).cloned())
            .or(speaker);
        let from_mic = speaker_key.as_deref().is_some_and(is_mic_key);
        if from_mic && label.as_deref().map_or(true, is_default_speaker_label) {
            return Some("Você".to_string());
        }
        label
    }

    /// Searches for a query string within the transcripts.
    /// It returns a list of matching transcripts with context.
    pub async fn search_transcripts(
        pool: &SqlitePool,
        query: &str,
    ) -> Result<Vec<TranscriptSearchResult>, SqlxError> {
        if query.trim().is_empty() {
            return Ok(Vec::new());
        }

        let search_query = format!("%{}%", query.to_lowercase());

        let rows = sqlx::query_as::<_, (String, String, String, String)>(
            "SELECT m.id, m.title, t.transcript, t.timestamp
             FROM meetings m
             JOIN transcripts t ON m.id = t.meeting_id
             WHERE LOWER(t.transcript) LIKE ?",
        )
        .bind(&search_query)
        .fetch_all(pool)
        .await?;

        // PERFORMANCE: every caller (sidebar, ⇧⌘F, agenda) shows one snippet
        // per meeting, so only the first matching line of each meeting is
        // turned into a snippet and sent over IPC.
        let mut seen = std::collections::HashSet::new();
        let results = rows
            .into_iter()
            .filter(|(id, _, _, _)| seen.insert(id.clone()))
            .map(|(id, title, transcript, timestamp)| {
                let match_context = Self::get_match_context(&transcript, query);
                TranscriptSearchResult {
                    id,
                    title,
                    match_context,
                    timestamp,
                }
            })
            .collect();

        Ok(results)
    }

    /// Helper function to extract a snippet of text around the first match of a query.
    fn get_match_context(transcript: &str, query: &str) -> String {
        let transcript_lower = transcript.to_lowercase();
        let query_lower = query.to_lowercase();

        // Lowercasing can change byte lengths (e.g. "İ"), so offsets from the
        // lowercased copy are only a hint: they are clamped and moved to char
        // boundaries before slicing the original text, which never panics.
        match transcript_lower.find(&query_lower) {
            Some(match_index) => {
                let mut start_index = match_index.saturating_sub(100).min(transcript.len());
                while !transcript.is_char_boundary(start_index) {
                    start_index -= 1;
                }
                let mut end_index = (match_index + query_lower.len() + 100).min(transcript.len());
                while !transcript.is_char_boundary(end_index) {
                    end_index += 1;
                }

                let mut context = String::new();
                if start_index > 0 {
                    context.push_str("...");
                }
                context.push_str(&transcript[start_index..end_index]);
                if end_index < transcript.len() {
                    context.push_str("...");
                }
                context
            }
            None => transcript.chars().take(200).collect(), // Fallback to the start of the transcript
        }
    }
}

/// `mic`, `mic:0`, `mic:12`: a voice heard on the microphone.
pub fn is_mic_key(key: &str) -> bool {
    let key = key.trim();
    key.eq_ignore_ascii_case("mic") || key.get(..4).is_some_and(|prefix| prefix.eq_ignore_ascii_case("mic:"))
}

/// A label nobody chose: empty, the channel name, "Você" or "Pessoa N".
pub fn is_default_speaker_label(label: &str) -> bool {
    let label = label.trim();
    if label.is_empty() || label.eq_ignore_ascii_case("mic") || label == "Você" || label == "Pessoa" {
        return true;
    }
    label
        .strip_prefix("Pessoa ")
        .is_some_and(|number| !number.is_empty() && number.chars().all(|c| c.is_ascii_digit()))
}

#[cfg(test)]
mod tests {
    use super::{is_default_speaker_label, is_mic_key, TranscriptsRepository};
    use std::collections::HashMap;


    fn aliases(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs.iter().map(|(key, name)| (key.to_string(), name.to_string())).collect()
    }

    #[test]
    fn microphone_voices_without_a_chosen_name_are_voce() {
        let saved = aliases(&[("mic:3", "Pessoa 3"), ("mic:5", "Bia"), ("system:8", "Pessoa 8")]);
        let show = |speaker: Option<&str>, key: Option<&str>| {
            TranscriptsRepository::display_speaker(&saved, speaker.map(str::to_string), key.map(str::to_string))
        };
        assert_eq!(show(Some("Pessoa 3"), Some("mic:3")).as_deref(), Some("Você"));
        assert_eq!(show(None, Some("mic:9")).as_deref(), Some("Você"));
        assert_eq!(show(Some("Pessoa 5"), Some("mic:5")).as_deref(), Some("Bia"));
        assert_eq!(show(Some("Pessoa 8"), Some("system:8")).as_deref(), Some("Pessoa 8"));
        assert_eq!(show(None, Some("system:2")), None);
        assert_eq!(show(Some("Tavares"), None).as_deref(), Some("Tavares"));
    }

    #[test]
    fn default_labels_and_mic_keys() {
        for label in ["", "Você", "mic", "Pessoa", "Pessoa 1", "Pessoa 42"] {
            assert!(is_default_speaker_label(label), "{label}");
        }
        for label in ["Tavares", "Pessoa Jurídica", "Pessoa 3b"] {
            assert!(!is_default_speaker_label(label), "{label}");
        }
        assert!(is_mic_key("mic") && is_mic_key("mic:0") && is_mic_key("MIC:12"));
        assert!(!is_mic_key("system:1") && !is_mic_key("microfone") && !is_mic_key(""));
    }

    #[test]
    fn match_context_never_splits_a_multibyte_char() {
        let text = format!("{}orçamento aprovado{}", "ação ".repeat(30), " não".repeat(40));
        for query in ["orçamento", "ÇÃO", "aprovado", "não"] {
            let snippet = TranscriptsRepository::get_match_context(&text, query);
            assert!(snippet.to_lowercase().contains(&query.to_lowercase()), "{query}");
        }
    }

    #[test]
    fn match_context_handles_case_changes_that_change_length() {
        // "İ" lowercases to two chars, so offsets from the lowercased copy drift.
        let text = format!("{}fim", "İ".repeat(150));
        let _ = TranscriptsRepository::get_match_context(&text, "fim");
    }

    fn segment(text: &str, start: f64) -> crate::api::TranscriptSegment {
        crate::api::TranscriptSegment {
            id: String::new(),
            text: text.to_string(),
            timestamp: String::new(),
            audio_start_time: Some(start),
            audio_end_time: Some(start + 2.0),
            duration: Some(2.0),
            speaker: None,
            speaker_key: None,
        }
    }

    #[tokio::test]
    async fn saving_the_same_transcript_twice_gives_back_the_first_meeting() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        for statement in [
            "CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT, created_at TEXT, updated_at TEXT, folder_path TEXT)",
            "CREATE TABLE transcripts (id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL, transcript TEXT NOT NULL, timestamp TEXT,
             audio_start_time REAL, audio_end_time REAL, duration REAL, speaker TEXT, speaker_key TEXT)",
            "CREATE TABLE speaker_aliases (meeting_id TEXT NOT NULL, speaker_key TEXT NOT NULL, display_name TEXT NOT NULL,
             PRIMARY KEY (meeting_id, speaker_key))",
        ] {
            sqlx::query(statement).execute(&pool).await.unwrap();
        }
        let folder = || Some("/gravacoes/reuniao-1".to_string());
        let first = [segment("Bom dia a todos.", 0.0), segment("Vamos começar pela pauta.", 3.0)];
        let id = TranscriptsRepository::save_transcript(&pool, "Reunião", &first, folder()).await.unwrap();
        // Recovery sends the same segments of the same folder, possibly in another order.
        let again = [segment("Vamos começar pela pauta.", 3.0), segment("Bom dia a todos.", 0.0)];
        assert_eq!(TranscriptsRepository::save_transcript(&pool, "Reunião", &again, folder()).await.unwrap(), id);
        let other = [segment("Bom dia a todos.", 0.0), segment("Outro assunto.", 3.0)];
        assert_ne!(TranscriptsRepository::save_transcript(&pool, "Reunião", &other, folder()).await.unwrap(), id);
        let meetings: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM meetings").fetch_one(&pool).await.unwrap();
        assert_eq!(meetings, 2);

        // Two short recordings that say the same thing are two meetings.
        let yeah = [segment("Yeah.", 0.0)];
        let one = TranscriptsRepository::save_transcript(&pool, "A", &yeah, Some("/gravacoes/a".into())).await.unwrap();
        let two = TranscriptsRepository::save_transcript(&pool, "B", &yeah, Some("/gravacoes/b".into())).await.unwrap();
        let three = TranscriptsRepository::save_transcript(&pool, "C", &yeah, None).await.unwrap();
        let four = TranscriptsRepository::save_transcript(&pool, "D", &yeah, None).await.unwrap();
        assert_ne!(one, two);
        assert_ne!(three, four);
    }
}
