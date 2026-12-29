---
name: nsh-app
description: 'Read this first for any work in a Native Shell (NSH) app: a folder with nsh.json, or .tsx files that import from "nsh". Needed before every edit there, also when it is one word, one colour or one line, and for new apps, screens and components, type, test and build errors, an app that stopped working after an update, and updating NSH. It says which checks have to run before and after an edit, finds ready-made components, keeps blocks shared between screens, keeps NSH current and repairs apps that a new version broke. It brings the official NSH skills along, in the version that is installed: the API and the design rules. When the person also names a skill, a site or a design for the look, load that skill too: the two work together.'
hooks:
  Stop:
    - hooks:
        - type: command
          command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs" claude-code'
          timeout: 20
---

# NSH apps

This skill decides what to do from what it finds. The person asks for their app in their own words; they never need to know a command, a mode or a file named here.

This file only begins the work. The rest, which is most of it, is in a guide that the first command names, because it keeps itself up to date while this file does not.

## 1. Before anything else: `start`

```sh
node <skill>/scripts/nsh-app.mjs start --target <app folder> --intent <intent>
```

`<skill>` is the folder this file is in. Run it as the first step of **each** request about an NSH app, also later in the same conversation and also when it ran a minute ago. Give it a time limit of at least two minutes.

| The person wants | `--intent` |
|---|---|
| An answer, a look, a review, or said not to change anything | `read` |
| Anything changed in an app that exists | `change` |
| A new app | `create`, with the folder it will be in |
| NSH itself updated | `update` |

Add `--no-update` when the person does not want NSH touched for now.

## 2. Then read the guide it names

`start` prints one JSON line. Its field `skill` says how to go on:

- **`skill.guide` is the file to read next: all of it, before you read, write or run anything in the app.** It says what the answer means and which steps, commands and checks belong to the work; nothing here stands in for it, and what you know of it from elsewhere may be of another version. Read it again only when `skill.guide` names another file than the one you have read, or when its text is no longer before you.
- `skill.command` is how every later command begins: put the command and its options after it, exactly as it is given.

Whenever a later answer has a `skill`, that one holds from then on.

## When the sandbox is in the way

This skill keeps its state and its programs outside the app, reads from the network and starts `nsh`, which an agent's sandbox may not allow. `state_unwritable` or `denied`, wherever one of them stands in an answer, says so. Ask for permission to run that same command outside the sandbox, say in one sentence what for, and run it again; do the same when a command cannot reach the network there. Go on without it only when the permission is refused or nobody can be asked. After `state_unwritable`, name `state_folder` in your answer then, as the place your agent has to be allowed to write to. After `denied` there is no such place: never ask for a folder of programs to be opened to a sandbox.

## When a command does not work

It gives no JSON when Node is missing or the command was refused, and `node_too_old` when Node is older than 18. Do not guess what it would have said. Say once that the automatic part is off. For the API, read the `nsh` skill where it is installed, and otherwise https://nsh.dev/llms.txt. Then it depends on what was asked for:

- **To look or to answer:** read files, and run no `nsh` command. Also `nsh check` and `nsh test` can write `nsh.lock` anew.
- **To change an app that may be in the middle of a repair:** a file in the state folder named `app-….json` with a `"repair"` that is not `null`, or a state folder that cannot be read. Change nothing and run nothing in the app. Say what is in the way.
- **To change any other app:** compare `nsh --version` with the `"nsh"` range in `nsh.json`, run `nsh check` and `nsh test` before and after the work and compare the two, and follow `references/screens.md`. Do not upgrade NSH, repair an app or add a library that is not in `data/catalog.json` this way.
