/**
 * What has to be true before a version goes out, and how one that broke off in
 * the middle is taken up again. Nothing here runs, asks or writes by itself.
 *
 * Whoever has the skill cannot be told to undo anything: a version that is out
 * stays out, and what is wrong in it is put right by the next number.
 */
import { compareVersions, parseVersion } from "../../skills/nsh-app/scripts/core/version.mjs";

const NUMBER = /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/;
const SHELL = 1;
export const DATA = "data/release.json";
export const SIGNED = "signed.json";

export const isNumber = (text) => typeof text === "string" && NUMBER.test(text);
export const compare = (one, other) => compareVersions(parseVersion(one), parseVersion(other));
export const next = (version) => {
  const [major, minor, last] = parseVersion(version);
  return `${major}.${minor}.${last + 1}`;
};

/** It ends here, with what the owner has to do. */
export class Stop extends Error {}
const stop = (why) => {
  throw new Stop(why);
};

/** The names in backquotes that a page explains to an agent: what a version answers, and what the next one's guide has to know as well. */
export function answersIn(files) {
  const pages = [...files].filter(([name]) => /^(GUIDE\.md|references\/.*\.md)$/.test(name)).map(([, bytes]) => bytes.toString("utf8"));
  const rows = pages.flatMap((text) => [...text.matchAll(/^\| ((?:`[a-z][a-z_]*`(?:, | and | or )?)+)(?: as a whole)? \|/gm)].map(([, cell]) => cell));
  return new Set(rows.flatMap((cell) => [...cell.matchAll(/`([a-z_]+)`/g)].map(([, name]) => name)));
}

/** All files of a version with what it says of itself and who has signed that. */
export function sign(files, { digest, keys }) {
  const { version, installed, grant } = JSON.parse(files.get(DATA).toString("utf8"));
  const listed = Object.fromEntries([...files].map(([name, bytes]) => [name, digest(bytes)]));
  const manifest = JSON.stringify({ version, shell: SHELL, installed, files: listed });
  return new Map(files).set(SIGNED, Buffer.from(JSON.stringify({ manifest, signature: keys.sign(manifest), grant })));
}

/** What of the parts that only an installation can change is another than in the version before. */
export function changedParts(fixed, files, before) {
  const [now, then] = [fixed(files), fixed(before)];
  return [...new Set([...now.keys(), ...then.keys()])].filter((name) => now.get(name) !== then.get(name)).sort();
}

/** The version may go out as it is written: its number, the NSH it was tried with, and which installed copies it goes with. */
function ready({ version, files, before, newest, fixed, sameParts, forgotten }) {
  const says = JSON.parse(files.get(DATA).toString("utf8"));
  if (compare(says.installed, version) > 0) stop(`"installed" in ${DATA} is ${says.installed}, a version that does not exist yet`);
  if (!before) return says;
  const told = answersIn(files);
  const lost = [...answersIn(before)].filter((name) => !told.has(name) && !forgotten.includes(name));
  if (lost.length > 0) stop(`the guide of ${newest} explains answers that this one does not know: ${lost.join(", ")}. Work that began with ${newest} may still get them. Write them back in, or say --forget ${lost.join(",")} when nothing answers so any more`);
  const changed = changedParts(fixed, files, before);
  if (changed.length > 0 && says.installed !== version && !sameParts) {
    stop(`these parts are only changed by an installation: ${changed.join(", ")}. Say --new-installation when everybody has to install the skill anew for it, or --same-installation when the copies that are out there go with this version as they are`);
  }
  return says;
}

