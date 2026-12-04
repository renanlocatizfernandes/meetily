//! Brings back who spoke in meetings saved without voices.
//!
//! Up to 1.5.0 the screen built each saved segment from the live event and
//! left `speaker_key` and `speaker_label` out, so the database got NULL for
//! every segment while `transcripts.json` in the recording folder kept them.
//! Opening such a meeting copies the voices back from that file. It only
//! touches meetings where no segment has a voice yet, so running it twice or
//! on a meeting with voices does nothing.

use std::collections::HashMap;
use std::path::Path;

use serde::Deserialize;
use sqlx::{Row, SqlitePool};
use tauri::Manager;

#[derive(Debug, Deserialize)]
struct SavedFile {
    #[serde(default)]
    segments: Vec<SavedSegment>,
}

#[derive(Debug, Deserialize)]
struct SavedSegment {
    #[serde(default)]
    text: String,
    #[serde(default)]
    audio_start_time: f64,
    #[serde(default)]
    speaker: Option<String>,
    #[serde(default)]
    speaker_key: Option<String>,
}

/// Start time in milliseconds: the key both copies share.
fn start_key(seconds: f64) -> i64 {
    (seconds * 1000.0).round() as i64
}

struct Voice {
    text: String,
    key: String,
    label: Option<String>,
}

/// For each database row `(id, text, start)`, the voice of the file segment
/// with the same start; when two segments start together (one per channel),
/// the one with the same text.
fn match_rows(rows: &[(String, String, Option<f64>)], segments: Vec<SavedSegment>) -> Vec<(String, String, Option<String>)> {
    let mut by_start: HashMap<i64, Vec<Voice>> = HashMap::new();
    for segment in segments {
        let Some(key) = segment.speaker_key.map(|key| key.trim().to_string()).filter(|key| !key.is_empty()) else {
            continue;
        };
        let label = segment.speaker.map(|label| label.trim().to_string()).filter(|label| !label.is_empty());
        by_start
            .entry(start_key(segment.audio_start_time))
            .or_default()
            .push(Voice { text: segment.text.trim().to_string(), key, label });
    }
    let mut found = Vec::new();
    for (id, text, start) in rows {
        let Some(start) = start else { continue };
        let Some(candidates) = by_start.get(&start_key(*start)) else { continue };
        let text = text.trim();
        let voice = candidates
            .iter()
            .find(|voice| voice.text == text)
            .or_else(|| (candidates.len() == 1).then(|| &candidates[0]));
        if let Some(voice) = voice {
            found.push((id.clone(), voice.key.clone(), voice.label.clone()));
        }
    }
    found
}

