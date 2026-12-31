# The last steps: from an app that looks right to one that works

The last part of a new app. It has its layout and its theme, and so far it shows examples. Here it gets data of its own, AI that takes people where they want to go where it has AI, and the panel that measures it. Do them in this order, for each stands on the one before.

**`references/ship.md` comes before any `stage` that finishes an app, also one with `--without`:** how the app says its version, and what has to be said about updates.

Whoever comes to an app in this state later on (`finish`) looks first at what is there already, and goes on with what is not. `stage --target <app> --to finished`, without `--measured`, names the next thing that is missing. That somebody went through the cases of the panel leaves no trace in the app: where nobody has told you their figures, do it yourself.

This page is a piece of work of its own: `verify --target <app> --phase before`, and use the new lease for all of it. **When `verify` is `clean` and its `stage` sends you here again, begin nothing anew:** go on after the point you had come to.

## 1. Data of its own

"Where the data lives" in `product.md` says which of these it is. Several may hold at once.

| It lives | Do |
|---|---|
| On this one device, and little of it: settings, lists of some hundreds | `Storage` of NSH. It holds text, 5 MB in all, and is not encrypted. It needs an `id` in `nsh.json` |
| On this one device, and more: thousands of records, pictures, documents | Files in `${dataDir}` through `nsh:fs`, with the capability for it, or SQLite where the app has Rust of its own |
| In a system they have already | Its API, with the address in one place and the capability for that address. Where people get their list from a spreadsheet, take in that file |
| With several people who have to see the same | A server. Nothing on the device replaces it: each would see figures of their own. **Where there is none yet, say so now,** and see "What is still missing" |
| Nowhere: it works something out and forgets it | Nothing, but the examples go all the same |

Read what the official `nsh` skill says of each before you write it. Then:

1. **Change `src/data` and leave the screens alone.** They ask the functions there, which gave them examples until now. Where a screen has a list written into it, move that there first.
2. **Take the examples out of what runs.** `src/data/examples.ts` stays for the tests. Nothing that starts with the app may load it any more, not even "for the first time only": somebody would take an invented order for a real one.
3. **Look at the app with nothing in it.** That is what everybody sees first. Each screen says what will stand here and has the way to the first record. Where "How much there is" speaks of hundreds that are there already, nobody types these in: give them a way to take a file in.
4. **Say when something was not saved.** Wait for the promise before you say "Saved". A full disk, no permission and no connection are each told in a sentence, and what was typed stays where it is.
5. **What this version saves, the next one has to read.** Keep a number for the form of the data beside it. What cannot be read is told and kept, never written over with an empty list.
6. **No key in the app.** Everybody who has the app has it. It stays on a server.

**Tests,** beside those that open each screen:

- Begin with nothing in it (`open("./App.tsx", { storage: {} })`), add a record, and it is there.
- Open it again with what `app.storage()` gave, and the record is there still.
- Saving fails, and the person hears of it. With a server: it is slow, it answers with an error, there is no connection.
- The examples stand in for a full shop: `fit` needs a long list and long names.

**Then go through it once yourself,** in the running app and not in a test: do what stands first in "What they come to do", close the app, open it again. What you did is there. Say so to the person only when you have seen it.

## 2. AI that takes people there

Where the app has AI, it takes people to the place they ask for. "Where do I change the size of the text?" opens that page and points at the row, and does not explain the way. `references/add-ons/assistant.md` has the list of places, the block that shows one, and the tests. An app without AI has nothing to do here; the same list also serves a field to find commands, where there is one.

Answers from a fixed list are examples as well, and lie with them: an app that gives these is not finished.

## 3. How it reaches people

`references/ship.md`. It comes before the measuring, for it adds a row to Settings.

## 4. The panel that measures it

`references/add-ons/performance.md`, once everything else is `clean`. It is a row in the Settings the app has, and adds no screen that people get to see. It comes last because it measures what people will really use: a list of examples is always fast.

## 5. Say that it is finished

1. Go through the screens in `ui-map.md` and name for each the test that opens it. Write those that are missing.
2. Go through the cases at the end of `references/add-ons/performance.md` and mend what does not hold, a late frame at Normal first. This comes before the last `verify`, for what you mend changes the app. Where a frame still comes late after that, the app is not finished, and `stage` cannot see it: go through "What makes a frame late" on the same page, and when that does not help either, stop here and tell the person the figures. Only when they have heard the figures and say that it will do, go on. Keep the figures of each case for step 4.
3. `verify --phase after --lease <lease>` until it is `clean`.
4. `stage --target <app> --to finished --measured "<each case with its figures>"`, as in "Normal: 0 late, hitch 0 ms, best of 3; Offline: retry works". Only figures you have seen. Where a case could not be measured, because there is no display or no server, say that in its place, and tell the person.
5. Can everyone find this app on the web? Then `verify` says from now on that its pages are due (`search`). Make them now: `references/add-ons/search.md`. Before this they would have had examples in them.
6. Tell the person where their data is kept, who else sees it, and what happens to it when the device is lost, and about updates what `references/ship.md` says.

| `stage` says | Do |
|---|---|
| `finished` | Done. From here on it is an app like any other |
| `no_context` | Mostly "Where the data lives" or "How people get it" is missing: `product.md` is from before anybody asked for it. Write what `missing` names, from what the person has said, and ask them where it cannot be told. `references/context.md` says what belongs there |
| `no_tests` | No test opens the app. Nobody has measured a screen then. Write one for each |
| `example_data` | `files` are examples, and the app that runs loads them. See 1 |
| `no_panel` | Nothing that runs draws `PerformancePanel`. See 4 |
| `not_measured` | The panel is there, and nobody has said what it shows. Step 2, then step 3, then this with `--measured` |
| `not_checked` | Something in the folder of the app, a library of it or NSH has changed since the last `clean`, or it never had one. `verify` until it is `clean`, then this again **as the very next thing:** a screenshot or a note put into the folder in between is a change as well |
| `busy` | The app is being checked just now. Wait for the answer of that `verify`, then this again |
| `not_checked` with `failing` | These steps of `verify` fail, also when they did so before you began and it was `clean` all the same (`earlier`). An app that does not build or does not pass its tests has never worked: put that right, `verify`, then this again |
| `not_checked` although `verify` was `clean` just now | Your lease is from an earlier version of this skill, which leaves no trace of its checks. `verify --phase before` for a new lease, `--phase after` with that one, then this again |
| `not_yet` | It is another step's turn, named in `stage` |

The other answers are explained in `references/layout.md`.

## What is still missing

An app may wait here for something that is not yours to make or to choose: a server, access to their system, a contract with who runs the AI. **Then it is not finished, and nobody is told that it is.** Leave it at this step. Say in one sentence what is missing, what the app does meanwhile and what it does not ("each computer counts its own stock until there is a server"), and what they have to decide. Do not rent, sign up for or set up anything by yourself. Everything that can be done without it is done all the same: the functions in `src/data` as the server will answer them, the waiting, the failing, the tests, and 2 to 4 above.

## When the person does without something

`stage --target <app> --to finished --without data --said "<their words>"`, or `panel`, or `data,panel`. Where the panel is there, `--measured` belongs to it as in step 4 of 5.

- `data`: the app is only there to be shown, and the examples are what it is about. No pages for search engines are made of it.
- `panel`: they do not want it measured, or it is an app for the terminal (`--target tui`), which has no such panel: then their words are those they asked for one with. Tell them that nobody has measured it.

As with every yes in here: **only what somebody has said, never your own opinion,** and never because it is late or the rest is done.
