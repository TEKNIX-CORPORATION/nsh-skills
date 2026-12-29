/** Names that reach the network, the machine, or code built at run time. */
const GLOBALS = [
  "fetch", "WebSocket", "XMLHttpRequest", "EventSource", "eval", "Function", "globalThis", "window", "self", "global", "require",
  "process", "navigator", "document", "localStorage", "sessionStorage", "indexedDB", "Worker", "SharedWorker", "WebAssembly",
  "importScripts", "host", "__nsh_import",
];
const FUNCTIONS = [
  "arrow_function", "function_declaration", "function_expression", "generator_function", "generator_function_declaration", "method_definition",
];
/** Everything that can stand at the top of a file; `odd` text left between them makes the file unread. */
const STATEMENTS = [
  "expression_statement", "lexical_declaration", "variable_declaration", "function_declaration", "generator_function_declaration",
  "class_declaration", "abstract_class_declaration", "enum_declaration", "interface_declaration", "type_alias_declaration",
  "import_statement", "export_statement", "ambient_declaration", "function_signature", "if_statement", "for_statement",
  "for_in_statement", "while_statement", "do_statement", "try_statement", "with_statement", "switch_statement", "statement_block",
  "labeled_statement", "throw_statement", "empty_statement", "debugger_statement", "comment", "hash_bang_line",
];
const NAMES = ["identifier", "shorthand_property_identifier"];

/** The same condition said so that a match does not carry the full text of what surrounds it. */
export const quietly = (rule) => ({ not: { not: rule } });
export const any = (kinds) => ({ any: kinds.map((kind) => ({ kind })) });
const outsideFunctions = { not: { inside: { ...any(FUNCTIONS), stopBy: "end" } } };
const atTop = { any: [{ kind: "program" }, { kind: "export_statement", inside: { kind: "program" } }] };
const named = (name) => ({ any: [...NAMES, "shorthand_property_identifier_pattern"].map((kind) => ({ kind, regex: `^${name}$` })) });

/** `name` belongs to a function's own parameter or to a constant of the block around it. */
function shadowed(name) {
  const pattern = { any: [{ kind: "identifier", regex: `^${name}$` }, { kind: "object_pattern", has: { kind: "shorthand_property_identifier_pattern", regex: `^${name}$` } }] };
  const parameter = { any: ["required_parameter", "optional_parameter"].map((kind) => ({ kind, has: { field: "pattern", ...pattern } })) };
  const taken = {
    any: [
      { ...any([...FUNCTIONS, "function_type", "method_signature", "call_signature"]), has: { kind: "formal_parameters", has: parameter } },
      { kind: "arrow_function", has: { field: "parameter", kind: "identifier", regex: `^${name}$` } },
    ],
  };
  const constant = { kind: "statement_block", has: { kind: "lexical_declaration", has: { kind: "variable_declarator", has: { field: "name", ...pattern } } } };
  return { all: [named(name), { inside: { any: [taken, constant], stopBy: "end" } }] };
}

const backdoor = {
  any: [
    { kind: "property_identifier", regex: "^(constructor|__proto__|prototype)$", not: { inside: any(["method_definition", "method_signature"]) } },
    { kind: "string_fragment", regex: "^(constructor|__proto__|prototype)$" },
  ],
};
const SPOKEN = "(toString|valueOf|toJSON|then)";
/** Code that runs without being called: accessors, conversions and iteration, set up while the file loads. */
const trap = {
  all: [
    {
      any: [
        { kind: "method_definition", regex: `^((public|private|protected|static|override|readonly|async)\\s+)*((get|set)\\s+[^(\\s]|\\*?\\s*["'\\[]*${SPOKEN}\\b|\\*?\\s*\\[)` },
        { kind: "pair", regex: `^(["'\\[]*${SPOKEN}\\b|\\[\\s*Symbol\\b)` },
        { all: [{ kind: "identifier", regex: "^Symbol$" }, { not: { inside: { kind: "call_expression", field: "function" } } }] },
      ],
    },
    outsideFunctions,
  ],
};
const imports = quietly({ has: { field: "function", kind: "import" } });

