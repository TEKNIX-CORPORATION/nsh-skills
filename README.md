# nsh-skills

An agent skill for building apps with [Native Shell (NSH)](https://github.com/longbridge/nsh). You ask for your app in your own words; the skill decides the rest.

```sh
npx skills add TEKNIX-CORPORATION/nsh-skills -g
```

That is all there is to install, for all your projects. It works in Claude Code, Codex, Cursor and other agents that read `SKILL.md`, and brings the official NSH skills along by itself. An agent that keeps its commands in a sandbox, as Codex does, will ask you to let this skill's commands run outside it: they keep their notes in `~/.local/state/nsh-skills` and the programs they use in `~/.local/share/nsh-skills`, not in your app.

Your agent decides when to read a skill. Large models did so for every request we tried; a small one sometimes skipped it for a one-word change. A line in the `AGENTS.md` of your app makes that rarer. New apps get it by themselves, and in an app you have already your agent asks once whether it may add it.

## How a new app comes about

1. **What it is for.** You say what you know about the app. Your agent writes down who uses it, where, how they get it, what for, how much there is of everything, where the data lives and what the people there call it, and asks at most three questions. A till for a counter and a stock list for an office come out as different apps, not as the same one in two colours.
2. **The layout, which you approve.** You get pictures of an app that runs, in black, white and grey, from ready-made components, with as few words as it takes to understand it. Nothing goes on before you have said yes.
3. **The theme.** From a design you name, your brand's colours, or one your agent proposes, for example from [HyperFrames](https://github.com/heygen-com/hyperframes) or a design skill you have installed. It changes colours, corners, shadows, pictures and movement. The layout you approved stays, and so does the system's own typeface; an audit sees to both.
4. **The last steps.** The examples it was built with make way for data of its own: what people enter is kept, and is there the next day. Where several people have to see the same and there is no server yet, your agent says so instead of calling the app finished. An app with AI in it learns to take people to the place they ask for. Then the app is measured on a weak machine and a poor connection.

The app is called finished only when it runs without examples, has the panel that measures it and a test that opens it, and its last check was clean. Until then every session is told what is left, also one that begins next week. You can do without your own data or the measuring; your words for that are kept with the app.

Finished does not mean ready to release. The app shows its version in Settings, and there is a place for its icon and for updates, with nothing in it yet: it does not update itself, and shows no button for it. Your agent tells you that, and what each platform and store will ask of you. It signs and publishes nothing.

An app you have already is not sent through these steps.

## What it does by itself

- **Keeps NSH current.** The first piece of work each day brings NSH up to date. The rest of the day it takes no time. A release this skill was not tried with yet waits, for a week at most, unless your app asks for it. Say "update NSH" to have the newest at once.
- **Keeps itself current.** The first piece of work each day also asks GitHub for a newer version of this skill, and goes on with it in the same session. A version is run only when it bears this project's signature. Work that is under way ends with the version that began it.
- **Brings the official skills.** The NSH project writes two skills of its own, for the API and for design. This one fetches them in exactly the version of NSH that your app uses, and again whenever that changes. An app that stays on an older NSH gets the older ones. Nothing is put into your agent's own skill folder.
- **Finds components.** A catalog with [nsh-ui](https://github.com/native-shell/nsh-ui) and [tyray-nsh-ui](https://github.com/TyrayLabs/tyray-nsh-ui) at its base, and a small kit of its own. Once a day it looks on GitHub for new NSH component libraries, tries each in a closed-off folder, and offers the parts that pass.
- **Uses what there is, and remembers what you had it write.** Your agent has to take a component from the catalog; an audit finds one that was written although there was another. It writes one of its own when there is none, when you turn the ready-made one down, or when you want a look of its own, for example with a design skill. That one becomes a shared component, and is kept: your next app gets it from the catalog. Tell the agent when you do not want one any more.
- **Shares instead of repeating.** For work over several screens it counts what they have in common, builds that once, and composes the screens from it. An audit finds copied blocks, hand-written styles and imports that skip the shared folder. Ask your agent to review or lint an app you have already, and it only looks and changes nothing.
- **Keeps screens whole.** It opens each screen that your app's tests reach at other sizes: the smallest window, a display or page zoomed to 120, 125 or 150 %, larger text, a phone on its side or with its display zoomed. What is cut off, runs out of the window, or lies under a notch or the system's own bar is told, with the size it happens at. Records are a table where there is room for one, and short items with a popup where there is not. The audit also finds colours that only one of light and dark has, text that is hard to read, motion that ignores people who asked for less of it, a typeface that is not the system's, two leading buttons in one place, and data shown without a word for waiting or failing. For desktops, iOS, Android and the web there is a short page each, and your agent is given only those your app is made for. The one for desktops comes from work on a real app on macOS, the others from the official documentation so far.
- **Writes as people here do.** Buttons, messages, empty screens and pages for the web are to sound as if somebody had written them in that language, and not as if they were translated. For English your agent reads [humanizer](https://github.com/blader/humanizer), for Vietnamese [viet-nhu-nguoi](https://github.com/anhnx000/viet-nhu-nguoi), of both the parts that apps need. What you wrote yourself stays as it is, and nothing is made up. No check measures this: it is how your agent is told to write.
- **Lets a website be found.** To whatever does not run it, a packaged NSH app is one empty page, and most of what collects for AI answers does not run it. So for an app that everyone may see, your agent gives each page an address, a title and a description of its own, and the skill writes a page with the words in it for each address, and with them `sitemap.xml`, `robots.txt` and `llms.txt`. It tells what is missing on which page. It asks you once for the address of the site, and leaves alone what is not for everyone. How to write for AI answers comes from [marketingskills](https://github.com/coreyhaines31/marketingskills) by Corey Haines. Nobody can promise a place in a list or a mention in an answer: what this does is that your site can be read. It is made for up to 300 pages that change by the day, not by the hour.
- **Shows how the app does on less.** The last step of a new app is a panel over it, switched on in the app's Settings and only in development builds. It holds this one app back: a weak machine, a slow connection, none at all. Next to each case stand its figures and those without it. Your agent goes through the cases once and tells you what it found. The weak machine is the system's doing and no trick with timers; it needs an app with Rust of its own and has been tried on macOS. A graphics chip cannot be made weaker.
- **Reminds your agent to check.** An agent that has changed your app and is about to stop without a clean check is told so, once. It may still stop, and says then that the app was not checked. In Claude Code this comes with the skill. For Codex, Antigravity, Gemini CLI, Grok Build and Cursor it needs a small file in the app, put there together with the line above. It runs only a copy of this skill that is installed for all your projects, as the command above does. Tried so far in Claude Code, Codex and Antigravity; the others follow their documentation.
- **Repairs what an NSH release broke.** NSH is young and most releases change something. The skill repairs the app in a copy, with the release's own notes at hand, and brings the result back only when every check that passed before passes again. Otherwise the app goes on with the NSH it had, and the repair is tried again another day.

## What it touches

| | |
|---|---|
| Your NSH | Updated the way it was installed: by its own installer, or by Homebrew. With other package managers it only tells you |
| Your app | Changed by the work you ask for, and by a repair, once, at its end. `repair --undo` brings back every byte for 7 days |
| Two files of a new app | `product.md`, what the app is for, and `design.json`, which layout you approved and when, with your words, and whether the app is finished. Both belong into its repository. The skill refuses to go on with a `product.md` in which it finds an e-mail address, a telephone number or a key |
| The website to publish | `.nsh/site/<name of the app>` in the app's folder: a copy of what `nsh package --target web` makes, with a file for each address, those for search engines, and what lies in `public` beside the app. It is made anew each time; one that you have changed by hand is kept beside the new one. Publishing stays with you |
| Your app's settings for agents | One hook each in `.codex`, `.agents`, `.gemini`, `.grok` and `.cursor`, and one line in `AGENTS.md`: in new apps, and in others when you say yes. What is there stays as it is. `reminders --remove` takes all of it out again |
| `~/.local/state/nsh-skills` | Its notes, the official skills, and copies during a repair. On Windows `%LOCALAPPDATA%\nsh-skills`. Safe to delete while no repair is open and no agent is at work on an app: what was wrong there before the work is noted here. For 7 days after a repair it also holds the way back, and copies with whatever was edited there and not brought over |
| `~/.local/share/nsh-skills` | What it runs: newer versions of this skill (the two newest, and older ones for as long as work that was begun with them is open), the last two NSH versions and two pinned tools. It fetches what is missing again. And, in `components`, what your own apps have written, for your next app: that is nowhere else, though your apps have copies of their own. On Windows `%APPDATA%\nsh-skills`. All of it stays on this machine |
| The network | nsh.dev, GitHub (also for newer versions of this skill), npm for two pinned tools that read your app's code on your machine (ast-grep, jscpd), and what `nsh` itself loads. Nothing about you or your app is sent |

It never commits or pushes, and changes no setting of your system, nor any of your agents' outside your apps. The hook runs a script of this skill on your machine when an agent stops. It reads the app and the skill's own notes, asks no network, and takes well under a second. Your agent may ask you to trust it first.

## New libraries: what is checked, and what is not

A library is offered only when it is plain TypeScript with no dependencies, reaches for nothing outside a list of UI modules (no network, files, processes, clipboard or links), and builds with your NSH. This is done with the network closed and writing blocked. It keeps out a lot, and it is no review by a person. Libraries with Rust code run code of their author when they are built, so only ones chosen by hand are offered. A crate your app already has may go to a newer version in a repair, with whatever that version brings along.

## Switches

All are on. To turn one off, put it into `state/settings.json` in the state folder:

```json
{ "self_update": false, "discovery": false, "guides": false, "components": false, "reminders": false }
```

Without `self_update` you keep the version you have installed or fetched last, until you install another. Without `discovery` only the chosen libraries are used. Without `guides` the official skills are not fetched; install them yourself with `npx skills add longbridge/nsh`. Without `components` nothing your apps write is kept or offered. Without `reminders` no agent is reminded to check, in no app.

Some agents ask before they read a file outside your project. The official skills lie in the state folder, so yours may ask once for that.

## What it needs

Node 18 or newer. NSH is installed when it is missing. New libraries are looked for only where a command can be closed off: on macOS for now. For the pages of a website it takes the Chrome, Edge or Chromium that is there, without a window and with an empty profile of its own; without one of them everything but those pages works. Everything else works on macOS, Linux and Windows. It has been tried on macOS; reports from the other two are welcome.

## Working on it

```sh
npm test
```

Take Node 22.13 or newer for it: the older ones cannot run the TypeScript that the guides hand to agents, and leave those tests out. No package has to be installed. Decisions are in `skills/nsh-app/scripts/core`, which knows no vendor, runs nothing and reads no file; everything outside is an adapter with a fake that passes the same tests.

The pages for search engines have a test with a real app, too, which takes half a minute: `NSH_BIN=~/.nsh/bin/nsh node --test tests/search/real.test.mjs`. The pages in `references/search/` and `references/writing/` are other projects': `node tools/take-pages.mjs <set> <a clone of it>` takes them as they are at the commit `tools/take-pages/sets.mjs` names. For a newer one, read what has changed there before you name it, as it goes to agents.

A version comes out with `node tools/release.mjs 1.2.3`, from a clean `main`, on the machine that has the key. It runs the tests, builds real apps with the newest NSH in a home of their own, lets copies of the versions that are out there come to the new one, and only then signs, tags and publishes. Run it again after anything that went wrong: it takes up where it stopped. `tools/keys.mjs` makes the keys and replaces one that is lost or has leaked.

## License

[MIT](LICENSE)
