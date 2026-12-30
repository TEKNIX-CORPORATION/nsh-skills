/**
 * Whether an app writes anew what the catalog has, and which of its shared
 * components can go on to other apps. It only reads, like the rest of the audit.
 */
import { choose, forLook, inPlaceOf } from "./catalog.mjs";
import { givenByKit, isPlace, takenIn } from "./components.mjs";
import { lead } from "./modules.mjs";
import { isOneOf, kindsOf, plain, standsOn } from "./names.mjs";

/** A component that needs more files than this is most of an app. */
const MOST_FILES = 24;
const ASSET = /\.(?:png|jpe?g|webp|gif|svg|ttf|otf|woff2?|json|mp4|mov|mp3)$/i;
const COMPONENT = /^[A-Z][A-Za-z0-9]*$/;
const base = (file) => file.slice(file.lastIndexOf("/") + 1);

/** What a file declares that draws something: each with its name, its line, and the tags in it. */
function componentsIn({ parts, look }) {
  return parts.flatMap((part) => {
    const tags = look.tags.filter(({ name, line }) => line >= part.line && line <= part.lastLine && part.words.includes(name.split(".")[0])).map(({ name }) => name);
    return tags.length === 0 ? [] : part.names.filter((name) => COMPONENT.test(name)).map((name) => ({ name, line: part.line, tags }));
  });
}

/** Whether a component is put together from one of these: a library's or a shared one, drawn by itself or by another part of its file. */
function builtOn(app, rules, { uses, declared }, component, wanted) {
  const seen = new Set();
  for (const waiting = [component]; waiting.length > 0; ) {
    const at = waiting.pop();
    if (seen.has(at)) continue;
    seen.add(at);
    for (const tag of at.tags) {
      const own = declared.find(({ name }) => name === tag.split(".")[0]);
      if (own) waiting.push(own);
      const source = uses.find(({ local }) => tag === local || tag.startsWith(`${local}.`))?.source;
      if (!source?.name) continue;
      const platform = source.module === rules.platform || source.module?.startsWith(`${rules.platform}/`);
      const theirs = source.module !== undefined ? !platform : app.kindOf(source.file).kind === "ui";
      if (theirs && isOneOf(source.name, wanted)) return true;
    }
  }
  return false;
}

/** Everything a shared component needs, its own file first, or what keeps it from going elsewhere. */
function reach(app, { rules, kit, packages, outside, staying }, file) {
  const home = app.kindOf(file).name;
  const files = [];
  const modules = new Map();
  const blocks = new Map();
  const next = [file];
  for (const at of next) {
    const facts = app.files.get(at);
    if (outside.includes(at)) return { trouble: `${at} lies outside the app` };
    if (!facts || !facts.complete || facts.odd) return { trouble: `${at} cannot be read` };
    if (!isPlace(at)) return { trouble: `${at} has a name that not every system allows` };
    if (isOfKit(facts, at, kit)) return { trouble: `${at} is a file of the kit` };
    if (staying.has(at)) return { trouble: `${at} holds ${staying.get(at)}, which is to stay in this app` };
    const picture = facts.look.texts.find(({ text }) => ASSET.test(text.trim()));
    const links = [];
    for (const link of facts.links) {
      const to = lead(app, at, link.from);
      if (to.module !== undefined) {
        if (to.module === rules.platform || to.module.startsWith(`${rules.platform}/`)) continue;
        const held = packages.find(({ name }) => to.module === name || to.module.startsWith(`${name}/`));
        if (!held || held.origin === "unknown" || held.origin.startsWith("path:")) return { trouble: `${at} needs ${to.module}` };
        modules.set(held.name, { name: held.name, origin: held.origin, version: held.version, commit: held.commit });
        continue;
      }
      if (!to.file) return { trouble: `${at} needs ${to.leaf ?? to.unknown}` };
      const place = app.kindOf(to.file);
      if (place.kind !== "ui" || place.name !== home) return { trouble: `${at} needs ${to.file}` };
      if (/^index\.tsx?$/.test(to.file.slice(home.length + 1))) return { trouble: `${at} imports from ${to.file} instead of the file the component is in` };
      // A type named in the middle of the code has no place of its own where it could be written anew.
      if (link.at === undefined) return { trouble: `${at} names ${link.from} outside its imports` };
      const block = isOfKit(app.files.get(to.file), to.file, kit) ? base(to.file) : null;
      links.push({ from: link.from, at: link.at, to: to.file, kit: block });
      if (block === null) {
        if (!next.includes(to.file)) next.push(to.file);
        continue;
      }
      if (link.whole) return { trouble: `${at} loads all of the kit's ${block} instead of what it needs of it` };
      const wanted = [...link.names, ...link.types];
      const beyond = wanted.find((name) => !givenByKit(kit, block).includes(name));
      if (beyond) return { trouble: `${at} needs ${beyond}, which only this app's ${block} has` };
      blocks.set(block, [...new Set([...(blocks.get(block) ?? []), ...wanted])].sort());
    }
    if (picture) return { trouble: `${at} needs ${picture.text.trim().slice(0, 60)}` };
    files.push({ name: at, names: [...new Set(componentsIn(facts).map(({ name }) => name))], links });
    if (next.length > MOST_FILES) return { trouble: `it needs more than ${MOST_FILES} files` };
  }
  return { trouble: null, files, kit: blocks.size > 0 ? Object.fromEntries([...blocks].sort()) : null, modules: [...modules.values()] };
}

