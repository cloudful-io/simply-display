import { describe, expect, it } from "vitest";
import { memberRows } from "@/app/settings/SettingsForm";
import { readClientConfig } from "@/lib/config";
import { parseFamilyMembers } from "@/lib/family";
import { householdGate, singleHouseholdGate } from "@/lib/gate";
import { configFor, membersFor } from "@/lib/householdConfig";
import {
  clientConfigFromSettings,
  DEFAULT_SETTINGS,
  familyMembersFromSettings,
  settingsFormFromData,
  settingsFromStored,
  settingsToForm,
  isSettingsPart,
  validateSettings,
  withSettingsPart,
  type HouseholdSettings,
  type SettingsForm,
} from "@/lib/settings";

const env = (vars: Record<string, string>) =>
  vars as unknown as NodeJS.ProcessEnv;

const form = (overrides: Partial<SettingsForm> = {}): SettingsForm => ({
  members: [
    { name: "Mia", nicknames: "" },
    { name: "Dad", nicknames: "Will, Daddy" },
    { name: "", nicknames: "" },
  ],
  temperatureUnit: "celsius",
  latitude: "40.7",
  longitude: "-74",
  locationName: "NYC",
  idleSeconds: "30",
  slideSeconds: "15",
  ...overrides,
});

const SAVED: HouseholdSettings = {
  members: [
    { name: "Mia", nicknames: [] },
    { name: "Dad", nicknames: ["Will", "Daddy"] },
  ],
  temperatureUnit: "celsius",
  fallbackLocation: { latitude: 40.7, longitude: -74, name: "NYC" },
  idleSeconds: 30,
  slideSeconds: 15,
};

const errorsFor = (overrides: Partial<SettingsForm>) => {
  const result = validateSettings(form(overrides));
  return result.ok ? {} : result.errors;
};

describe("settings validation", () => {
  it("accepts a valid form, skipping empty member rows", () => {
    expect(validateSettings(form())).toEqual({ ok: true, settings: SAVED });
  });

  it("accepts an empty location and no members", () => {
    const result = validateSettings(
      form({ members: [], latitude: " ", longitude: "", locationName: "" }),
    );
    expect(result).toEqual({
      ok: true,
      settings: { ...SAVED, members: [], fallbackLocation: null },
    });
  });

  it("rejects members FAMILY_MEMBERS would skip, saying why", () => {
    expect(
      errorsFor({ members: [{ name: "Big Sis", nicknames: "" }] }).members,
    ).toMatch(/“Big Sis” must be one word/);
    expect(
      errorsFor({ members: [{ name: "Mia", nicknames: "Little one" }] })
        .members,
    ).toMatch(/Nickname “Little one”/);
    expect(
      errorsFor({ members: [{ name: "", nicknames: "Daddy" }] }).members,
    ).toMatch(/Add a name for the nicknames “Daddy”/);
    expect(
      errorsFor({
        members: [
          { name: "Mia", nicknames: "" },
          { name: "Leo", nicknames: "mia" },
        ],
      }).members,
    ).toMatch(/“mia” is already used for Mia/);
    const thirteen = Array.from({ length: 13 }, (_, i) => ({
      name: `Kid${i}`,
      nicknames: "",
    }));
    expect(errorsFor({ members: thirteen }).members).toBe(
      "Up to 12 family members.",
    );
  });

  it("ignores a nickname repeating its own name", () => {
    const result = validateSettings(
      form({ members: [{ name: "Mia", nicknames: "mia, Mimi, Mimi" }] }),
    );
    expect(result.ok && result.settings.members).toEqual([
      { name: "Mia", nicknames: ["Mimi"] },
    ]);
  });

  it("rejects other fields with a message for each", () => {
    expect(errorsFor({ temperatureUnit: "kelvin" }).temperatureUnit).toBe(
      "Choose Fahrenheit or Celsius.",
    );
    expect(errorsFor({ longitude: "" }).fallbackLocation).toMatch(
      /both latitude and longitude/,
    );
    expect(errorsFor({ latitude: "91" }).fallbackLocation).toMatch(
      /Latitude must be/,
    );
    expect(errorsFor({ longitude: "west" }).fallbackLocation).toMatch(
      /Longitude must be/,
    );
    expect(
      errorsFor({ latitude: "", longitude: "", locationName: "Home" })
        .fallbackLocation,
    ).toMatch(/clear its name/);
    expect(
      errorsFor({ locationName: "x".repeat(61) }).fallbackLocation,
    ).toMatch(/up to 60/);
    for (const bad of ["0", "-5", "1.5", "ten", "", "86401"]) {
      expect(errorsFor({ idleSeconds: bad }).idleSeconds, bad).toMatch(
        /whole number of seconds from 1 to 86400/,
      );
    }
    expect(errorsFor({ slideSeconds: "0" }).slideSeconds).toMatch(
      /Time per photo/,
    );
  });

  it("reports every bad field at once", () => {
    expect(
      Object.keys(
        errorsFor({ temperatureUnit: "", idleSeconds: "0", slideSeconds: "x" }),
      ).sort(),
    ).toEqual(["idleSeconds", "slideSeconds", "temperatureUnit"]);
  });
});

