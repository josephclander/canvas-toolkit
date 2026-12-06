// apps/atomic-upload/selectors.js
//
// How the tool finds each button in Canvas and Atomic Assessments.
//
// Every label below is a case-insensitive regular expression. The defaults come
// from Atomic Jolt's public help pages and university guides, NOT from a live
// screen, so expect some to need changing. Override any of them without
// touching the code, in <workspace>/toolkit.config.json:
//
//   "atomicUpload": { "labels": { "addContent": "add items" } }
//
// `npm run atomic-upload -- --record <courseId>` opens the recorder to see the
// real names.

export const DEFAULT_LABELS = {
  toolNav: "^atomic assessments$", // Canvas course menu link
  mainMenu: "menu|more options|navigation",
  contentManager: "content manager",
  contentMoreOptions: "more options|options|more",
  addContent: "add (content|activities)",
  importFormat: "^qti", // option or tab in the import dialog
  selectFile: "select file|choose file|browse",
  upload: "upload file|^upload$|^import$",
  importDone: "import (is )?complete|successfully imported|import succeeded|upload complete",
  importFailed: "unknown file format|there were issues|import failed|error importing",
  newAssessment: "^\\s*new (assignment|assessment)\\s*$",
  newAssessmentMenu: "new (assignment|assessment) (options|dropdown|menu)|more new",
  newFromExisting: "new from existing activity",
  activitySearch: "search",
  assessmentName: "assignment name|assessment name|^title$|^name$",
  settingsTab: "^settings$",
  settingsMoreOptions: "^more options$",
  loadPresets: "load presets?",
  save: "^save$",
  saved: "saved|successfully (created|updated)",
};

// Canvas markup, stable across schools.
export const TOOL_FRAME = 'iframe#tool_content, iframe[name="tool_content"]';
export const COURSE_NAV = "#section-tabs";

export function createSelectors(overrides = {}) {
  const unknown = Object.keys(overrides).filter((k) => !(k in DEFAULT_LABELS));
  if (unknown.length) throw new Error(`atomicUpload.labels: unknown key(s) ${unknown.join(", ")}. Known: ${Object.keys(DEFAULT_LABELS).join(", ")}`);
  const L = Object.fromEntries(Object.entries({ ...DEFAULT_LABELS, ...overrides }).map(([k, v]) => [k, new RegExp(v, "i")]));
  const btn = (f, re) => f.getByRole("button", { name: re });
  const item = (f, re) => f.getByRole("menuitem", { name: re });

  return {
    labels: L,
    toolNavLink: (page) => page.locator(COURSE_NAV).getByRole("link", { name: L.toolNav }).first(),
    mainMenuButton: (f) => btn(f, L.mainMenu).first(),
    contentManager: (f) =>
      item(f, L.contentManager).or(f.getByRole("tab", { name: L.contentManager })).or(f.getByRole("link", { name: L.contentManager })).first(),
    contentMoreOptions: (f) => btn(f, L.contentMoreOptions).last(),
    addContent: (f) => item(f, L.addContent).or(btn(f, L.addContent)).first(),
    formatSelect: (f) => f.getByRole("combobox").first(),
    formatOption: (f) => f.getByRole("option", { name: L.importFormat }).first(),
    formatTab: (f) => f.getByRole("tab", { name: L.importFormat }).first(),
    fileInput: (f) => f.locator('input[type="file"]').first(),
    selectFileButton: (f) => btn(f, L.selectFile).first(),
    uploadButton: (f) => btn(f, L.upload).first(),
    importDone: (f) => f.getByText(L.importDone).first(),
    importFailed: (f) => f.getByText(L.importFailed).first(),
    // Tried in order: a button named like a dropdown, then the button right after "New Assignment".
    newAssessmentDropdown: (f) => [
      btn(f, L.newAssessmentMenu).first(),
      btn(f, L.newAssessment).first().locator("xpath=following-sibling::button[1]"),
    ],
    newFromExistingActivity: (f) => item(f, L.newFromExisting).or(f.getByText(L.newFromExisting)).first(),
    activitySearch: (f) => f.getByRole("searchbox").or(f.getByPlaceholder(L.activitySearch)).first(),
    activityByName: (f, name) => f.getByText(name, { exact: true }).first(),
    assessmentName: (f) => f.getByLabel(L.assessmentName).first(),
    settingsTab: (f) => f.getByRole("tab", { name: L.settingsTab }).or(btn(f, L.settingsTab)).first(),
    settingsMoreOptions: (f) => btn(f, L.settingsMoreOptions).or(f.getByText(L.settingsMoreOptions)).first(),
    settingsSection: (f, name) =>
      f.getByRole("tab", { name }).or(f.getByRole("button", { name })).or(f.getByText(name, { exact: true })).first(),
    loadPresets: (f) => btn(f, L.loadPresets).or(f.getByText(L.loadPresets)).first(),
    presetByName: (f, name) => f.getByRole("menuitem", { name }).or(f.getByText(name, { exact: true })).first(),
    saveAssessment: (f) => btn(f, L.save).first(),
    savedMessage: (f) => f.getByText(L.saved).first(),
  };
}
