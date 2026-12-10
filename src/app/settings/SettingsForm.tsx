"use client";

import { useActionState, useRef, useState } from "react";
import { MAX_MEMBERS } from "@/lib/family";
import {
  MAX_LOCATION_NAME,
  MAX_SECONDS,
  type SettingsField,
  type SettingsForm as Form,
  type SettingsPart,
} from "@/lib/settings";
import { saveSettings, type SaveState } from "./actions";

type MemberRow = Form["members"][number];
const BLANK: MemberRow = { name: "", nicknames: "" };

/** The rows as entered (without trailing empty ones), plus one empty row to type into, up to the limit. */
export function memberRows(members: Form["members"]): Form["members"] {
  const isEmpty = (m: MemberRow) => !m.name.trim() && !m.nicknames.trim();
  let end = members.length;
  while (end > 0 && isEmpty(members[end - 1])) end--;
  const rows = members.slice(0, end);
  return rows.length < MAX_MEMBERS ? [...rows, { ...BLANK }] : rows;
}

/** The member rows, with buttons to add and remove them before saving. */
function MemberFields({
  initial,
  invalid,
}: {
  initial: Form["members"];
  invalid: Record<string, unknown>;
}) {
  const [rows, setRows] = useState(() =>
    memberRows(initial).map((m, id) => ({ ...m, id })),
  );
  const nextId = useRef(rows.length);
  const [added, setAdded] = useState<number | null>(null);

  const change = (id: number, field: keyof MemberRow, value: string) =>
    setRows((rs) =>
      rs.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    );
  const add = () => {
    const id = nextId.current++;
    setRows((rs) =>
      rs.length >= MAX_MEMBERS ? rs : [...rs, { ...BLANK, id }],
    );
    setAdded(id);
  };
  const remove = (id: number) =>
    setRows((rs) => {
      const left = rs.filter((r) => r.id !== id);
      return left.length ? left : [{ ...BLANK, id: nextId.current++ }];
    });

  return (
    <>
      <div
        className="settings-members"
        role="group"
        aria-label="Family members"
      >
        <span aria-hidden>Name</span>
        <span aria-hidden>Nicknames</span>
        <span aria-hidden />
        {rows.map((m, i) => (
          <div className="settings-member" key={m.id}>
            <input
              name="memberName"
              value={m.name}
              onChange={(e) => change(m.id, "name", e.target.value)}
              aria-label={`Member ${i + 1} name`}
              autoComplete="off"
              autoFocus={m.id === added}
              {...invalid}
            />
            <input
              name="memberNicknames"
              value={m.nicknames}
              onChange={(e) => change(m.id, "nicknames", e.target.value)}
              aria-label={`Member ${i + 1} nicknames`}
              placeholder="e.g. Will, Daddy"
              autoComplete="off"
              {...invalid}
            />
            <button
              type="button"
              className="settings-remove"
              onClick={() => remove(m.id)}
              disabled={rows.length === 1 && !m.name && !m.nicknames}
              aria-label={`Remove member ${i + 1}${m.name.trim() ? ` (${m.name.trim()})` : ""}`}
              title="Remove"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="settings-add"
        onClick={add}
        disabled={rows.length >= MAX_MEMBERS}
      >
        + Add member
      </button>
    </>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="settings-error" role="alert">
      {message}
    </p>
  ) : null;
}

/** One part of the settings (family members, weather, or slideshow timing), saved on its own. */
export default function SettingsForm({
  initial,
  part,
}: {
  initial: Form;
  part: SettingsPart;
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(
    saveSettings,
    {
      form: initial,
      errors: {},
      saved: false,
      version: 0,
    },
  );
  const { form, errors } = state;
  const invalid = (field: SettingsField) =>
    errors[field]
      ? { "aria-invalid": true, "aria-describedby": `${field}-error` }
      : {};

  return (
    // Re-mounted after each save so the fields show what the server kept.
    <form key={state.version} action={action} noValidate>
      <input type="hidden" name="part" value={part} />
      {part === "members" ? (
        <fieldset>
          <legend>Family members</legend>
          <p className="settings-help">
            Tag an event by writing @Name in its description. Names and
            nicknames are one word each; separate nicknames with commas. Up to{" "}
            {MAX_MEMBERS} people. Changes apply when you save.
          </p>
          <MemberFields initial={form.members} invalid={invalid("members")} />
          <FieldError id="members-error" message={errors.members} />
        </fieldset>
      ) : part === "weather" ? (
        <fieldset>
          <legend>Weather</legend>
          <label>
            Units
            <select
              name="temperatureUnit"
              defaultValue={form.temperatureUnit}
              {...invalid("temperatureUnit")}
            >
              <option value="fahrenheit">Fahrenheit (°F, mph, in)</option>
              <option value="celsius">Celsius (°C, km/h, mm)</option>
            </select>
          </label>
          <FieldError
            id="temperatureUnit-error"
            message={errors.temperatureUnit}
          />
          <p className="settings-help">
            Fallback location, used when the tablet won’t share its own. Leave
            empty for none.
          </p>
          <div className="settings-row">
            <label>
              Latitude
              <input
                name="latitude"
                inputMode="decimal"
                defaultValue={form.latitude}
                placeholder="40.7128"
                {...invalid("fallbackLocation")}
              />
            </label>
            <label>
              Longitude
              <input
                name="longitude"
                inputMode="decimal"
                defaultValue={form.longitude}
                placeholder="-74.006"
                {...invalid("fallbackLocation")}
              />
            </label>
            <label>
              Place name
              <input
                name="locationName"
                defaultValue={form.locationName}
                maxLength={MAX_LOCATION_NAME}
                placeholder="New York"
                {...invalid("fallbackLocation")}
              />
            </label>
          </div>
          <FieldError
            id="fallbackLocation-error"
            message={errors.fallbackLocation}
          />
        </fieldset>
      ) : (
        <fieldset>
          <legend>Slideshow timing</legend>
          <div className="settings-row">
            <label>
              Seconds before photos return
              <input
                name="idleSeconds"
                inputMode="numeric"
                defaultValue={form.idleSeconds}
                {...invalid("idleSeconds")}
              />
            </label>
            <label>
              Seconds per photo
              <input
                name="slideSeconds"
                inputMode="numeric"
                defaultValue={form.slideSeconds}
                {...invalid("slideSeconds")}
              />
            </label>
          </div>
          <p className="settings-help">
            Whole numbers from 1 to {MAX_SECONDS}.
          </p>
          <FieldError id="idleSeconds-error" message={errors.idleSeconds} />
          <FieldError id="slideSeconds-error" message={errors.slideSeconds} />
        </fieldset>
      )}

      <div className="settings-actions">
        <button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <p
          role="status"
          className={
            state.message || Object.keys(errors).length
              ? "settings-error"
              : "settings-saved"
          }
        >
          {state.message ??
            (Object.keys(errors).length
              ? "Nothing was saved. Fix the fields marked above."
              : state.saved
                ? "Saved. Reload the display to see the changes."
                : "")}
        </p>
      </div>
    </form>
  );
}