/** Calls that give back the component they were given first. Any other may give back whatever it likes. */
const WRAPPER = "([\\w$]+\\.)?(memo|forwardRef|observer|connect|with[A-Z][\\w$]*)";
const calls = (names) => ({ field: "function", ...any(["identifier", "member_expression"]), regex: `^(${names})$` });
/**
 * What a default export hands out, itself or wrapped: `SeatPlan`, `memo(SeatPlan)`,
 * `connect(state)(SeatPlan) as View`. It asks for whatever stands around it.
 */
const UTILS = {
  handed: {
    any: [
      { inside: { kind: "export_statement", field: "value" } },
      { inside: { ...any(["parenthesized_expression", "as_expression", "satisfies_expression"]), matches: "handed" } },
      { nthChild: { position: 1, ofRule: { not: { kind: "comment" } } }, inside: { kind: "arguments", inside: { all: [{ kind: "call_expression", any: [{ has: calls(`Object\\.assign|${WRAPPER}`) }, { has: { field: "function", kind: "call_expression", has: calls(WRAPPER) } }] }, { matches: "handed" }] } } },
    ],
  },
};

const RULES = {
  file: { kind: "program" },
  odd: any(["ERROR", "import_alias", "import_require_clause", "internal_module", "module"]),
  escaped: { any: [...NAMES, "property_identifier", "type_identifier"].map((kind) => ({ kind, regex: "\\\\" })) },
  part: { all: [any(STATEMENTS), quietly({ inside: { kind: "program" } })] },
  dynamic: { all: [{ kind: "call_expression" }, imports] },
  declared: {
    all: [
      any(["identifier", "type_identifier", "shorthand_property_identifier_pattern"]),
      quietly(outsideFunctionsButName()),
    ],
  },
  global: { any: [{ all: [{ any: NAMES.map((kind) => ({ kind, regex: `^(${GLOBALS.join("|")})$` })) }, { not: { any: GLOBALS.map(shadowed) } }] }, backdoor] },
  handed: { all: [{ kind: "identifier" }, quietly({ matches: "handed" })] },
  loadCall: { all: [any(["call_expression", "new_expression", "jsx_element", "jsx_self_closing_element", "decorator"]), outsideFunctions, { not: imports }] },
  loadAct: { any: [{ all: [any(["assignment_expression", "augmented_assignment_expression", "update_expression", "await_expression"]), outsideFunctions] }, trap] },
  url: { any: [{ kind: "string_fragment" }, { kind: "template_string" }], regex: "(?i)(^|[^a-z])(https?|wss?|ftp|file):|://|^//" },
};

function outsideFunctionsButName() {
  const heads = ["function_declaration", "generator_function_declaration", "class_declaration", "abstract_class_declaration", "enum_declaration"];
  return {
    any: [
      { inside: { any: heads.map((kind) => ({ kind, inside: atTop })), field: "name" } },
      { all: [outsideFunctions, { inside: { kind: "variable_declarator", field: "name", stopBy: "end", inside: { any: [{ kind: "lexical_declaration", inside: atTop }, { kind: "variable_declaration", inside: atTop }] } } }] },
    ],
  };
}

/** The rules as YAML documents; JSON is YAML. TypeScript has no JSX, so it is asked about fewer kinds. */
export function ruleText(rules = RULES) {
  const documents = [];
  for (const language of ["ts", "tsx"]) {
    for (const [name, rule] of Object.entries(rules)) {
      if (language === "ts" && name.startsWith("jsx")) continue;
      const text = JSON.stringify({ id: `${name}-${language}`, language, ...(name === "handed" && { utils: UTILS }), rule });
      documents.push(language === "ts" ? text.replace(',{"kind":"jsx_element"},{"kind":"jsx_self_closing_element"}', "") : text);
    }
  }
  return documents.join("\n---\n");
}