const isMarked = (facts, fits) => Boolean(facts?.look.notes.some(({ text, line }) => line === 1 && fits(text)));

/**
 * The files of the look an app is dressed in, and all that lead to one of them
 * by whatever way: they mean this app and stay in it. The kit's are never among
 * the others, for every app has a kit of its own, whatever it has made of it.
 */
function dressedBy(app, kit) {
  const mark = new RegExp(kit.lookMark);
  const own = [...app.files].filter(([, facts]) => isMarked(facts, (text) => mark.test(text))).map(([file]) => file);
  const reaching = new Set(own);
  if (own.length === 0) return { own: reaching, reaching };
  const leading = [...app.files].filter(([file, facts]) => !isOfKit(facts, file, kit)).map(([file, { links }]) => [file, links.map((link) => lead(app, file, link.from).file)]);
  for (let before = 0; before !== reaching.size; ) {
    before = reaching.size;
    for (const [file, to] of leading) if (to.some((one) => reaching.has(one))) reaching.add(file);
  }
  return { own: new Set(own), reaching };
}

function isOfKit(facts, file, kit) {
  return [...kit.files, kit.controls].includes(base(file)) && isMarked(facts, (text) => text.startsWith(kit.mark));
}

/** Whether a file gives a component to others: by its name, or as its default. */
function isGiven({ exports, parts }, name) {
  if (exports.some((item) => !item.type && !item.from && item.original === name)) return true;
  const usual = parts.find(({ names }) => names.includes("default"));
  return Boolean(usual) && (usual.names.includes(name) || usual.gives === name);
}

/**
 * `known` is what the catalog has for this app, whose app it is and what of it
 * is its own; `since` what was there when the work began, or null where nobody
 * looked. Only what is new since then can be found wrong.
 */
export function reuse({ app, uses, exceptions, rules, known, since }) {
  const findings = [];
  const instead = [];
  const written = [];
  const items = [];
  // `all` is null where nothing is to be found wrong yet.
  const isOld = (key) => since !== null && (since.all === null || since.all.includes(key));
  // Whoever takes one component out of a file takes the whole file.
  const staying = new Map();
  for (const [file, facts] of app.files) for (const { name, line } of componentsIn(facts)) if (exceptions.get(file).stays(line)) staying.set(file, name);
  const dressing = dressedBy(app, known.kit);
  for (const [file, facts] of app.files) {
    if (!file.endsWith(".tsx")) continue;
    const declared = componentsIn(facts);
    const { kind } = app.kindOf(file);
    const taken = facts.look.notes.flatMap(({ text }) => takenIn(text));
    const ofKit = isOfKit(facts, file, known.kit);
    const allowed = exceptions.get(file);
    for (const component of declared) {
      const { name, line } = component;
      const key = `${file}\0${name}`;
      written.push(key);
      if (taken.includes(name) || dressing.own.has(file) || (ofKit && known.kit.names.includes(name))) continue;

      const same = (item) => item.owner === known.owner && plain(item.name) === plain(name);
      const own = known.sources.own.filter((item) => !same(item));
      const kinds = kindsOf(name, known);
      const { plainly, look, reason } = allowed.madeAnew(line);
      const usual = inPlaceOf({ ...known.sources, own: own.filter((item) => item.look === null) }, name, known);
      // What somebody who asks for that look is offered, where it was written for the look.
      const offered = look === null ? null : choose(forLook(known.sources, look), [name], known).from.get(name)?.entry;
      const styled = offered?.look === look && !same(offered) ? offered : null;
      const built = (usual || styled) && builtOn(app, rules, { uses: uses.get(file), declared }, component, standsOn(kinds.flat(), known));
      // A look of its own is a reason to pass by the usual one, and not by what was written for that very look.
      const excused = plainly || (look !== null && !styled);
      const found = styled && !plainly ? { component: styled.name, where: `written before in the look ${look}, for ${styled.from}` } : usual;
      // The one everybody is given under this name is this very one, or was it before it was changed.
      const ours = known.mine.some((item) => same(item) && item.look === look);
      if (usual && !built && excused && !isOld(key)) instead.push({ component: name, instead_of: usual.component, from: usual.where, because: reason, look });
      const wrong = found && !built && !excused && !ours;
      if (wrong && !isOld(key)) findings.push({ rule: "catalog_has_it", file, line, detail: `${name}: there is ${found.component}, ${found.where}`, key: name });

      if (kind !== "ui" || !isGiven(facts, name)) continue;
      // Nobody has to say why one that is drawn with the look of its app stays there.
      const stays = allowed.stays(line) || dressing.reaching.has(file);
      const { trouble, ...rest } = dressing.reaching.has(file) ? { trouble: "it is drawn with this app's look" } : reach(app, { ...known, rules, staying }, file);
      // One that only dresses up the ready-made one of the same name adds nothing to it.
      const dressed = built && usual && kinds[0].includes(plain(usual.component)) && !plainly && look === null;
      const fresh = Boolean(since?.all) && !Object.hasOwn(since.shared, key);
      if (trouble && fresh && !dressed && !wrong && known.keeps && !stays) findings.push({ rule: "not_reusable", file, line, detail: `${name}: ${trouble}`, key: name });
      items.push({ key, name, look, reason, trouble, preferred: plainly, skip: Boolean(trouble || dressed || wrong || stays), ...rest });
    }
  }
  return { findings, instead, written, items };
}
