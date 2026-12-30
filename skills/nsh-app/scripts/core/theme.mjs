/** Whether the colours of a theme are there in light and in dark, and can be told apart. */

/** Below this, text of any size is hard to read for many people. */
const LEAST = 3;
/** The names that people write; a theme also has words in it that are no colours. */
const NAMED = { white: "#fff", black: "#000", gray: "#808080", grey: "#808080", silver: "#c0c0c0", red: "#f00", green: "#008000", blue: "#00f", yellow: "#ff0", orange: "#ffa500", purple: "#800080", pink: "#ffc0cb", brown: "#a52a2a", navy: "#000080", teal: "#008080", transparent: "#0000" };
const COLOR = /^(?:#[0-9a-f]{3,8}$|(?:rgb|hsl)a?\(|hwb\(|(?:ok)?(?:lab|lch)\(|color(?:-mix)?\()/i;
const PARTNER = "-foreground";

const inRange = (value, least = 0, most = 1) => Math.min(most, Math.max(least, value));
const toLinear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

function fromHex(text) {
  const digits = text.slice(1);
  if (![3, 4, 6, 8].includes(digits.length)) return null;
  const long = digits.length < 6 ? [...digits].map((digit) => digit + digit).join("") : digits;
  const [red, green, blue, alpha = 255] = long.match(/../g).map((pair) => Number.parseInt(pair, 16));
  return { rgb: [red, green, blue].map((value) => toLinear(value / 255)), alpha: alpha / 255 };
}

const fromHsl = (hue, saturation, lightness) => {
  const part = (offset) => {
    const at = (offset + hue / 30) % 12;
    return lightness - saturation * Math.min(lightness, 1 - lightness) * Math.max(-1, Math.min(at - 3, 9 - at, 1));
  };
  return [part(0), part(8), part(4)].map(toLinear);
};

const fromOklch = (lightness, chroma, hue) => {
  const [a, b] = [chroma * Math.cos((hue * Math.PI) / 180), chroma * Math.sin((hue * Math.PI) / 180)];
  const [l, m, s] = [lightness + 0.3963377774 * a + 0.2158037573 * b, lightness - 0.1055613458 * a - 0.0638541728 * b, lightness - 0.0894841775 * a - 1.291485548 * b].map((value) => value ** 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((value) => inRange(value));
};

/** A colour as light adds up, or null for one that is written in a way nobody here can read. */
export function colorOf(value) {
  if (typeof value !== "string") return null;
  const word = value.trim().toLowerCase();
  const text = Object.hasOwn(NAMED, word) ? NAMED[word] : word;
  if (/^#[0-9a-f]+$/.test(text)) return fromHex(text);
  const [, name, inside] = /^(rgba?|hsla?|oklch)\(([^()]*)\)$/.exec(text) ?? [];
  if (!name) return null;
  const parts = inside.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4 || !parts.every((part) => /^-?[\d.]+(?:%|deg)?$/.test(part))) return null;
  const number = (part, whole) => (part.endsWith("%") ? (Number.parseFloat(part) / 100) * whole : Number.parseFloat(part));
  const alpha = parts[3] === undefined ? 1 : inRange(number(parts[3], 1));
  const hue = (part) => ((Number.parseFloat(part) % 360) + 360) % 360;
  const [first, second, third] = parts;
  const rgb = name.startsWith("rgb")
    ? [first, second, third].map((part) => toLinear(inRange(number(part, 255) / 255)))
    : name === "oklch"
      ? fromOklch(inRange(number(first, 1)), number(second, 0.4), hue(third))
      : fromHsl(hue(first), inRange(Number.parseFloat(second) / 100), inRange(Number.parseFloat(third) / 100));
  return rgb.every(Number.isFinite) && Number.isFinite(alpha) ? { rgb, alpha } : null;
}

const luminance = ([red, green, blue]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;

/** How far two colours are apart, 1 to 21; null where one of them lets something else shine through. */
export function contrast(one, other) {
  const colors = [colorOf(one), colorOf(other)];
  if (colors.some((color) => color === null || color.alpha < 1)) return null;
  const [dark, light] = colors.map(({ rgb }) => luminance(rgb)).sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

/** Text and what it lies on, by the names that every theme has for them. */
function pairsIn(names) {
  const own = names.filter((name) => name.endsWith(PARTNER) && names.includes(name.slice(0, -PARTNER.length))).map((name) => [name, name.slice(0, -PARTNER.length)]);
  const quiet = ["background", "card"].map((ground) => [`muted${PARTNER}`, ground]);
  return [["foreground", "background"], ...own, ...quiet].filter((pair) => pair.every((name) => names.includes(name)));
}

const isColor = (value) => typeof value === "string" && (COLOR.test(value.trim()) || Object.hasOwn(NAMED, value.trim().toLowerCase()));

/** Red, green and blue as far apart as in a grey with a breath of warmth or cold, of 1. */
const SPREAD_OF_GREY = 0.045;
const toScreen = (value) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);
function isGrey(value) {
  const rgb = colorOf(value)?.rgb.map(toScreen);
  return rgb !== undefined && Math.max(...rgb) - Math.min(...rgb) <= SPREAD_OF_GREY;
}

/** The first colour a theme sets, as the line it stands on; null where it sets none. Greys, black and white are what an app has without a theme, too. */
export function painted(theme) {
  if (!theme) return null;
  const lines = [theme.both, theme.light, theme.dark].flatMap((side) => Object.values(side)).filter(({ value }) => isColor(value) && !isGrey(value)).map(({ line }) => line);
  return lines.length > 0 ? Math.min(...lines) : null;
}

export function themeFindings({ appearance = null, theme = null } = {}) {
  if (!theme) return [];
  const sides = appearance ? [appearance] : ["light", "dark"];
  const { both, file } = theme;
  const found = [];
  const add = (rule, line, detail, key = detail) => found.push({ rule, file, line, detail, key });
  if (sides.length === 2) {
    for (const [side, other] of [["light", "dark"], ["dark", "light"]]) {
      for (const [name, { value, line }] of Object.entries(theme[side])) {
        if (isColor(value) && !Object.hasOwn(theme[other], name)) add("one_sided_color", line, `${name} is only set for ${side}`);
      }
    }
  }
  for (const side of sides) {
    // What only one side sets is what both of them use.
    const other = side === "light" ? theme.dark : theme.light;
    const all = { ...both, ...other, ...theme[side] };
    for (const [text, ground] of pairsIn(Object.keys(all))) {
      const apart = contrast(all[text].value, all[ground].value);
      if (apart !== null && apart < LEAST) add("unreadable_pair", all[text].line, `${text} on ${ground} in ${side}: ${apart.toFixed(1)} to 1`, `${text} on ${ground} in ${side}`);
    }
  }
  return found;
}
