CREATE TABLE IF NOT EXISTS listing_moderation (
  member_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('report', 'block')),
  listing_id TEXT NOT NULL,
  publisher TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (member_id, action, listing_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS blocked_publisher
  ON listing_moderation(member_id, publisher) WHERE action = 'block';
