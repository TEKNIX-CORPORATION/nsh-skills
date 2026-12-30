/**
 * What the core asks of the outside world. An adapter reports facts and does
 * one task; every rule (when, in what order, whether it counts) is the core's.
 *
 * @typedef {{ install: boolean, upgrade: boolean, components: boolean, keep: boolean }} ToolchainCapabilities
 *
 * @typedef {object} ToolchainInfo
 * @property {string} path       the executable to call
 * @property {string} root       the directory of the whole installation
 * @property {string} version    such as "0.11.1"
 * @property {string} build      identifies this exact build
 * @property {string} channel    "stable" or "nightly"
 * @property {string} manager    what installed it, as a short fixed code
 * @property {string[]} components optional runtimes installed beside it
 *
 * @typedef {{ ok: true } | { ok: false, code: FailureCode }} Outcome
 * @typedef {"offline" | "denied" | "timeout" | "interrupted" | "unsupported" | "failed"} FailureCode
 *
 * @typedef {object} Toolchain
 * @property {string} id
 * @property {() => ToolchainCapabilities} capabilities
 * @property {() => Promise<ToolchainInfo | null>} locate  null when this kind of installation is not on the machine
 * @property {(options?: { within?: number }) => Promise<Outcome & { value?: string }>} newest  the number of the newest release this kind of installation can be brought to
 * @property {(options?: { version?: string, onChild?: (pid: number) => void }) => Promise<Outcome>} install  the newest, or the one of this number
 * @property {(options: { channel: string, onChild: (pid: number) => void }) => Promise<Outcome>} upgrade
 * @property {(names: string[], options?: { onChild?: (pid: number) => void }) => Promise<Outcome>} restoreComponents
 * @property {(info: ToolchainInfo, name: string) => Promise<Outcome & { path?: string }>} keep  a runnable copy of the whole installation
 * @property {(name: string) => Promise<void>} discard  drops a kept copy
 * @property {(path: string) => boolean} keeps              whether this is the executable of a kept copy, where those are kept and nowhere else
 * @property {(path: string) => Promise<boolean>} runs   whether this executable starts
 *
 * @typedef {object} AppInfo
 * @property {"app" | "none" | "broken"} kind
 * @property {string | null} root
 * @property {string | null} range     the toolchain versions it declares
 * @property {boolean} rangeInvalid   declared as something other than text
 * @property {string | null} id        what it goes by wherever a copy of it lies
 * @property {string | null} name
 * @property {{ platforms: string[], kinds: string[], window: object | null }} [design]  what its manifest says it is made for, and for which special kinds of device; only of an app
 *
 * @typedef {object} AppProject
 * @property {(target: string) => Promise<AppInfo>} inspect  reads only
 * @property {(target: string) => Promise<string[]>} below   the apps in the folders of a repository; none where there is too much to look at
 * @property {(target: string) => string[]} around          the directory and those around it, the nearest first
 * @property {(root: string) => Promise<{ key: string, whole: boolean }>} fingerprint  `whole` unless there was too much to look at; `key` changes when anything the app is built from does, also in the directories it takes libraries from
 * @property {(root: string, besides?: string[]) => Promise<{ says: string, at: number, names: string[] }>} source  what `written` goes by, without the files and folders in `besides`: another `says` when any of it says something else, when the newest of it was changed, and which files there are
 * @property {(root: string) => Promise<string>} written     changes when what a file says does that whoever works on the app writes, also in the directories it takes libraries from; not with pictures and notes, nor with what tools write or install; of the lock only which libraries it names
 * @property {(root: string) => Promise<string>} pins        changes when the versions it asks for or is locked to do
 * @property {(root: string) => Promise<AppLock>} lock                    `origin` is "registry", "path:…" or a repository's address
 * @property {(name: string) => boolean} isManifest
 * @property {(name: string) => boolean} asks             whether a file of this name says what an app is built from, or is locked to
 * @property {(text: string | null) => boolean} isLibrary
 * @property {(root: string, range: string) => Promise<void>} raise        the toolchain versions it declares
 * @property {(root: string) => Promise<{ name: string, repository: string }[]>} sourced  libraries taken from a repository
 * @property {(root: string, name: string, commit: string) => Promise<void>} pin          one of them at an exact commit
 * @property {(root: string) => Promise<Project>} project
 * @property {(root: string, names: string[]) => Promise<Map<string, string | null>>} read
 * @property {(root: string, files: [string, string][], options?: { within?: string }) => Promise<{ ok: true } | { ok: false, code: string, made: string[] }>} add  one after the other, never over a file, and never through a link that leads out of the folder `within`; `made` are those that were there before it had to stop, and they stay
 * @property {(root: string, name: string, change: { from: string | null, to: string | null }) => Promise<{ ok: true } | { ok: false, code: "outside" | "changed_meanwhile" | "denied" | "failed" }>} revise  one file, and only while it still says `from`; null is no file. A link is followed inside the app, and never out of it
 *
 * @typedef {object} Project
 * @property {string[]} files      the app's own code, by name
 * @property {string[]} tests      its test files that lie in it themselves
 * @property {string[]} large      those of them that are too long to be read, and folders nobody may open
 * @property {string[]} outside    those of them that only a link brings into the app
 * @property {string} entry
 * @property {object[]} aliases
 * @property {{ platforms: string[], kinds: string[], window: object | null, appearance: "light" | "dark" | null, theme: { file: string, both: Shades, light: Shades, dark: Shades } }} design  the systems its manifest has a part for, the special kinds of device it is made for, such as a watch, its window as declared there, the one appearance it is held to, and what its theme says for each
 * @property {{ name: string, place: string, value: any }[]} tokens  the names it has added to its theme, for colours, sizes and fonts
 * @typedef {Record<string, { value: any, line: number }>} Shades
 *
 * @typedef {{ state: "none" | "unreadable" | "read", packages: { name: string, version: string | null, origin: string, commit: string | null, native: boolean }[] }} AppLock
 *
 * @typedef {object} Agent                      a program that reads this skill, runs its commands and can be asked to go on when it is about to stop
 * @property {string} id
 * @property {(environment: Record<string, string | undefined>) => { session: string | null } | null | undefined} sessionIn  the conversation that a command with this environment is run in, its session null where the agent does not say which; null when it is not this agent that runs it, and always undefined for one that leaves no trace in its commands
 * @property {(input: unknown) => { session: string | null, held: boolean } | null} heard  what a hook was given; null unless the agent has ended its turn by itself and nothing under way will wake it. What an agent does not tell counts as not being so. `held` when it went on in this turn only because a hook had asked for it
 * @property {(text: string) => string} said   what a hook prints for the agent to go on with this text
 * @property {Wiring | null} wiring             null where the hook comes with the skill
 *
 * @typedef {object} Wiring                     how a hook is put into an app for one agent
 * @property {string} file                      the agent's settings in the app
 * @property {(text: string | null) => string | null} add   the settings with the hook in them, everything else as it was; null for settings that nobody can add to
 * @property {(text: string) => string | null} take          the settings without it; "" when nothing else is left, null as above
 * @property {string | null} trust              what the person has to do before the agent runs it
 *
 * @typedef {object} StateStore
 * @property {() => boolean} writable
 * @property {(name: string) => any | null} read       null when missing or unreadable
 * @property {(name: string, value: any) => void} write replaces it whole, never half
 * @property {(name: string, value: any) => boolean} create false when it already exists
 * @property {(prefix: string) => string[]} list
 * @property {(name: string) => void} remove
 *
 * @typedef {object} Processes
 * @property {() => { pid: number, started: string | null }} self
 * @property {(pid: number) => { running: boolean, started: string | null }} look
 * @property {(kind: string, options: { job: string, force: boolean, app: string | null }) => { running: () => boolean }} launch
 *
 * @typedef {object} Clock
 * @property {() => number} now
 * @property {(at?: number) => string} day   the user's calendar day, now or at that moment, YYYY-MM-DD
 * @property {(ms: number) => Promise<void>} sleep
 *
 * @typedef {{ write: (topic: string, text: string) => void, path: () => string | null }} Log
 *
 * @typedef {(work: () => void) => void} WhenTold  does this once the answer of this command has reached whoever asked, and not at all when it does not
 *
 * Every port below answers `{ ok: true, value }` or `{ ok: false, code }`, unless said otherwise.
 *
 * @typedef {object} RepoIndex                    public repositories
 * @property {(words: string) => Promise<Result<Row[]>>} search  here and below, `rate_limited` may come with `until`: when it may be asked again
 * @property {(name: string, options?: { within?: number }) => Promise<Result<Row>>} repository  `within` milliseconds for all of it, here and below
 * @property {(name: string) => Promise<Result<string>>} head          the newest commit
 * @property {(name: string, tag: string, options?: { within?: number }) => Promise<Result<string>>} tagged  the commit a tag is on, and never one of a branch of that name
 * @property {(name: string, commit: string, folder: string, options?: { within?: number }) => Promise<Result<Map<string, Uint8Array>>>} folder  the regular files below it, by path: each of the size and checksum the commit says, or none at all
 * @property {(name: string, commit: string | null) => Promise<Result<object>>} manifest
 * @property {(name: string, commit: string) => Promise<Result<unknown>>} snapshot  what `Boxes.open` takes
 * @property {(name: string) => string} address
 * @property {(name: string) => string} origin   the same one as a lock's `origin` has it
 * @typedef {{ id: number, name: string, fork: boolean, archived: boolean, stars: number, createdAt: number, pushedAt: number }} Row
 *
 * @typedef {object} Boxes                        unknown sources, laid out for reading
 * @property {(snapshot: unknown) => Promise<Result<{ root: string, names: string[], digest: (name: string) => string, close: () => void }>>} open
 *
 * @typedef {object} Shelf                        sets of files that are never changed: what the toolchain's maker tells agents, one for each build, what the person's own apps have written, and versions of this skill
 * @property {(id: string) => Promise<{ names: string[], place: (name: string) => string } | null>} look  only a set of which every file is as it was put there, with none missing and none added
 * @property {(id: string, files: Map<string, Uint8Array>, options?: { proof?: (place: (name: string) => string) => Promise<boolean> }) => Promise<{ ok: true } | { ok: false, code: string }>} put  all of it or nothing: where `proof` is not given while all of it lies there and nobody can find it yet, nothing, and `does_not_run`; no set that is there is touched, and one that is whole is enough
 * @property {(id: string) => Promise<Map<string, Uint8Array> | null>} read  the files of a set that `look` knows, each as it was put there
 * @property {() => Promise<string[]>} list                 every set there is, whole or not
 * @property {(id: string) => Promise<void>} drop          takes this one away, and nothing that is not its own
 * @property {(id: string, at: number) => Promise<void>} used  says when somebody was last sent to it
 * @property {(before: number) => Promise<void>} clear  takes away what was last put there or used before then, and nothing that is not its own
 *
 * @typedef {object} Releases                     versions of this skill as somebody has published them; nothing in them has been looked at
 * @property {(options?: { within?: number }) => Promise<Result<string>>} newest  its number. `unmatched` where it has none, `incomplete` where nothing is published yet
 * @property {(version: string, options?: { within?: number }) => Promise<Result<Map<string, Uint8Array>>>} fetch  its files; `incomplete` where there is a number and no files yet
 *
 * @typedef {object} Editions                     versions of this skill as programs
 * @property {(file: string) => Promise<Run | null>} load  what `file` offers; null when it does not load
 * @property {(file: string) => Promise<boolean>} works   whether it answers a first command, tried where it can neither keep this command waiting nor end it
 * @typedef {(request: { v: 1, words: string[], home: string, until: number | null, skill: object, open: (name: string) => Promise<((words: string[]) => Promise<object>) | null> }) => Promise<{ answer: object, told: (() => void)[], keep: string[] }>} Run  what every version offers, for good
 *
 * @typedef {object} SourceScan
 * @property {() => { scan: boolean, look: boolean }} capabilities
 * @property {(root: string, names: string[]) => Promise<Result<Map<string, FileFacts>>>} scan  of unknown code, confined
 * @property {(root: string, names: string[]) => Promise<Result<Map<string, FileFacts & { look: Look, text: string }>>>} look  of the user's own app; `text` is what all the rest was read in
 * @typedef {{ complete: boolean, odd: boolean, links: object[], loads: { from: string, at: number }[], exports: object[], imported: Record<string, { from: string, original: string }>, parts: object[] }} FileFacts  a part has its `line` and `lastLine`; a link says `at` which character of the file the name of what it loads begins, unless that is a type named in the middle of the code; `loads` are the modules that are only loaded while it runs, in the same way
 * @typedef {{ tags: Spot[], pressed: Spot[], texts: object[], joined: object[], pairs: object[], notes: object[], codeFrom: number, moves: { call: string, first: string, line: number }[], timed: { text: string, line: number }[], loads: { name: string, line: number }[], wide: { text: string, width: number, line: number }[] }} Look  `moves` are the calls that move something whatever the person's settings are
 * @typedef {{ name: string, line: number }} Spot
 *
 * @typedef {object} DuplicateScan
 * @property {() => { repeats: boolean }} capabilities
 * @property {(root: string, files: { name: string, from: number }[]) => Promise<Result<{ lines: number, tokens: number, places: { file: string, from: number, to: number }[] }[]>>} repeats
 *
 * @typedef {object} ModuleProbe                  compiles an unknown library, confined, and never runs it
 * @property {() => { probe: boolean }} capabilities
 * @property {() => string} host
 * @property {(request: { root: string, name: string, components: object[], toolchain: ToolchainInfo }) => Promise<Result<{ checks: boolean, builds: boolean, failing: string[], tokenFailing: string[], unstyled: string[] }>>} probe
 *
 * @typedef {object} AppChecks                    the toolchain's own commands on the user's app
 * @property {() => string[]} steps
 * @property {(toolchain: string, root: string, step: string, options: { onChild?: (pid: number) => void }) => Promise<{ ran: boolean, code: string | null, findings: Finding[] }>} run
 * @property {(toolchain: string, root: string, options: { protect?: string }) => Promise<Outcome & { said?: string }>} relock  resolves the app's libraries anew; runs none of their code
 *
 * `run` takes `protect` as well: a directory nothing may be written below, where the machine can see to it.
 * For "test" it also names what passed: `passed: { file, name }[]`.
 *
 * @typedef {object} Fit                          the app's own tests, run again without a window at each of several sizes
 * @property {() => { measure: boolean, untouched: boolean }} capabilities  `untouched` where the machine can see to it that nothing in the app is written meanwhile
 * @property {(request: { toolchain: string, root: string, job: string, tests: TestCopy[], sizes: Size[], untouched?: boolean, motion?: boolean, onChild?: (pid: number) => void }) => Promise<{ ran: boolean, code: string | null, screens: Screen[], files: { size: number, test: number, failed: boolean, tests: number, stopped: number, ends: string[] }[], other: number, motion: Motion[] | null }>} measure  `ends` says of the tests that stopped why they did, each in one line; what was seen before it had to end comes with `ran: false` as well; `other` counts what was opened for other kinds of device; with `motion` the tests run once more, at the usual size, to see what comes up in them, and what is told of it is null where nobody could see any of it, or could not do so without leaving something of it in the app
 * @typedef {{ name: string, files: { name: string, text: string, turns: object[] }[] }} TestCopy  a test and the helpers it opens the app through; each of `turns` is a name in the text that leads elsewhere from a copy: `{ at, length, to: "harness" | "copy" | "original" | "quiet" }`, the last one a place without a name, right before that of a test which is meant to be still
 * @typedef {{ width: number, height: number, text: number, safe: object | null, regions: Region[] | null, as: string, names: string[] }} Size  `regions` are the parts of the screen that the device keeps for itself; `names` are what tests may call this kind of device, `as` the one for those that do not say
 * @typedef {{ size: number, test: number, step: string, tree: Frame[], texts: string[], controls: [number, number, number, number][] | null }} Screen  `controls` are the places of what can be pressed, only told where the size has `regions`
 * @typedef {{ test: number, whole: boolean, cases: { name: string, whole: boolean, quiet?: true, steps: { step: string, nth: number, arrivals: Arrival[] }[] }[] }} Motion  one test file, `whole` when it was run to its end; of each test in it, by its full name, the steps that were seen from beginning to end, `nth` among those that are called the same; `whole` when it got to its own end and all of it could be told apart, and `quiet` when it is meant to be still
 * @typedef {{ texts: string[], shown: number, moving: number }} Arrival  new `texts` that came up with a step, how many are `shown` in the same window or on the same screen then, and how many of the new ones move; what a person does without a break, such as typing or scrolling, brings none
 * @typedef {{ kind: "division" | "occlusion", bounds: { origin: { x: number, y: number }, size: { width: number, height: number } } }} Region
 * @typedef {{ type: string, id: string | null, x: number, y: number, width: number, height: number, hidden: boolean, children: Frame[] }} Frame
 *
 * @typedef {{ rule: string, severity: "error" | "warning" | "reminder", file: string | null, line: number | null, text: string, test?: string }} Finding  `test` is the name of the one that failed; a reminder may be mistaken, and is told without anything being wrong for it
 *
 * @typedef {{ hash: string, mode: number | "link" | "other" }} Entry  what lies at a place; null where there is nothing
 * @typedef {Record<string, Entry>} Entries
 * @typedef {{ name: string, before: Entry | null, after: Entry | null }} Change
 * @typedef {{ id: string, top: string, tree: string, app: string, inTop: string }} Copy
 *
 * @typedef {object} Workspace                    copies of the user's repository, and the way back into it
 * @property {(root: string) => Promise<Result<Copy>>} stage
 * @property {(id: string) => Promise<Result<Copy>>} clone
 * @property {(id: string) => Entries} original                          as it was when it was copied
 * @property {(id: string) => Promise<Entries>} entries                  the copy as it is now
 * @property {(id: string) => Promise<Entries | null>} live              the repository itself as it is now
 * @property {(id: string) => Promise<boolean>} installed              whether what tools installed for the app, which is no part of the repository, is still what was copied
 * @property {(id: string, names: string[]) => Promise<Map<string, string | null>>} texts
 * @property {(id: string, names: string[]) => Promise<{ name: string, place: string | null }[]>} references  directories these files name as libraries; null for one outside the repository, or written so that it may lead there
 * @property {(id: string, names: string[]) => Promise<{ name: string, package: string, from: string }[]>} fetched  packages these files have fetched and compiled; `from` is empty for the usual registry
 * @property {(from: string, to: string) => Promise<Result<Entries>>} mirror  makes the files of one copy those of another; the answer is what was taken over, links told of and not made
 * @property {(from: string, to: string, names: string[], over?: Entries) => Promise<string[]>} carry  with `over`, only where that is still what is there; the answer is the names that were not brought
 * @property {(id: string, name: string, text: string) => Promise<string>} note
 * @property {(request: { original: string, work: string, changes: Change[] }) => Promise<Result<string>>} bundle  both sides of every change, on the disk
 * @property {(bundle: string, change: Change) => Promise<"before" | "after" | "taken" | "other">} stateOf
 * @property {(bundle: string, change: Change) => Promise<{ ok: true } | { ok: false, code: string, aside?: string }>} put  never over what somebody else wrote
 * @property {(bundle: string, change: Change) => Promise<{ ok: true } | { ok: false, code: string }>} settle  leaves one that was cut short at one of its two sides
 * @property {(bundle: string, change: Change) => { before: string | null, after: string | null, aside: string | null }} kept
 * @property {() => { id: string, at: number }[]} list
 * @property {(id: string) => Promise<void>} remove
 *
 * @typedef {object} Seen                          what a visitor tells of one address; every address in it is where the site will be, not where it was looked at
 * @property {"still" | "moving" | "failed" | "not_started" | "lost"} state  the last three: nobody would see the app there
 * @property {string | null} error
 * @property {string} at                           the address the app itself shows by then
 * @property {string} title
 * @property {string} lang
 * @property {{ tag: string, name?: string, property?: string, content?: string, rel?: string, href?: string, text?: string }[]} head  what the app has put there
 * @property {SeenPart[]} body                     what shows, and nothing that is hidden, typed in, or covered by another page
 * @property {string[]} unanswered                 what the page asked for in vain
 * @property {boolean} cut                         more is there than is in `body`
 * @typedef {{ text: string } | { image: string, alt: string } | { tag: string, href?: string, inside: SeenPart[] }} SeenPart
 *
 * @typedef {object} Visitor                       opens a site as somebody would who has never been there
 * @property {() => Promise<boolean>} ready
 * @property {(request: { site: string, first: string[], page: (path: string) => string | null, asset: (path: string) => Buffer | string | null, found: (path: string, seen: Seen) => string[] | null }) => Promise<{ ok: true } | { ok: false, code: "no_browser" | "browser_failed" | "too_slow" | "stopped" }>} visit  each address of `first` and all that `found` adds, once; one that did not open a second time. `found` ends it with null
 *
 * @typedef {Record<string, string>} Digests        what each file says, by its name below the folder
 *
 * @typedef {object} SiteFolder                    where the toolchain has packaged an app for the web, which is only ever read, and where the site is made from it. The site holds nothing that cannot be made again: what the app's maker wants on it lies in `public` beside the app
 * @property {(root: string) => Promise<string[]>} find
 * @property {(root: string, folder: string) => Promise<{ ok: true, value: { place: string, home: string, here: boolean, id: string | null, at: number, stamp: string } } | { ok: false, code: "not_packaged" | "unknown_page" }>} look  `place` is the folder by its real name, `home` where its site is made, `here` whether it lies where the toolchain puts it, `id` that of the app it was made from, `at` when it was packaged, `stamp` another one when anything in it or in `public` is another
 * @property {string} beside                       the name of that folder
 * @property {(root: string, place: string) => Promise<string>} own  another one when anything in `public` is another. One that holds the packaged app itself counts as empty
 * @property {(home: string, made: Digests[]) => Promise<{ missing: string[], changed: string[] }>} state  against that of `made` which fits best; without any, its first page is missing or changed. `changed` has what somebody has added as well, but for what is hidden
 * @property {(root: string, folder: string, home: string, options: { made: Digests[] }) => Promise<{ ok: true, value: SiteDraft } | { ok: false, code: "not_packaged" | "unknown_page" } | { ok: false, code: "not_written", why: "no_room" | "denied" | "failed" }>} begin  one at a time for each home. `made` is what may have been made there before, none where nobody knows; it puts away what a run left that was cut short
 *
 * @typedef {object} SiteDraft                     a new site that nobody sees yet: all that was packaged, and all of `public`
 * @property {string | null} base                  below which path it is published; null when its files are found from the first page only
 * @property {string} title                        of the empty page
 * @property {string} lang
 * @property {string} stamp                        as `look` has it, of what this was begun with
 * @property {string} own                          as `own` has it
 * @property {string[]} unused                     what lies in `public` and is not on the site: the app has a file in that place, or it is no file. `lay` adds the small copies that would hide a file of its own
 * @property {string} empty                        the page as it was packaged, without a word in it
 * @property {string} unknown                      the same for addresses that no page is for: the app starts, and nobody keeps the address
 * @property {(name: string) => boolean} has       never through a link
 * @property {(name: string) => boolean} hasFolder
 * @property {(name: string) => string | null} text
 * @property {(name: string) => Buffer | null} asset
 * @property {(name: string) => boolean} theirs    whether that place is taken
 * @property {(page: { lang: string, title: string, head: string, body: string, style: string }) => string} fill
 * @property {(files: Map<string, string>) => { ok: true, value: Digests } | { ok: false, code: "no_room" | "denied" | "failed" }} lay  compressed as well where the others are. The answer is the whole of the new site
 * @property {() => boolean} same                  whether the package and `public` are still as they were at the beginning
 * @property {() => { ok: true, value: { before: string[], edited: string[] } } | { ok: false, code: "no_room" | "denied" | "failed" }} finish  the whole new site for the old one, or nothing. An old one that is not as it was made is kept: `before` is all that are, `edited` what was found in one now
 * @property {() => void} leave                    takes away what was not finished
 *
 * @typedef {object} UpgradeNotes                 what each release changed, newest first
 * @property {() => Promise<Result<{ version: string, text: string }[]>>} releases
 *
 * @template T
 * @typedef {{ ok: true, value: T } | { ok: false, code: string }} Result
 */

export {};
