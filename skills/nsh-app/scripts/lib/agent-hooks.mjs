/** What the hooks of several agents have in common: how they tell of a turn, and how one is written into an agent's settings. */
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { withItem, without } from "./json-edit.mjs";

export const textIn = (value) => (typeof value === "string" && value !== "" ? value : null);

/** The conversation a command belongs to: by its number, or only by a sign that the agent runs it. */
export const conversation = (number, sign) => (textIn(number) || textIn(sign) ? { session: textIn(number) } : null);

/**
 * Whether something under way wakes the agent when it is done, so that it has
 * not ended its work yet. An app somebody is trying out in the background, or
 * a log that is followed, does not.
 */
export const willWake = (tasks) => Array.isArray(tasks) && tasks.some((task) => ["subagent", "workflow"].includes(task?.type) || /\bnsh-app\.mjs\b/.test(task?.command ?? ""));

/** Where agents keep the skills that a person has installed for all projects, below their own folder. */
const AGENTS = [".agents", ".claude", ".codex", ".cursor", ".gemini", ".gemini/antigravity", ".grok"];

/** Whether hooks run the copy that this file belongs to: one in a project they do not. */
export function isForAll(entry, home = homedir()) {
  try {
    const at = realpathSync(entry);
    return AGENTS.some((agent) => {
      const one = path.join(home, agent, "skills", "nsh-app", "scripts", "hook.mjs");
      return existsSync(one) && realpathSync(one) === at;
    });
  } catch {
    return false;
  }
}

const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);

/** The file in the app that its hooks run, where they are run from a known place in it. */
export const SHIM = ".agents/hooks/nsh-app.mjs";

/** Goes up when an app that has an older one should get the new one. The file in the app has the same number. */
const HOOK_VERSION = 2;
/** What such a command begins with, in every version: the first did not say its number. */
const LOOKS = /^node -e "\/\* put here by nsh-app(?: (\d+))? \*\//;
const versionOf = (command) => Number(LOOKS.exec(command)?.[1] ?? 1);

/**
 * For agents that do not say from where in the app they run a hook. No file in
 * the project is run then, for the folder they were opened in may hold somebody
 * else's code. The command goes from there upwards to the first app this skill
 * was used on, as its state on this machine says, and runs the copy of the
 * skill that was, where that is one the person has installed for all projects.
 * It looks for the state and for those copies as assets/hook/nsh-app.mjs does.
 */
export const fromAnywhere = (id) =>
  `node -e "/* put here by nsh-app ${HOOK_VERSION} */${[
    `const p=require('path'),f=require('fs'),h=require('os').homedir(),e=process.env,x=e.XDG_STATE_HOME,v=e.NSH_SKILLS_STATE,w=process.platform==='win32'`,
    `const s=v&&p.isAbsolute(v)&&(!w||p.parse(v).root.length>1)?v:p.join(w?e.LOCALAPPDATA??p.join(h,'AppData','Local'):x&&p.isAbsolute(x)?x:p.join(h,'.local','state'),'nsh-skills')`,
    `const keyOf=(at)=>require('crypto').createHash('sha256').update(at).digest('hex').slice(0,16)`,
    `const real=(at)=>{try{return f.realpathSync(at)}catch{}}`,
    `const installed=(e)=>{const at=real(e);return at&&[${AGENTS.map((agent) => `'${agent}'`)}].some((agent)=>real(p.join(h,agent,'skills','nsh-app','scripts','hook.mjs'))===at)?at:null}`,
    `(async()=>{for(let d=f.realpathSync(process.cwd()),up;;d=up){`
      + `let a={};try{a=Object(JSON.parse(f.readFileSync(p.join(s,'state','place-'+keyOf(d)+'.json'),'utf8')))}catch{}`
      + `if(a.root===d&&f.existsSync(p.join(d,'nsh.json'))){const at=installed(a.entry);if(at){process.argv=[process.execPath,at,process.argv.at(-1),d];await import(require('url').pathToFileURL(at).href)}return}`
      + `if((up=p.dirname(d))===d)return}})().catch(()=>{})`,
  ].join(";")}" ${id}`;

function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * One entry in the list at `keys` of a settings file, as a port's `Wiring` has
 * it. With `grouped`, each item of that list holds a list `hooks` of its own.
 * `base` is what a file of this kind holds before there is anything in it.
 */
export function hookSettings({ file, id, keys, entry, grouped = false, base = {}, trust }) {
  const [{ command: written }] = grouped ? entry.hooks : [entry];
  /** Only what was written here, to the letter. One that a person has changed, or that merely speaks of the file, is theirs. */
  const isOwn = (hook) => hook?.command === written || (LOOKS.test(textIn(hook?.command) ?? "") && new RegExp(`^[^"]*"[^"]*" ${id}$`).test(hook.command));
  const list = (settings) => {
    const found = keys.reduce((value, key) => Object(value)[key], settings);
    return Array.isArray(found) ? found : [];
  };
  /** Where one of ours stands: all of its group where it is alone in there. */
  const find = (settings) => {
    for (const [at, item] of list(settings).entries()) {
      if (!grouped && isOwn(item)) return [...keys, at];
      const inner = grouped && Array.isArray(item?.hooks) ? item.hooks.findIndex(isOwn) : -1;
      if (inner >= 0) return item.hooks.length === 1 ? [...keys, at] : [...keys, at, "hooks", inner];
    }
    return null;
  };
  /** Our own hooks in a text, each as it stands there. */
  const ours = (text) => list(parsed(text)).flatMap((item) => (grouped ? (Array.isArray(item?.hooks) ? item.hooks : []) : [item])).filter(isOwn);
  const take = (text) => {
    if (parsed(text) === null) return null;
    let left = text;
    for (let at; left !== "" && (at = find(JSON.parse(left))); ) left = without(left, at);
    return left !== "" && left !== text && same(JSON.parse(left), base) ? "" : left;
  };
  return {
    file,
    trust,
    ours,
    take,
    add(text) {
      const settings = text === null ? null : parsed(text);
      if (text !== null && (typeof settings !== "object" || settings === null || Array.isArray(settings))) return null;
      const there = list(settings).filter((item) => isOwn(item) || (grouped && Array.isArray(item?.hooks) && item.hooks.some(isOwn)));
      if (there.length === 1 && same(there[0], entry)) return text;
      // Somebody else in the team may have a newer copy of the skill.
      if (ours(text).some(({ command }) => LOOKS.test(command) && versionOf(command) > versionOf(written))) return text;
      return withItem((text === null ? "" : take(text)) || `${JSON.stringify(base, null, 2)}\n`, keys, entry);
    },
  };
}