export async function release({ version, installation = null, forgotten = [] }, ports) {
  const { repo, hub, skill, checks, packages, say } = ports;
  if (!isNumber(version)) stop(`${version ?? "nothing"} is no number like 1.2.3`);
  if (repo.branch() !== "main") stop("a version is made from main");
  if (!repo.clean()) stop("there are changes that are not committed");
  repo.fetch();
  const commit = repo.head();
  if (commit !== repo.upstream()) stop("main is not what is on the server: pull or push first");

  const tag = packages.tagOf(version);
  const newestOf = (list) => list.at(-1)?.version ?? null;
  const digestOf = (one) => one?.files.find((file) => file.name === packages.fileOf(one.version))?.digest ?? null;
  const published = await hub.out();
  const newest = newestOf(published);
  if (newest !== null && compare(version, newest) < 0) stop(`${newest} is out already`);
  const tagged = repo.tagged(tag);
  if (tagged !== null && tagged !== commit) stop(`${tag} is on another commit than main. Take the next number`);
  const out = newest === version;
  if (out && tagged === null) stop(`${version} is out, and its tag is nowhere to be found`);

  // The files say themselves which version they are. What has to be written into them is written, and committed by the owner.
  const files = skill.files(commit);
  const says = JSON.parse(files.get(DATA).toString("utf8"));
  const wanted = { version, ...(installation === "new" && { installed: version }) };
  if (Object.entries(wanted).some(([name, value]) => says[name] !== value)) {
    skill.write(wanted);
    stop(`${DATA} says ${Object.entries(wanted).map(([name, value]) => `${name} ${value}`).join(" and ")} now. Commit that, and run this again`);
  }

  const before = newest === null || out ? null : await hub.fetch(newest);
  ready({ version, files, before, newest, fixed: packages.fixed, sameParts: installation === "same", forgotten });
  const whole = sign(files, packages);
  const trusted = packages.trusted(whole);
  if (!trusted.ok) stop(`nobody would run this version: ${trusted.code}. Is the key in the keychain the one that the grant in ${DATA} names?`);
  const bytes = packages.pack(whole);
  const name = packages.fileOf(version);
  const digest = packages.digest(bytes);

  // A tag says nothing of that: anybody may have set it. What was looked at is written down with the very package it was, and with the versions that were out then.
  const olderIn = (list) => list.filter((one) => compare(one.version, says.installed) >= 0 && compare(one.version, version) < 0);
  const whatOf = (list) => [commit, digest, ...olderIn(list).map((one) => `${one.version}:${digestOf(one)}`)].join(" ");
  const what = whatOf(published);
  /** The checks took minutes, and somebody may have been at work. */
  const asBefore = async () => {
    const now = await hub.out();
    if (whatOf(now) !== what || newestOf(now) !== newest) stop("another version has come out since the checks began. Run this again");
  };
  if (!out && !checks.passed(what)) {
    const tried = await repo.apart(commit, async (directory) => {
      say("the tests");
      await checks.tests(directory);
      say("a real NSH");
      return checks.trial(directory);
    });
    if (tried !== says.tried) {
      skill.write({ tried });
      stop(`it works with NSH ${tried}, and ${DATA} says so now. Commit that, and run this again`);
    }
    say("installed copies");
    for (const one of olderIn(published)) await checks.renews({ from: await hub.fetch(one.version), to: whole, version });
    await checks.renewsAfter({ files, version });
    checks.pass(what);
  }
  if (!out) {
    await asBefore();
    repo.fetch();
    if (repo.head() !== commit || repo.upstream() !== commit) stop("main has moved on since the checks began. Run this again");
  }
  if (tagged === null) repo.tag(tag, commit);
  repo.push(tag);

  if (!out) {
    if ((await hub.commitOf(tag)) !== commit) stop(`${tag} is on another commit where ${version} is to come out than here. Is "origin" the repository that ${DATA} names?`);
    const draft = (await hub.draft(tag)) ?? (await hub.begin(tag, version));
    const there = draft.files.find((file) => file.name === name);
    for (const other of draft.files) if (other.name !== name || other.digest !== digest) await hub.drop(draft, other);
    if (there?.digest !== digest) await hub.put(draft, name, bytes);
    const filled = await hub.draft(tag);
    if (filled?.files.length !== 1 || filled.files[0].name !== name || filled.files[0].digest !== digest) stop("the file on the server is another one than this. Run this again");
    await asBefore();
    await hub.publish(filled);
    say(`${version} is out`);
  } else if (digestOf(published.at(-1)) !== digest) stop(`${version} is out with other files than these. Take the next number`);

  const stranger = await checks.stranger({ files, version });
  if (!stranger.ok) stop(`${version} is out, and a machine that is new to it does not get it: ${stranger.why}. Run this again. If that does not help, take back what is wrong and bring out ${next(version)}`);
  return { version, digest, commit };
}
