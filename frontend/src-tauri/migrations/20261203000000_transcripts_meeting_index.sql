-- PERFORMANCE: the meeting page counts and pages transcripts by meeting
-- (WHERE meeting_id = ? ORDER BY audio_start_time), and deleting a meeting
-- deletes its transcripts. Without this index each of those scans the whole
-- table, which grows with every meeting ever recorded.
CREATE INDEX IF NOT EXISTS idx_transcripts_meeting_start
    ON transcripts(meeting_id, audio_start_time);
