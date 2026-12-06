// apps/atomic-upload/assessment.js
// Builds an Atomic Assessments assessment from an imported activity
// ("New from existing activity") and applies a settings profile.

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TYPES = {
  checkbox: ["checkbox", "switch"],
  number: ["spinbutton", "textbox"],
  text: ["textbox"],
  date: ["textbox"],
  select: ["combobox", "listbox"],
};

/** Checks a profile's shape before any browser work. Returns a list of problems. */
export function checkProfile(profile) {
  const problems = [];
  if (!profile || typeof profile !== "object") return ["profile is not an object"];
  if (profile.settings && !Array.isArray(profile.settings)) problems.push("settings must be a list");
  for (const [i, s] of (profile.settings || []).entries()) {
    if (!s.label) problems.push(`setting ${i + 1}: missing label`);
    if (!TYPES[s.type]) problems.push(`setting ${i + 1} (${s.label}): type must be one of ${Object.keys(TYPES).join(", ")}`);
    if (s.value === undefined) problems.push(`setting ${i + 1} (${s.label}): missing value`);
  }
  return problems;
}

// Finds a setting's control by role, so the "Time limit" checkbox and the
// "Time Limit" minutes box are told apart; falls back to the label text.
function control(f, s) {
  const name = new RegExp(`^\\s*${esc(s.label)}\\s*$`);
  const roles = TYPES[s.type];
  let loc = f.getByRole(roles[0], { name });
  for (const r of roles.slice(1)) loc = loc.or(f.getByRole(r, { name }));
  return { exact: loc.first(), loose: f.getByLabel(new RegExp(esc(s.label), "i")).first() };
}

async function applySetting(f, s) {
  const { exact, loose } = control(f, s);
  const el = (await exact.count()) ? exact : loose;
  if (!(await el.count())) throw new Error("not found on screen");
  await el.scrollIntoViewIfNeeded({ timeout: 10000 });
  if (s.type === "checkbox") {
    const want = Boolean(s.value);
    const isOn = async () => {
      const aria = await el.getAttribute("aria-checked");
      return aria != null ? aria === "true" : el.isChecked();
    };
    if ((await isOn()) !== want) await el.click({ timeout: 10000 });
    if ((await isOn()) !== want) throw new Error(`could not set to ${want}`);
  } else if (s.type === "select") {
    const tag = await el.evaluate((n) => n.tagName.toLowerCase());
    if (tag === "select") await el.selectOption({ label: String(s.value) });
    else {
      await el.click();
      await f.getByRole("option", { name: String(s.value) }).first().click();
    }
  } else {
    await el.fill(String(s.value));
    await el.press("Tab");
    if (s.type !== "date") {
      const now = await el.inputValue();
      const same = s.type === "number" ? Number(now) === Number(s.value) : now === String(s.value);
      if (!same) throw new Error(`field shows "${now}" after typing "${s.value}"`);
    }
  }
}

async function openSection(f, S, section) {
  const sec = S.settingsSection(f, section);
  if (!(await sec.isVisible().catch(() => false))) await S.settingsMoreOptions(f).click();
  await sec.click();
}

/** step(name, fn) comes from run.js so every part gets its own screenshot. */
export async function buildAssessment({ f, S, step, activityName, title, profile, timeoutMs }) {
  await step("new from existing activity", async () => {
    const [named, sibling] = S.newAssessmentDropdown(f);
    await ((await named.count()) ? named : sibling).click();
    await S.newFromExistingActivity(f).click();
  });

  await step("pick activity", async () => {
    const search = S.activitySearch(f);
    if (await search.isVisible().catch(() => false)) await search.fill(activityName);
    await S.activityByName(f, activityName).click();
  });

  await step("set title", async () => {
    const field = S.assessmentName(f);
    await field.fill(title);
  });

  await step("open settings", () => S.settingsTab(f).click());

  if (profile.preset) {
    await step("load preset", async () => {
      await S.loadPresets(f).click();
      await S.presetByName(f, profile.preset).click();
    });
  }

  await step("apply settings", async () => {
    const problems = [];
    let section = null;
    for (const s of profile.settings || []) {
      try {
        if (s.section && s.section !== section) {
          await openSection(f, S, s.section);
          section = s.section;
        }
        await applySetting(f, s);
      } catch (e) {
        problems.push(`${s.section ? `${s.section} > ` : ""}${s.label}: ${e.message.split("\n")[0]}`);
      }
    }
    // Never save an assessment with settings missing.
    if (problems.length) throw new Error(`settings not applied, assessment NOT saved: ${problems.join("; ")}`);
  });

  await step("save", async () => {
    await S.saveAssessment(f).click();
    await S.savedMessage(f).waitFor({ timeout: timeoutMs });
  });
}