/// Copies the voices from `folder/transcripts.json` into the meeting's rows.
/// Returns how many segments got a voice.
pub async fn restore_from_folder(pool: &SqlitePool, meeting_id: &str, folder: &Path) -> Result<usize, String> {
    let has_voices: i64 = sqlx::query(
        "SELECT COUNT(*) AS n FROM transcripts WHERE meeting_id = ? AND speaker_key IS NOT NULL AND TRIM(speaker_key) != ''",
    )
    .bind(meeting_id)
    .fetch_one(pool)
    .await
    .and_then(|row| row.try_get("n"))
    .map_err(|_| "Não foi possível ler a transcrição.".to_string())?;
    if has_voices > 0 {
        return Ok(0);
    }
    let Ok(raw) = tokio::fs::read(folder.join("transcripts.json")).await else {
        return Ok(0);
    };
    let Ok(file) = serde_json::from_slice::<SavedFile>(&raw) else {
        return Ok(0);
    };
    if !file.segments.iter().any(|segment| segment.speaker_key.as_deref().is_some_and(|key| !key.trim().is_empty())) {
        return Ok(0);
    }

    let rows: Vec<(String, String, Option<f64>)> =
        sqlx::query("SELECT id, transcript, audio_start_time FROM transcripts WHERE meeting_id = ?")
            .bind(meeting_id)
            .fetch_all(pool)
            .await
            .map_err(|_| "Não foi possível ler a transcrição.".to_string())?
            .into_iter()
            .filter_map(|row| {
                Some((row.try_get("id").ok()?, row.try_get("transcript").ok()?, row.try_get("audio_start_time").ok()?))
            })
            .collect();
    let matched = match_rows(&rows, file.segments);
    if matched.is_empty() {
        return Ok(0);
    }

    let mut transaction = pool.begin().await.map_err(|_| "Não foi possível salvar as vozes.".to_string())?;
    let mut labels: HashMap<String, String> = HashMap::new();
    for (id, key, label) in &matched {
        sqlx::query("UPDATE transcripts SET speaker_key = ?, speaker = COALESCE(speaker, ?) WHERE id = ? AND meeting_id = ?")
            .bind(key)
            .bind(label.as_deref())
            .bind(id)
            .bind(meeting_id)
            .execute(&mut *transaction)
            .await
            .map_err(|_| "Não foi possível salvar as vozes.".to_string())?;
        if let Some(label) = label {
            labels.entry(key.clone()).or_insert_with(|| label.clone());
        }
    }
    // Same as saving a meeting: one name per voice. A name already there wins.
    for (key, label) in &labels {
        sqlx::query(
            "INSERT INTO speaker_aliases (meeting_id, speaker_key, display_name) VALUES (?, ?, ?)
             ON CONFLICT(meeting_id, speaker_key) DO NOTHING",
        )
        .bind(meeting_id)
        .bind(key)
        .bind(label)
        .execute(&mut *transaction)
        .await
        .map_err(|_| "Não foi possível salvar as vozes.".to_string())?;
    }
    transaction.commit().await.map_err(|_| "Não foi possível salvar as vozes.".to_string())?;
    log::info!("Speakers: restored voices of {} segments for meeting {}", matched.len(), meeting_id);
    Ok(matched.len())
}