describe("settings round trips", () => {
  it("fills the form from saved settings, and reads it back from the posted form", () => {
    const data = new FormData();
    const f = settingsToForm(SAVED);
    for (const m of f.members) {
      data.append("memberName", m.name);
      data.append("memberNicknames", m.nicknames);
    }
    for (const key of [
      "temperatureUnit",
      "latitude",
      "longitude",
      "locationName",
      "idleSeconds",
      "slideSeconds",
    ] as const)
      data.set(key, f[key]);
    expect(validateSettings(settingsFormFromData(data))).toEqual({
      ok: true,
      settings: SAVED,
    });
  });

  it("reads stored settings defensively", () => {
    expect(settingsFromStored(JSON.parse(JSON.stringify(SAVED)))).toEqual(
      SAVED,
    );
    expect(settingsFromStored(null)).toEqual(DEFAULT_SETTINGS);
    expect(
      settingsFromStored({
        idleSeconds: 0,
        slideSeconds: "x",
        temperatureUnit: "kelvin",
        fallbackLocation: { latitude: 200, longitude: 0 },
      }),
    ).toEqual(DEFAULT_SETTINGS);
    expect(
      settingsFromStored({
        members: [
          { name: "Big Sis" },
          { name: "Leo", nicknames: ["ok", "not ok", 3] },
          "Mia",
        ],
      }).members,
    ).toEqual([{ name: "Leo", nicknames: ["ok"] }]);
  });
});

describe("config source", () => {
  const ENV = env({
    TEMPERATURE_UNIT: "fahrenheit",
    IDLE_SECONDS: "90",
    FAMILY_MEMBERS: "Ana,Ben",
  });

  it("tags members exactly as FAMILY_MEMBERS would", () => {
    expect(familyMembersFromSettings(SAVED)).toEqual(
      parseFamilyMembers("Mia,Dad=Will|Daddy"),
    );
  });

  it("reads environment variables in single-household mode, whatever is saved", () => {
    expect(configFor("single", SAVED, ENV)).toEqual(readClientConfig(ENV));
    expect(membersFor("single", SAVED, ENV).map((m) => m.name)).toEqual([
      "Ana",
      "Ben",
    ]);
  });

  it("reads the household's settings in household mode, not the environment", () => {
    expect(configFor("household", SAVED, ENV)).toEqual({
      temperatureUnit: "celsius",
      fallbackLocation: { latitude: 40.7, longitude: -74, name: "NYC" },
      idleSeconds: 30,
      slideSeconds: 15,
      familyMembers: [
        { name: "Mia", label: "M" },
        { name: "Dad", label: "D" },
      ],
    });
    expect(membersFor("household", SAVED, ENV).map((m) => m.name)).toEqual([
      "Mia",
      "Dad",
    ]);
    expect(configFor("household", null, ENV)).toEqual(
      clientConfigFromSettings(DEFAULT_SETTINGS),
    );
    expect(membersFor("household", null, ENV)).toEqual([]);
  });

  it("opens /settings only to signed-in owners in household mode", () => {
    expect(
      singleHouseholdGate({
        pathname: "/settings",
        authMode: "locked",
        tokenValid: true,
      }),
    ).toEqual({ action: "not-found" });
    expect(
      householdGate({
        pathname: "/settings",
        configProblem: null,
        householdId: null,
      }),
    ).toEqual({ action: "redirect", to: "/signin" });
    const id = "0b6f6f2e-4a77-4c1e-9f6a-2d1f3b5c7e90";
    expect(
      householdGate({
        pathname: "/settings",
        configProblem: null,
        householdId: id,
      }),
    ).toEqual({ action: "allow", householdId: id, viewer: "owner" });
  });
});

describe("saving one part of the settings", () => {
  it("replaces only the submitted part, keeping the rest as saved", () => {
    const saved = form();
    // A part's form sends only its own fields; the rest arrive empty.
    const empty = settingsFormFromData(new FormData());
    const weather = {
      ...empty,
      temperatureUnit: "fahrenheit",
      latitude: "51.5",
      longitude: "-0.12",
      locationName: "London",
    };
    expect(withSettingsPart(saved, weather, "weather")).toEqual({
      ...saved,
      temperatureUnit: "fahrenheit",
      latitude: "51.5",
      longitude: "-0.12",
      locationName: "London",
    });
    expect(
      withSettingsPart(
        saved,
        { ...empty, members: [{ name: "Leo", nicknames: "" }] },
        "members",
      ),
    ).toEqual({ ...saved, members: [{ name: "Leo", nicknames: "" }] });
    expect(
      withSettingsPart(
        saved,
        { ...empty, idleSeconds: "90", slideSeconds: "20" },
        "timing",
      ),
    ).toEqual({ ...saved, idleSeconds: "90", slideSeconds: "20" });
  });

  it("knows only its parts", () => {
    expect(["members", "weather", "timing"].every(isSettingsPart)).toBe(true);
    expect(isSettingsPart("toString")).toBe(false);
    expect(isSettingsPart(null)).toBe(false);
  });
});

describe("settings form rows", () => {
  const blank = { name: "", nicknames: "" };
  const mia = { name: "Mia", nicknames: "" };

  it("offers one empty row to type into, without piling them up after each save", () => {
    expect(memberRows([])).toEqual([blank]);
    expect(memberRows([mia])).toEqual([mia, blank]);
    expect(memberRows([mia, blank, blank, blank])).toEqual([mia, blank]);
    expect(memberRows([blank, mia, blank])).toEqual([blank, mia, blank]);
  });

  it("stops at the member limit, keeping extra rows the owner typed", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => ({
      name: `K${i}`,
      nicknames: "",
    }));
    expect(memberRows(twelve)).toHaveLength(12);
    expect(
      memberRows([...twelve, { name: "Extra", nicknames: "" }]),
    ).toHaveLength(13);
  });
});
