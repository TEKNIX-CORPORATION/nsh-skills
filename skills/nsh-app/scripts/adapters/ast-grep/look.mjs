import { any, quietly, ruleText } from "./rules.mjs";

/** What an interface is written with: the tags it uses, its strings, its comments. */
const OPENING = ["jsx_opening_element", "jsx_self_closing_element"];
const CONTROL_ROLES = "button|checkbox|switch|radio|link|tab|textbox|menuitem|slider";
const acts = {
  has: { kind: "jsx_attribute", regex: `^(onPress|onPressIn|onPressOut|onClick|onLongPress)\\b|^role=[{"'\`]+(${CONTROL_ROLES})["'\`]` },
};
const inClass = { inside: { kind: "jsx_attribute", regex: "^(class|className)\\b", stopBy: "end" } };

/** Calls that move something and do not look at the person's settings by themselves. */
const MOVES = "^([\\s\\S]*\\.)?(timing|spring|keyframes|animateLayout)$|^LayoutAnimation\\.configureNext$";
const callOf = (names) => ({ kind: "call_expression", has: { field: "function", regex: names } });
const PLAYS = `${MOVES}|^createMotion$|^([\\s\\S]*\\.)?(play|entering|enter|exit)$`;

const GIVES = "^[\"']?maxWidth\\b|^[\"']?(flexShrink|flex)[\"']?\\s*:\\s*([^0\\s]|0?\\.0*[1-9])";

const LOOK = {
  "jsx-tag": { all: [any(["identifier", "member_expression", "nested_identifier"]), quietly({ inside: { ...any(OPENING), field: "name" } })] },
  "jsx-pressed": { all: [any(OPENING), quietly(acts)] },
  text: { kind: "string_fragment" },
  template: { kind: "template_string", regex: "\\$\\{" },
  "jsx-sum": { all: [{ kind: "binary_expression", regex: "[\"'`]" }, quietly(inClass)] },
  pair: { kind: "pair", regex: "^[\"']?(fontSize|fontWeight|fontFamily|lineHeight|letterSpacing|color|[a-z]+Color)[\"']?\\s*:" },
  note: { kind: "comment" },
  move: { all: [{ kind: "call_expression" }, quietly({ has: { field: "function", regex: MOVES } })] },
  timed: {
    any: [
      { all: [{ kind: "pair", regex: "^[\"']?duration[\"']?\\s*:\\s*[\\d._]+$" }, quietly({ inside: { ...callOf(PLAYS), stopBy: "end" } })] },
      { kind: "pair", regex: "^[\"']?(transition|animation)Duration[\"']?\\s*:\\s*[\"'`]?[\\d.]" },
    ],
  },
  load: { kind: "variable_declarator", has: { field: "value", kind: "call_expression", regex: "^(resource\\b|computed\\s*(<[^(]*>)?\\(\\s*async\\b)" } },
  "jsx-wide": {
    all: [
      { kind: "pair", regex: "^[\"']?(width|minWidth)[\"']?\\s*:\\s*\\d+$" },
      quietly({ inside: { kind: "jsx_attribute", regex: "^[a-zA-Z]*[sS]tyle\\b", stopBy: "end" } }),
      // A width gives way where something lets it; a least width never does.
      { any: [{ regex: "^[\"']?minWidth" }, { not: { inside: { kind: "object", has: { kind: "pair", regex: GIVES } } } }] },
    ],
  },
};

export const lookText = () => ruleText(LOOK);

/** The fixed text around each `${…}` of a template, "\0" where one stood. */
function fixedText(template) {
  let out = "";
  const body = template.slice(1, -1);
  for (let at = 0; at < body.length; at += 1) {
    if (body[at] !== "$" || body[at + 1] !== "{") {
      out += body[at];
      continue;
    }
    let depth = 1;
    for (at += 2; at < body.length && depth > 0; at += 1) {
      if (body[at] === "{") depth += 1;
      if (body[at] === "}") depth -= 1;
    }
    at -= 1;
    out += "\0";
  }
  return out;
}

const STEMS = "bg|text|border|ring|fill|stroke|from|via|to|font|leading|tracking|rounded|shadow|p[trblxy]?|m[trblxy]?|gap|w|h|size|opacity";
/** A class name finished only while the app runs, such as `bg-${tone}-500`. */
const FINISHED_LATER = new RegExp(`(^|[\\s:])-?(${STEMS})-[\\w-]*\\0`);
const SUMMED = /(["'`])[^"'`]*[^\s"'`]\1\s*\+|\+\s*(["'`])[^\s"'`]/;

export function lookOf(matches) {
  const of = (id) => matches.filter((match) => match.id === id).sort((a, b) => a.start - b.start);
  const joined = [
    ...of("template").filter((match) => FINISHED_LATER.test(fixedText(match.text))),
    ...of("jsx-sum").filter((match) => SUMMED.test(match.text)),
  ];
  const lastImport = of("part").filter((match) => /^import\b/.test(match.text)).pop();
  return {
    tags: of("jsx-tag").map(({ text, line }) => ({ name: text, line })),
    pressed: of("jsx-pressed").map(({ text, line }) => ({ name: /^<\s*([\w$.]+)/.exec(text)?.[1] ?? "", line })),
    texts: of("text").map(({ text, line, at }) => ({ text, line, at })),
    joined: [...new Set(joined.map((match) => match.line))].map((line) => ({ line })),
    pairs: of("pair").map(({ text, line }) => {
      const at = text.indexOf(":");
      return { key: text.slice(0, at).replace(/["'\s]/g, ""), value: text.slice(at + 1).trim().slice(0, 80), line };
    }),
    moves: of("move").map(({ text, line }) => {
      const [, call, first] = /^([^(]*)\(\s*([\w$.]*)/.exec(text) ?? [];
      return { call: (call ?? "").replace(/\s+/g, "").slice(0, 80), first: first ?? "", line };
    }),
    timed: of("timed").map(({ text, line }) => ({ text: text.replace(/["'\s]/g, "").replace(":", ": "), line })),
    loads: of("load").flatMap(({ text, line }) => (/^[\w$]+/.test(text) ? [{ name: /^[\w$]+/.exec(text)[0], call: /=\s*(resource|computed)\b/.exec(text)?.[1] ?? "", line }] : [])),
    wide: of("jsx-wide").map(({ text, line }) => ({ text: text.replace(/["']/g, ""), width: Number(/\d+$/.exec(text)[0]), line })),
    notes: of("note").map(({ text, line, at, lastLine }) => ({ text, line, at, lastLine })),
    codeFrom: (lastImport?.lastLine ?? 0) + 1,
  };
}