/// Called when a meeting opens. Returns how many segments got a voice (0 when
/// there was nothing to do).
#[tauri::command]
pub async fn restore_meeting_speakers(app: tauri::AppHandle<tauri::Wry>, meeting_id: String) -> Result<usize, String> {
    let Some(state) = app.try_state::<crate::state::AppState>() else {
        return Ok(0);
    };
    let pool = state.db_manager.pool();
    let folder: Option<String> = sqlx::query("SELECT folder_path FROM meetings WHERE id = ?")
        .bind(&meeting_id)
        .fetch_optional(pool)
        .await
        .map_err(|_| "Não foi possível ler a reunião.".to_string())?
        .and_then(|row| row.try_get::<Option<String>, _>("folder_path").ok().flatten())
        .filter(|path| !path.trim().is_empty());
    let Some(folder) = folder else {
        return Ok(0);
    };
    restore_from_folder(pool, &meeting_id, Path::new(&folder)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn pool() -> SqlitePool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        for statement in [
            "CREATE TABLE transcripts (id TEXT PRIMARY KEY, meeting_id TEXT NOT NULL, transcript TEXT NOT NULL,
             audio_start_time REAL, speaker TEXT, speaker_key TEXT)",
            "CREATE TABLE speaker_aliases (meeting_id TEXT NOT NULL, speaker_key TEXT NOT NULL, display_name TEXT NOT NULL,
             PRIMARY KEY (meeting_id, speaker_key))",
        ] {
            sqlx::query(statement).execute(&pool).await.unwrap();
        }
        pool
    }

    async fn row(pool: &SqlitePool, id: &str, text: &str, start: f64) {
        sqlx::query("INSERT INTO transcripts (id, meeting_id, transcript, audio_start_time) VALUES (?, 'm1', ?, ?)")
            .bind(id)
            .bind(text)
            .bind(start)
            .execute(pool)
            .await
            .unwrap();
    }

    fn folder_with(json: &str) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("transcripts.json"), json).unwrap();
        dir
    }

    const FILE: &str = r#"{"version":"1.0","segments":[
        {"id":"seg_0","text":"Bom dia, pessoal.","audio_start_time":1.25,"audio_end_time":2.0,"duration":0.75,
         "display_time":"10:00:01","confidence":0.9,"sequence_id":0,"speaker":"Você","speaker_key":"mic:0"},
        {"id":"seg_1","text":"Bom dia! Podemos começar.","audio_start_time":3.5,"audio_end_time":5.0,"duration":1.5,
         "display_time":"10:00:03","confidence":0.9,"sequence_id":1,"speaker":"Pessoa 1","speaker_key":"system:1"},
        {"id":"seg_2","text":"Eu mostro a proposta.","audio_start_time":7.0,"audio_end_time":8.0,"duration":1.0,
         "display_time":"10:00:07","confidence":0.9,"sequence_id":2,"speaker":"Pessoa 2","speaker_key":"system:2"},
        {"id":"seg_3","text":"Ao mesmo tempo.","audio_start_time":7.0,"audio_end_time":8.0,"duration":1.0,
         "display_time":"10:00:07","confidence":0.9,"sequence_id":3,"speaker":"Você","speaker_key":"mic:0"}
    ]}"#;

    #[tokio::test]
    async fn voices_come_back_from_the_recording_folder() {
        let pool = pool().await;
        row(&pool, "t1", "Bom dia, pessoal.", 1.25).await;
        row(&pool, "t2", "Bom dia! Podemos começar.", 3.5).await;
        row(&pool, "t3", "Eu mostro a proposta.", 7.0).await;
        row(&pool, "t4", "Ao mesmo tempo.", 7.0).await;
        row(&pool, "t5", "Sem par no arquivo.", 99.0).await;
        let dir = folder_with(FILE);

        assert_eq!(restore_from_folder(&pool, "m1", dir.path()).await.unwrap(), 4);
        let keys: Vec<(String, Option<String>, Option<String>)> =
            sqlx::query("SELECT id, speaker_key, speaker FROM transcripts ORDER BY id")
                .fetch_all(&pool)
                .await
                .unwrap()
                .into_iter()
                .map(|row| (row.get("id"), row.get("speaker_key"), row.get("speaker")))
                .collect();
        assert_eq!(keys[0], ("t1".into(), Some("mic:0".into()), Some("Você".into())));
        assert_eq!(keys[1].1.as_deref(), Some("system:1"));
        assert_eq!(keys[2].1.as_deref(), Some("system:2"));
        assert_eq!(keys[3].1.as_deref(), Some("mic:0"));
        assert_eq!(keys[4].1, None);
        let aliases: i64 = sqlx::query("SELECT COUNT(*) AS n FROM speaker_aliases WHERE meeting_id = 'm1'")
            .fetch_one(&pool)
            .await
            .unwrap()
            .get("n");
        assert_eq!(aliases, 3);

        // Once the meeting has voices, nothing more happens.
        assert_eq!(restore_from_folder(&pool, "m1", dir.path()).await.unwrap(), 0);
    }

    #[tokio::test]
    async fn a_name_given_earlier_is_kept_and_missing_files_are_fine() {
        let pool = pool().await;
        row(&pool, "t2", "Bom dia! Podemos começar.", 3.5).await;
        sqlx::query("INSERT INTO speaker_aliases VALUES ('m1', 'system:1', 'Tavares')").execute(&pool).await.unwrap();

        let empty = tempfile::tempdir().unwrap();
        assert_eq!(restore_from_folder(&pool, "m1", empty.path()).await.unwrap(), 0);
        let broken = folder_with("{ não é json");
        assert_eq!(restore_from_folder(&pool, "m1", broken.path()).await.unwrap(), 0);

        let dir = folder_with(FILE);
        assert_eq!(restore_from_folder(&pool, "m1", dir.path()).await.unwrap(), 1);
        let name: String = sqlx::query("SELECT display_name FROM speaker_aliases WHERE speaker_key = 'system:1'")
            .fetch_one(&pool)
            .await
            .unwrap()
            .get("display_name");
        assert_eq!(name, "Tavares");
    }
}
