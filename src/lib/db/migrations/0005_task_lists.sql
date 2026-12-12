-- The Google Tasks lists a household shows on its display (#77). The tasks stay in Google; only the
-- choice, its order and the list names are kept here.
CREATE TABLE task_lists (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id       uuid NOT NULL REFERENCES households (id) ON DELETE CASCADE,
  google_tasklist_id text NOT NULL,
  display_name       text NOT NULL,
  position           integer NOT NULL CHECK (position >= 0),
  UNIQUE (household_id, google_tasklist_id)
);
CREATE INDEX task_lists_household_idx ON task_lists (household_id, position);
