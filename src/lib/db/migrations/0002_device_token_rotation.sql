-- Device token rotation (docs/features/household-accounts.md, Device tokens).
-- A token older than 30 days is replaced; the one it replaced keeps working for 24 hours, so a
-- tablet that missed the new cookie isn't locked out. Only hashes are stored.

ALTER TABLE devices
  ADD COLUMN token_issued_at           timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN previous_token_hash       bytea UNIQUE,
  ADD COLUMN previous_token_expires_at timestamptz,
  ADD CHECK ((previous_token_hash IS NULL) = (previous_token_expires_at IS NULL));

CREATE INDEX devices_previous_token_idx ON devices (previous_token_hash) WHERE previous_token_hash IS NOT NULL;
