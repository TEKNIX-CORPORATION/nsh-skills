/**
 * How far the design of an app has come: what it is for, its layout and the
 * person's yes to that, its theme. It stands in a file of the app's own beside
 * the manifest. An app without one is like any other.
 */

export const DESIGN_FILE = "design.json";
/** What to read next in each state. */
const PAGES = { context: "context", layout: "layout", theme: "theme", bad_design_file: "layout" };
const FIELDS = ["layout", "approved", "said", "screens", "theme", "own_font", "began_with_theme"];
const MARK = /^[0-9a-f]{6,64}$/;
/** A short name, as a person says it, that is safe to print. */
export const isThemeName = (name) => typeof name === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(name);

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";

/** `state` is "none", "layout", "theme", "done", or "bad_design_file" with the `field` that cannot be used. */
export function readDesign(text) {
  if (text === null || text === undefined) return { state: "none", own_font: null };
  const bad = (field) => ({ state: "bad_design_file", field, own_font: null });
  let said;
  try {
    said = JSON.parse(text);
  } catch {
    return bad(DESIGN_FILE);
  }
  if (!isObject(said)) return bad(DESIGN_FILE);
  const unknown = Object.keys(said).find((name) => !FIELDS.includes(name));
  if (unknown !== undefined) return bad(unknown.slice(0, 60));
  const { layout, approved = null, screens = null, theme = null, own_font = null, began_with_theme = false } = said;
  if (own_font !== null && !isText(own_font)) return bad("own_font");
  // Somebody has only said which typeface the app has.
  if (layout === undefined && Object.keys(said).every((name) => name === "own_font")) return { state: "none", own_font };
  if (!["draft", "approved"].includes(layout)) return bad("layout");
  const isApproved = layout === "approved";
  if (approved === null ? isApproved : !(typeof approved === "string" && /^\d{4}-\d{2}-\d{2}$/.test(approved))) return bad("approved");
  if (screens === null ? isApproved : !(isObject(screens) && Object.values(screens).every((mark) => typeof mark === "string" && MARK.test(mark)))) return bad("screens");
  // A yes that nobody can be quoted with is none.
  if (said.said === undefined ? isApproved : !isText(said.said)) return bad("said");
  if (theme !== null && !(isApproved && isThemeName(theme))) return bad("theme");
  if (typeof began_with_theme !== "boolean") return bad("began_with_theme");
  return { state: !isApproved ? "layout" : theme === null ? "theme" : "done", layout, approved, said: said.said ?? null, screens, theme, own_font, began_with_theme };
}

/** The same with the text it was read from: null where there is none, undefined where something of that name is no text. */
export async function designIn(apps, root) {
  let text;
  try {
    text = (await apps.read(root, [DESIGN_FILE])).get(DESIGN_FILE) ?? null;
  } catch {
    return { ...readDesign(""), text: undefined };
  }
  return { ...readDesign(text), text };
}

export function designText({ layout, approved, said, screens, theme, own_font, began_with_theme }) {
  const fields = { layout, ...(approved && { approved }), ...(said && { said }), ...(screens && { screens }), theme, ...(own_font && { own_font }), ...(began_with_theme && { began_with_theme }) };
  return `${JSON.stringify(fields, null, 2)}\n`;
}

/** What to say of it to an agent: the state, the page about what is due, and what is wrong with the file. Null where there is nothing to say. */
export function stageFor(deps, { state, field, theme }) {
  if (state === "none") return null;
  return { state, ...(PAGES[state] && { page: deps.pageOf(PAGES[state]) }), ...(field && { field }), ...(state === "done" && { theme }) };
}

/** Which step an app is at that somebody begins to work on. A new one has not even been thought about until its file says otherwise. */
export async function stageOf(deps, { app, intent }) {
  const design = app.root === null ? { state: "none" } : await designIn(deps.apps, app.root);
  return stageFor(deps, intent === "create" && design.state === "none" ? { state: "context" } : design);
}

/** The step that is still due once an app is as it should be, or null. */
export async function stageLeft(deps, app) {
  const design = await designIn(deps.apps, app.root);
  return design.state === "done" ? null : stageFor(deps, design);
}
