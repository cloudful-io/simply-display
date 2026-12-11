-- Calendars are Google calendars only; iCal addresses were dropped with single-household mode (#31).
-- The app before this change still works against it: it reads `source` and writes 'google'.
DELETE FROM calendars WHERE source <> 'google';
-- Also drops the check that tied each source to its column.
ALTER TABLE calendars DROP COLUMN encrypted_ical_url;
ALTER TABLE calendars ALTER COLUMN google_calendar_id SET NOT NULL;
ALTER TABLE calendars DROP CONSTRAINT calendars_source_check;
ALTER TABLE calendars ADD CONSTRAINT calendars_source_check CHECK (source = 'google');
ALTER TABLE calendars ALTER COLUMN source SET DEFAULT 'google';
