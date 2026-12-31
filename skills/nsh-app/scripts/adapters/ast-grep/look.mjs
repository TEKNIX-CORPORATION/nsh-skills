import { isImport } from "./parse.mjs";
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

const draws = { any: [any(OPENING), { has: { ...any(OPENING), stopBy: "end" } }] };
const inField = (kind, field) => ({ inside: { kind, field } });
const HELD = ["jsx_element", "jsx_self_closing_element", "parenthesized_expression", "ternary_expression", "binary_expression", "call_expression", "arrow_function", "array", "return_statement", "statement_block", "else_clause"];
/** Code that runs in one case and not in another. */
const CASE = {
  any: [
    ...[["ternary_expression", "consequence"], ["ternary_expression", "alternative"], ["binary_expression", "right"], ["if_statement", "consequence"], ["if_statement", "alternative"]].map(([kind, field]) => ({ all: [any(HELD), inField(kind, field)] })),
    any(["switch_case", "switch_default"]),
  ],
};
const LEAVING = any(["return_statement", "throw_statement"]);
/** After one of these the function is over. */
const LAST = { position: 1, reverse: true, ofRule: { not: { kind: "comment" } } };
const BLOCK_LEAVES = { kind: "statement_block", has: { ...LEAVING, nthChild: LAST } };
const leaves = { any: [LEAVING, BLOCK_LEAVES, { kind: "else_clause", has: { any: [LEAVING, BLOCK_LEAVES] } }] };

const LOOK = {
  "jsx-frame": any([...OPENING, "jsx_closing_element"]),
  "jsx-variant": { kind: "jsx_attribute", regex: "^variant\\b" },
  "jsx-case": { all: [any([...HELD, "switch_case", "switch_default"]), quietly(CASE), quietly(draws)] },
  "jsx-leaving": { all: [any(HELD), quietly({ any: ["consequence", "alternative"].map((field) => inField("if_statement", field)) }), quietly(draws), quietly(leaves)] },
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

const FRAME = /^<(\/?)\s*([\w$.]*)/;
const COMMENT = /\/\*(?:[^*]|\*(?!\/))*\*\//g;
/** What an attribute says where that is written out, and null where it is worked out. */
const written = (attribute) => /^[\w-]+\s*=\s*(\{\s*)?(["'`])([^"'`$]*)\2\s*(\})?\s*$/.exec(attribute.replace(COMMENT, " "))?.[3] ?? null;

/**
 * What a file draws, from the top to the bottom, each with the place in this
 * list of what it is drawn in. `beside` is true for what an attribute of that
 * one holds, such as the other half of a condition. `variant` is there only
 * where one is given.
 */
function framesOf(tags, variants) {
  const frames = [];
  const open = [];
  for (const { text, start, end, line } of tags) {
    // One without a closing tag holds what lies between its own signs.
    while (open.length > 0 && frames[open.at(-1)].alone && frames[open.at(-1)].end <= start) open.pop();
    const [, closing, name] = FRAME.exec(text) ?? [null, "", ""];
    if (closing) {
      open.pop();
      continue;
    }
    const parent = open.at(-1) ?? null;
    frames.push({ name, line, start, end, alone: text.endsWith("/>"), parent, beside: parent !== null && start < frames[parent].end });
    open.push(frames.length - 1);
  }
  for (const { text, start, end } of variants) {
    const holder = frames.filter((frame) => frame.start < start && frame.end >= end).pop();
    if (holder) holder.variant = written(text);
  }
  return frames.map(({ end: _end, alone: _alone, ...frame }) => frame);
}

/** Where the cases of a file begin and end. Where the function `leaves` at the end of one, whatever follows is another case. */
const casesOf = (matches, leaving) => matches.map(({ start, end }) => ({ start, end, leaves: leaving.some((match) => match.start === start && match.end === end) }));

export function lookOf(matches) {
  const of = (id) => matches.filter((match) => match.id === id).sort((a, b) => a.start - b.start);
  const joined = [
    ...of("template").filter((match) => FINISHED_LATER.test(fixedText(match.text))),
    ...of("jsx-sum").filter((match) => SUMMED.test(match.text)),
  ];
  const lastImport = of("part").filter(isImport).pop();
  return {
    tags: of("jsx-tag").map(({ text, line }) => ({ name: text, line })),
    frames: framesOf(of("jsx-frame"), of("jsx-variant")),
    cases: casesOf(of("jsx-case"), of("jsx-leaving")),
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
