-- Up to 1.6.1 a client from the known list was accepted even when its name
-- was never said in the conversation, so small models tagged most meetings
-- with the same client. This flag makes the one-time repair in
-- organize::service::repair_unsupported_clients run once.
ALTER TABLE organization_settings ADD COLUMN clients_checked INTEGER NOT NULL DEFAULT 0;
