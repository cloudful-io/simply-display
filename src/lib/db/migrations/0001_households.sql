-- Households, owners, devices and their data (docs/features/household-accounts.md, Data model).
-- Everything a household owns is deleted with it (ON DELETE CASCADE).

CREATE TABLE households (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  -- Members, units, fallback location, timing and the optional shared-album link.
  settings   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One owner per household (decided in #17), so household_id is unique.
CREATE TABLE owners (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL UNIQUE REFERENCES households (id) ON DELETE CASCADE,
  google_sub   text NOT NULL UNIQUE,
  email        text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- The owner's Google refresh token, encrypted by the app before it's stored.
CREATE TABLE google_grants (
  owner_id                uuid PRIMARY KEY REFERENCES owners (id) ON DELETE CASCADE,
  encrypted_refresh_token bytea NOT NULL,
  scopes                  text[] NOT NULL DEFAULT '{}',
  updated_at              timestamptz NOT NULL DEFAULT now()
);

-- Paired tablets. Only a hash of each device token is stored.
CREATE TABLE devices (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES households (id) ON DELETE CASCADE,
  name         text NOT NULL,
  token_hash   bytea NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  revoked_at   timestamptz
);
CREATE INDEX devices_household_idx ON devices (household_id);

-- Codes shown on unpaired tablets. They exist before any household approves them, so they have no
-- household_id; an approved code points at the device it created. Only a hash of each code is stored.
CREATE TABLE pairing_codes (
  code_hash          bytea PRIMARY KEY,
  device_nonce       text NOT NULL,
  expires_at         timestamptz NOT NULL,
  approved_device_id uuid REFERENCES devices (id) ON DELETE CASCADE,
  attempts           integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pairing_codes_expires_idx ON pairing_codes (expires_at);

-- Calendars shown on the household's tablets: a Google calendar, or a secret iCal address (encrypted).
CREATE TABLE calendars (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id       uuid NOT NULL REFERENCES households (id) ON DELETE CASCADE,
  source             text NOT NULL CHECK (source IN ('google', 'ical')),
  google_calendar_id text,
  encrypted_ical_url bytea,
  display_name       text NOT NULL,
  -- Order in the legend, which also picks the colour.
  position           integer NOT NULL CHECK (position >= 0),
  CHECK (
    (source = 'google' AND google_calendar_id IS NOT NULL AND encrypted_ical_url IS NULL)
    OR (source = 'ical' AND encrypted_ical_url IS NOT NULL AND google_calendar_id IS NULL)
  ),
  UNIQUE (household_id, google_calendar_id)
);
CREATE INDEX calendars_household_idx ON calendars (household_id, position);

-- Photos picked in the Google Photos Picker. The app keeps a screen-sized copy at storage_key.
CREATE TABLE photos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id    uuid NOT NULL REFERENCES households (id) ON DELETE CASCADE,
  picker_media_id text NOT NULL,
  storage_key     text NOT NULL UNIQUE,
  width           integer NOT NULL CHECK (width > 0),
  height          integer NOT NULL CHECK (height > 0),
  position        integer NOT NULL CHECK (position >= 0),
  picked_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (household_id, picker_media_id)
);
CREATE INDEX photos_household_idx ON photos (household_id, position);
