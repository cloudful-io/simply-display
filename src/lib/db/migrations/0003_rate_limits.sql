-- Rate limits for pairing and sign-in (docs/features/household-accounts.md, Security and privacy).
-- One counter per key and fixed window, shared by every serverless instance. Keys are SHA-256
-- hashes of the limit's name and what it counts (an IP address or a pairing code), so neither is
-- stored as such. Old windows are deleted as new counts come in.

CREATE TABLE rate_limits (
  key          bytea NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL CHECK (count > 0),
  PRIMARY KEY (key, window_start)
);
CREATE INDEX rate_limits_window_idx ON rate_limits (window_start);
