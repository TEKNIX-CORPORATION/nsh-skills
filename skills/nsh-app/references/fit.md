# What is measured of a screen

The rules themselves are in the add-ons that `references/design.md` lists. This page says what `fit` looks at, what it finds and what its answers mean.

## What is measured

The step `fit` of `verify` runs the app's own tests once more at other window and text sizes, and looks at each screen they open after each of their steps. `fit --target <app>` does only that, for an app that is to be looked at and not changed; it takes up to a few minutes.

| Rule | Means |
|---|---|
| `text_cut` | A text is longer or higher than the box it is in, or runs out of the window. Text that shortens itself with "…" is fine |
| `out_of_window` | Something is outside the window, and nothing there scrolls |
| `out_of_box` | Something sticks out of its box at this size and does not at the usual one |
| `on_fold` | Something to press or to type into lies on the fold of a phone, with less than 44 points of it on either side. A wide button or a row across both halves is fine, and so is what scrolls sideways |
| `under_cutout` | Something to read or to press lies where a phone has its camera, its clock or a bar of its own. What scrolls through there, and grounds and pictures, are fine. `references/add-ons/edges.md` says what to do |
| `arrives_still` | **Only a reminder**, in the field `consider`: a screen, a list, a panel came up after a step of a test, and nothing seemed to move. See `references/add-ons/motion.md`. What turns or pulses while the app waits does not count. What comes up below the edge of the window is told as well: a higher window shows it |

Each finding names the part, by its `testID` or its words, the size, by how much, and the test it was seen in. `fixes` says what to do: change the layout, or, where a window should never be that small, `window.minSize` in `nsh.json`. There is no exception for these; do not take away the test that shows it.

**`arrives_still` is not one of them: it is a reminder and can be mistaken.** It never keeps an app from being `clean`, and it does not have to be put right, proved wrong or worked around. Read what `consider` lists, let come in what you wrote and forgot, and leave what moves already or is better still. Where the person wants nothing to move on a screen, `// nsh-app: allow arrives_still because <what they said>` on the line above a `test(…)` keeps that one test from bringing it up again; nobody has to write it.

- **Only what a test opens is measured.** A new screen gets a test that opens it with a list long enough and names as long as they come. Tests find things by role, label or `testID`, not by where they are, so that they get through at every size.
- **What was in view before the work and now lies wholly outside** at the usual size is told as `out_of_window`. A drawer that waits outside is no mistake as long as a test opens it.
- **A test that resizes the window itself** (`setViewport`) is measured at that size as well. A fold that a test sets itself (`reservedRegions`) counts only there; what the app does with it is for that test to check.
- **An app for several desktops** is measured at every size on the first of them, and at the usual one, the smallest one and with text at 150 % on the others (`1280x800 on windows`), as each may have parts of its own.
- **The real network is never used**, not even where a test asks for it (`network: "live"`): it is the app without a connection that is measured then.
- **It sees frames, not pictures.** Colours, things on top of each other, what lies behind a keyboard, and whether it looks right are for the screenshot.

`verify` and `fit` say in the field `fit`, or in `seen`, what was looked at: the `sizes`; those `left` out because the app has many tests or because nothing could be opened there, such as a fold with an older NSH; how many `screens` and `tests`; whether somebody could see what moves (`motion`, below); how many tests `stopped` early at another size; the files that could not be run at all (`not_run`); and how many screens a test opens for another platform (`for_others`).

| `motion` | What it says |
|---|---|
| `seen` | Every test was followed to its end |
| `partly_seen` | In the files in `motion_missed` that was not so. A test counts when all of it could be followed: nothing is said of one that failed, in which two apps drew between two of its steps, or in which a step began before the one before it was over. Where it could not be told what an app drew in which step, nothing is said either of later tests that go on with the same app, as with `beforeAll`. Where a test ran out of time, the run of a file was cut short, or what the toolchain printed does not fit together, nothing is said of that whole file. In a test of yours, `await` each step before the next one: `press`, then `waitFor` |
| `not_seen` | None was: this machine is no Mac, so nothing could keep such a run from writing in the app; the toolchain prints it in another way; or no time was left |
| `not_compared` | Nobody could see it before the work. What stands still now may have done so then, and is not held against you |

`motion_not_compared` counts what stands still and could not be held against the work for that reason. "No test had shown it when the work began" at the end of a reminder means that it may be older than your work. Whatever `motion` says, it does not keep an app from being `clean`. Where it is not `seen`, look at the motion of what you changed yourself.

That a test stops early at another size is common and no error of the app, but **what it would have opened after that has not been measured there**, a list that opens on a press least of all. `stopped_at` names the reasons that stopped most tests, how many `tests` each stopped and at which `sizes` they were begun; a test that resizes the window itself may have been at another one by then. Mostly the test presses something that is not there at that size, such as `id:nav-log` where a tab bar has taken the place of the sidebar. For a screen you have worked on, let the test take the way that size has, `await app.press(app.count("id:tab-log") > 0 ? "id:tab-log" : "id:nav-log")`, in a helper where several tests go there. Then run `fit` again.

What became of the step stands in `steps`, or in `fit` when you asked for that alone:

| Code | Do |
|---|---|
| `done` | Everything was measured, as far as the tests go |
| `no_tests`, `no_screens` | No test opens the app. `verify` can be `clean` all the same; say that nobody measured, and write a test for each screen you made. A new app cannot be approved or finished without one |
| `no_platform` | The app does not say what it is made for. See above |
| `unsupported` | This NSH or this machine cannot do it, or `.nsh` in the app is a link that leads elsewhere. Say so, and make the window narrow in a screenshot instead |
| `too_large`, `timeout`, `failed`, `denied` | It was not done, or not to its end. `too_large` is also a single test file that opens thousands of screens: split it. With `denied` a tool wanted to write where only looking at an app does not allow it, such as a `target` folder that is a link. `verify` is not `clean` then. Run `verify --only test` to see whether the tests run at all, then the same command again, once; after that say so |

## Answers of `fit --target <app>`

| `code` | Do |
|---|---|
| `found` | `found` lists what does not hold, with `fixes`. Say the worst with the size it breaks at |
| `nothing_found` | Say so, and how many screens and sizes that is about. `consider` may come with either: reminders, as above |
| `partly_looked` | The field `fit` says why, in the table above |
| `running` | The same command again: it picks up the answer |
| `changed_meanwhile` | Somebody works on the app. The same command again, once |
