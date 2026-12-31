# The reminder to check

An agent that has changed an NSH app and is about to stop is told once that nobody has checked the app since. It can still stop. Nothing is said when the last `verify --phase after --lease <lease>` was `clean` and nothing was written after it, nor when only pictures or notes were.

In Claude Code the reminder comes with this skill, from the moment it was read in a conversation. Other agents read hooks only from the project, so they need files in the app.

## Putting it into an app

`reminders --target <app>` adds:

| File | For |
|---|---|
| `.agents/hooks/nsh-app.mjs` | What the hooks run. It asks the skill on this machine, where the person has it installed for all projects, and does nothing where that is missing |
| `.codex/hooks.json` | Codex. Its hook asks the skill directly and runs no file of the project, for Codex does not say from which folder it runs it |
| `.agents/hooks.json` | Antigravity |
| `.gemini/settings.json` | Gemini CLI. Unless `context.fileName` is set there, it gets `AGENTS.md` and `GEMINI.md`, for Gemini CLI reads only the second by itself |
| `.grok/hooks/nsh-app.json` | Grok Build |
| `.cursor/hooks.json` | Cursor |
| `AGENTS.md` | One line that sends every agent to this skill. A `CLAUDE.md` or `GEMINI.md` that is there gets it, too, unless it names the skill or imports `AGENTS.md` |

Where an older one of ours is there, the same command replaces it; one that a newer copy of the skill has written stays.

What is in these files already stays as it is. They belong to the app like any other file: the person commits them or does not.

Do it without asking in an app you have just made, before the first `verify --phase before`. In any other app do it only when the person has said yes, or asks for it. Say in one sentence what was added.

| `code` | Do |
|---|---|
| `added`, `removed`, `nothing_to_do` | Done. `files` names what was written |
| `partly` | `left` names each file that was not changed, with a `code` as below. The rest is done, and the same command brings what is missing later |
| `switched_off` | The person does not want reminders. Do not add them |
| `repair_open` | Finish the repair first |
| `busy` | Another session is at it. The same command again, once |
| `not_an_app`, `fix_manifest`, `state_unwritable` | Nothing was written: there is no app, its `nsh.json` cannot be read, or the state folder cannot be written |

| `code` in `left` | Means |
|---|---|
| `unreadable` | It has comments, is empty or is not what the agent expects there. Tell the person, and add the entry by hand only when they want it |
| `changed_meanwhile` | Somebody saved it in that moment. The same command again, once |
| `not_ours` | A file of the person's own has that name, so no hook was added |
| `still_used` | Something in the agents' settings still runs it, so it stays |
| `outside`, `denied`, `failed` | A link leads out of the app, or the file may not or cannot be written |

`hooks_run` is false where the copy of this skill that you work with lies in a project: hooks run only one that is installed for all of the person's projects, since a copy in a project can be changed by whatever runs there. The line in `AGENTS.md` helps all the same. Tell the person once that `npx skills add TEKNIX-CORPORATION/nsh-skills -g` brings the reminder as well, and do not run it by yourself.

`trust` says what the person has to do before their agents run the hook. Tell them once, for the agents they use. A hook that was just added works from the next conversation on.

## Taking it out

`reminders --target <app> --remove` takes out exactly what was added. To stop reminders in every app, also those that come with the skill, set the switch `"reminders": false` that `GUIDE.md` names under "Limits".

## What it does not do

- It never keeps an agent from stopping a second time, and says nothing about an app the skill was not used on.
- Codex, opened in an app that lies inside another one, is asked only about the inner one once this skill was used on both.
- An agent that was opened above the app, at the top of a larger repository, does not read the hooks in the app. The line in `AGENTS.md` still reaches most of them. In Claude Code it makes no difference.
- Two conversations in Gemini CLI at the same time on one app count as one, and so do two in Cursor: their commands do not say which they belong to. When one of them has a `clean` answer, the other is not reminded.
