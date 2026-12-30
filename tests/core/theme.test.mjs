import assert from "node:assert/strict";
import { test } from "node:test";
import { colorOf, contrast, painted, themeFindings } from "../../skills/nsh-app/scripts/core/theme.mjs";

const side = (values) => Object.fromEntries(Object.entries(values).map(([name, value], at) => [name, { value, line: at + 1 }]));
const found = ({ both = {}, light = {}, dark = {}, appearance = null }) => themeFindings({ appearance, theme: { file: "theme.json", both: side(both), light: side(light), dark: side(dark) } }).map(({ rule, line, detail }) => `${rule} ${line}: ${detail}`);
const near = (one, other, expected) => assert.ok(Math.abs(contrast(one, other) - expected) < 0.06, `${one} on ${other}: ${contrast(one, other)}`);

test("contrast is measured in every way a theme writes its colours", () => {
  near("#000", "#ffffff", 21);
  near("#767676", "#fff", 4.54);
  near("rgb(118, 118, 118)", "hsl(0 0% 100%)", 4.54);
  near("hsl(217, 91%, 60%)", "#fff", 3.68);
  near("oklch(0.623 0.214 259.8)", "oklch(100% 0 0)", 3.76);
  near("rgba(255 0 0 / 1)", "#ffffffff", 4);
  near("Black", " white ", 21);
});

test("what nobody here can read is not judged", () => {
  for (const odd of ["#12", "#12345", "", "tomato", "var(--ring)", "color-mix(in srgb, red, blue)", "rgb(1 2)", "rgb(a b c)", "oklch(from red l c h)", "hsl(calc(1) 2% 3%)", null, 7, {}]) assert.equal(colorOf(odd), null, String(odd));
  assert.equal(contrast("#00000080", "#000"), null, "what shines through depends on what lies below");
  assert.deepEqual(found({ light: { foreground: "var(--a)", background: "#fff" }, dark: { foreground: "#fff", background: "color-mix(in srgb, red, blue)" } }), []);
});

test("a value that is no text is no colour, whatever it is made of", () => {
  const odd = side({ a: { toString: null }, b: ["#fff"], c: null, d: 7, e: Object.create(null) });
  assert.equal(painted({ both: odd, light: {}, dark: {} }), null);
  assert.equal(painted({ both: odd, light: { primary: { value: " #0055AA ", line: 9 } }, dark: {} }), 9);
  assert.deepEqual(themeFindings({ theme: { file: "theme.json", both: {}, light: odd, dark: {} } }), []);
});

test("greys are no theme yet, and whatever else has a hue is one", () => {
  const first = (value) => painted({ both: side({ a: value }), light: {}, dark: {} });
  for (const grey of ["#fff", "black", "#71717a", "hsl(240 5% 65%)", "oklch(0.7 0 0)", "rgb(120 118 113)", "transparent", "#00000080"]) assert.equal(first(grey), null, grey);
  for (const hue of ["#0055aa", "red", "#64748b", "hsl(217, 91%, 60%)", "#f5efe0", "color-mix(in srgb, red, blue)"]) assert.equal(first(hue), 1, hue);
});

test("a colour that only one appearance has is told, a size or a font is not", () => {
  assert.deepEqual(found({ both: { radius: "8px", brand: "#f60" }, light: { up: "#16a34a", gap: "4px", "font-sans": "Inter" }, dark: { down: "rgb(200 0 0)" } }), ["one_sided_color 1: up is only set for light", "one_sided_color 1: down is only set for dark"]);
  assert.deepEqual(found({ light: { up: "#16a34a" }, appearance: "light" }), [], "an app that has one appearance only");
  assert.deepEqual(found({ light: { primary: "white", "font-mono": "Menlo" } }), ["one_sided_color 1: primary is only set for light"], "by its name, too");
});

test("text that cannot be told from what it lies on is named with the appearance it is in", () => {
  const light = { background: "#ffffff", foreground: "#111111", card: "#ffffff", "muted-foreground": "#b0b0b0", primary: "#ffff00", "primary-foreground": "#ffffff" };
  const dark = { background: "#111111", foreground: "#eeeeee", card: "#111111", "muted-foreground": "#b0b0b0", primary: "#ffffff", "primary-foreground": "#111111" };
  assert.deepEqual(found({ light, dark }), ["unreadable_pair 6: primary-foreground on primary in light: 1.1 to 1", "unreadable_pair 4: muted-foreground on background in light: 2.2 to 1", "unreadable_pair 4: muted-foreground on card in light: 2.2 to 1"]);
  assert.deepEqual(found({ light, dark, appearance: "dark" }), []);
  assert.deepEqual(found({ both: { background: "#fff", foreground: "#8a8a8a" } }), [], "3.5 to 1 is enough for large text, and nobody here knows how large it is");
  assert.equal(found({ both: { background: "#fff", foreground: "#9a9a9a" } }).length, 2, "2.8 to 1 is not");
  const lent = found({ light: { background: "#fff", foreground: "#111" }, dark: { background: "#000" } });
  assert.deepEqual(lent, ["one_sided_color 2: foreground is only set for light", "unreadable_pair 2: foreground on background in dark: 1.1 to 1"], "what one side lacks it has from the other");
  assert.deepEqual(found({ light: { "brand-foreground": "#fff" }, dark: { "brand-foreground": "#fff" } }), [], "what it lies on comes from the platform, and nobody here knows it");
});

test("a pair that has become easier to read, but not enough, is the same one as before", () => {
  const keyed = (foreground) => themeFindings({ theme: { file: "theme.json", both: side({ background: "#fff", foreground }), light: {}, dark: {} } }).map(({ key }) => key);
  assert.deepEqual(keyed("#bbb"), keyed("#aaa"));
  assert.equal(new Set(keyed("#aaa")).size, 2, "and each appearance has its own");
});

test("an app without a theme of its own has nothing to be told", () => {
  assert.deepEqual([themeFindings(), themeFindings({}), found({})], [[], [], []]);
});
