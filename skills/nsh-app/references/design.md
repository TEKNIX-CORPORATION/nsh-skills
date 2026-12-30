# How a screen has to behave

Read this before you design, change or judge a screen, together with the page of each platform the app is made for. The rules are those of the official `nsh-design-guides`; the headings named in quotation marks are found there. This page says what of them is checked here, and what the guide leaves open. It says nothing about taste: when another skill decides how the app looks, all of this still holds.

## What the app is made for

`start` names it in `app.platforms`, and gives the page of each in `app.pages`. Read those, and none of the others:

| `app.platforms` | Page |
|---|---|
| `desktop` | `references/platforms/desktop.md` |
| `ios` | `references/platforms/ios.md` |
| `android` | `references/platforms/android.md` |
| `web` | `references/platforms/web.md` |
| `watch` | `references/platforms/watch.md` |

It comes from `nsh.json`: a `window` with nothing else means the desktops, and otherwise the keys `macos`, `windows`, `linux`, `ios`, `android` and `web` count. `watch` stands there instead of `android` when the manifest says that the app is for one, which its page explains. When the list is empty, as it is before a new app has its `nsh.json`, go by what the person asked for and by the `platform` its tests open it with, and ask once when neither says. When the work changes the app, write the key into `nsh.json` then; an empty one will do (`"ios": {}`). When you only look, leave the file as it is and say that it does not tell.

## Before the code

Write these down for each screen you make or change much, in `ui-map.md` beside `nsh.json`:

| Screen | Waiting | Failed | Nothing there | What moves, and with less motion | Narrow, or with large text |
|---|---|---|---|---|---|
| Orders | skeleton of five rows | message and a retry, old rows stay | "No orders yet" and a button | new row rises 8 pt, `base`; at once | filters wrap; below 1024 items: number, customer, total, status |

"None" is an answer, a gap is not. The guide wants more on motion for a whole screen: "Motion inventory (required)".

## A look from somewhere else

The person named a skill, a site or a design for the look. Choose with it the way it says, look at its picture where there is one, and tell the person in one sentence which design it is. Most are made for web pages: take the look, and leave the page.

| Take | Put it into |
|---|---|
| Colours | The app's theme (`"theme"` in `nsh.json`), each for light and for dark. When the design has only one of the two, make the other to match; leave it out only when the person wants one alone |
| Typefaces, weights, sizes | The theme. The files go along with the app, and have every letter of the language it speaks |
| Corners, lines, shadows, glass, spacing | The theme, and the shared blocks for what it cannot say |
| How things move | The app's motion file: its times and curves |
| The one thing people remember it for | One place in the app, such as the figure at the top of the first screen, or an empty screen |

**Leave out** the hero, sections below one another, effects tied to scrolling, its texts, names and pictures. Leave out as well how it says to build and to check: HTML, scripts from the web, its own screenshots and its file structure. What a screen holds, and in what order, comes from what people do there.

Set the theme before the first screen. Ready-made components take their look from it, so that is seldom a reason to write one yourself; where it is, `references/catalog.md` says which line stands above it. Then make one screen, look at its screenshot beside the picture of the design, and go on with the others once the two belong together. What NSH cannot draw is made simpler, and you say so. Everything below holds for that look too: where the two disagree on what can be read, reached or used, this page wins.

## Light and dark

- An app follows the system unless `"appearance"` in `nsh.json` says otherwise. One that follows the system and has a settings screen gets the kit's `ThemePicker` there, and calls `keepAppearance()` once when it starts so that the choice holds. One that has settled on `light` or `dark` offers no choice.
- Each colour of the theme has a value for light and one for dark (`one_sided_color`). Without the second, both use the same.
- Text needs 4.5 to 1 against what it lies on, large text and signs 3 to 1. The audit finds pairs of the theme below 3 to 1 (`unreadable_pair`); between 3 and 4.5 it is yours to see.
- Look at both in a screenshot. Pictures, shadows, charts and hairlines are what goes wrong there, and nothing here checks them.

## Waiting, failing, nothing there

- What comes from a `resource` is drawn with the kit's `DataState`: a skeleton in the shape of what is to come, a message with a retry, a word for an empty list, and the data. While it loads again the old data stays. Where it fills the rest of a screen give it `class="min-h-0 flex-1"`: a list scrolls in there, and so does a message that is higher than the window. Where you draw it yourself, read `loading()` and `error()` where it is shown (`load_without_states`).
- What is there at once gets no spinner.
- A button that starts something shows that it runs, and cannot be pressed a second time until it is done.
- An error says what did not work and what to do about it, in the person's language. The text of an exception belongs in the log.

## Motion

- Times come from the app's motion file; the kit's is `motion.ts`. In code write `ms("base")`. A class cannot name one, so use a number the file has, such as `duration-240` (`raw_duration`).
- Whoever has asked the system for less motion gets the same change at once. `createMotion` sees to that by itself. Classes, `timing`, `spring`, `keyframes` and `LayoutAnimation` do not (`still_moves`): write `motion-reduce:transition-none` into the same class string, `motion-safe:` before `animate-…`, or ask `reduceMotion()` in the same function. The kit's `PRESS` is a whole class string for a thing that is pressed, and `ms()` is 0 for these people.
- Move with opacity and transform, not with width and height. A thing that says "still running", such as a spinner, may go on.

## When there is less room

A window is narrower than on your screen because somebody made it so, has a small display, or has zoomed it; and text is larger because somebody needs it so.

- **Nothing gives way by itself:** `flexShrink` is 0. In a row, what may become shorter gets `min-w-0 shrink` or `min-w-0 flex-1`; the text in it gets `truncate` or `line-clamp-2` where it must stay in its lines, and wraps otherwise.
- **A row of buttons, chips or filters** gets `flex-wrap`, or turns into a menu below some width (`md:`).
- **A box with text in it** has a least height (`min-h-11`), never a fixed one.
- **A fixed width** is `w-full max-w-[420px]`, not `w-[420px]` (`too_wide`).
- **Above a text size of 130 %** a label and its value go below each other: `fontScale() > 1.3`.
- **Decide what scrolls** when there is more than fits: the list or the text, not the whole window.
- What goes away when it is narrow is to be found somewhere else, such as in a menu. What goes first: the guide, "Responsive windows".

## Every kind of screen

People open the app on what they have: a phone that folds, the small screen on the outside of one that flips, a tablet, a screen that stands upright in a shop. Nobody asks which one it is.

- **Decide by the room there is, never by the device.** `windowSize()`, `md:` and `lg:` know the width; ask for the height as well (`windowSize().height`). A name, a brand or "is it a tablet" is wrong with the next model.
- **Little height is as common as little width:** a phone on its side, the outside of one that flips, half of one that is folded. There the title gets smaller or scrolls away, one bar stays and not two, and what a dialog holds scrolls between its title and its buttons.
- **The size changes while somebody works:** a phone is opened, closed or turned, or shares its screen with another app. What was typed, chosen, opened and scrolled to is still there afterwards. Keep it above the place where the layout splits, for each branch of a condition begins empty. Write one test for the screen where people type most: type, `app.setViewport(…)` to the other size, and the text is still there.
- **A very large screen is no reason to stretch:** a line of text stays readable, a form stays as wide as its fields need, and a button does not grow with the window.
- **A fold** is told by `reservedRegions()`, where the system tells it at all: nothing to press or to type into lies on it (`on_fold`).

| Device | Measured at | Read |
|---|---|---|
| A phone that folds like a book | its outside like a phone, its inside like a small tablet; an iPhone half open | `references/platforms/ios.md`, `references/platforms/android.md` |
| One that flips | its outside, 360x374; open it is a phone | `references/platforms/android.md` |
| A watch | 192x192 and 227x227, once `nsh.json` says that the app is for one | `references/platforms/watch.md` |
| A kiosk, a refrigerator, a screen on a wall | 1080x1920, on Android, the web and a computer | `references/devices.md` |
| A television, the screen of a car, an Apple Watch | not at all | `references/devices.md` says what can be done |

## Records: a table, or items

Records that all have the same fields, such as orders, users or payments, are shown in one of two forms. This holds in every app, on every platform.

| Room | Form |
|---|---|
| The window is at least 1024 wide **and** every column has the width it needs | A table |
| Anything less | Items: a short summary each, and a press opens a popup with the whole record |

- **A table that has to be scrolled sideways, or cuts its cells to get in, does not fit.** It would still work, and looks bad: show items. So does a small table below 1024, although `fit` has nothing to say against it.
- **What counts is the room the table has.** `lg:` knows the window and neither the sidebar beside the table nor the size of the text. Add up the least widths of the columns, times `fontScale()`, and hold that against the width that `onLayout` gives for the place, beside `windowSize().width >= 1024`. An iPad on its side gets a table, upright it gets items: never go by the device.
- **An item is a summary and no squeezed row:** what the record is called, and the two or three fields people choose by, such as an amount, a state, a date. Two or three lines. It shows that it can be pressed, and the keyboard reaches it.
- **The popup has all that the row of the table has:** every column with its title, in the same order, in full length, and every action of the row. It is a `Dialog` in the middle, scrolls when it is higher than the window, and closes by Escape, back and a press outside. On a phone, too: the second page that the guide has there is for master and detail. A field that is too long or too seldom needed for a column may stand in the popup alone; then the rows of the table open it, too.
- **One list of columns makes all three:** title, how a value is drawn, least width, whether it is in the summary. A field that is added later is then missing nowhere.
- **What the head of the table does is there without it:** sorting and filters stand above the items. Sorting, filters, the selection and an open popup stay as they are when the window changes the form.
- **It is one shared block, `Records`.** Ask the catalog for it by this name first, and for a `DataTable` to build it with. Written once, it is kept for the next app.
- **Its tests** open the screen at 1280 and at 390 wide; the second presses an item and finds every field in the popup.

Messages, feeds, files with pictures and settings are no such records: they are lists at every width. The guide, "Designing data-heavy interfaces", says which is which.

## What is measured

The step `fit` of `verify` runs the app's own tests once more at other window and text sizes, and looks at each screen they open after each of their steps. `fit --target <app>` does only that, for an app that is to be looked at and not changed; it takes up to a few minutes.

| Rule | Means |
|---|---|
| `text_cut` | A text is longer or higher than the box it is in, or runs out of the window. Text that shortens itself with "…" is fine |
| `out_of_window` | Something is outside the window, and nothing there scrolls |
| `out_of_box` | Something sticks out of its box at this size and does not at the usual one |
| `on_fold` | Something to press or to type into lies on the fold of a phone, with less than 44 points of it on either side. A wide button or a row across both halves is fine, and so is what scrolls sideways |

Each finding names the part, by its `testID` or its words, the size, by how much, and the test it was seen in. `fixes` says what to do. There is no exception for these. Change the layout, or, where a window should never be that small, `window.minSize` in `nsh.json`; do not take away the test that shows it.

- **Only what a test opens is measured.** A new screen gets a test that opens it with a list long enough and names as long as they come. Tests find things by role, label or `testID`, not by where they are, so that they get through at every size.
- **What was in view before the work and now lies wholly outside** at the usual size is told as `out_of_window`. A drawer that waits outside is no mistake as long as a test opens it.
- **A test that resizes the window itself** (`setViewport`) is measured at that size as well. A fold that a test sets itself (`reservedRegions`) counts only there; what the app does with it is for that test to check.
- **An app for several desktops** is measured at every size on the first of them, and at the usual one, the smallest one and with text at 150 % on the others (`1280x800 on windows`), as each may have parts of its own.
- **The real network is never used**, not even where a test asks for it (`network: "live"`): it is the app without a connection that is measured then.
- **It sees frames, not pictures.** Colours, things on top of each other, what lies under a notch or behind a keyboard, and whether it looks right are for the screenshot.

`verify` and `fit` say in the field `fit`, or in `seen`, what was looked at: the `sizes`; those `left` out because the app has many tests or because nothing could be opened there, such as a fold with an older NSH; how many `screens` and `tests`; how many tests `stopped` early at another size; the files that could not be run at all (`not_run`); and how many screens a test opens for another platform (`for_others`).

That a test stops early at another size is common and no error of the app, but **what it would have opened after that has not been measured there**, a list that opens on a press least of all. `stopped_at` names the reasons that stopped most tests, how many `tests` each stopped and at which `sizes` they were begun; a test that resizes the window itself may have been at another one by then. Mostly the test presses something that is not there at that size, such as `id:nav-log` where a tab bar has taken the place of the sidebar. For a screen you have worked on, let the test take the way that size has, `await app.press(app.count("id:tab-log") > 0 ? "id:tab-log" : "id:nav-log")`, in a helper where several tests go there. Then run `fit` again.

What became of the step stands in `steps`, or in `fit` when you asked for that alone:

| Code | Do |
|---|---|
| `done` | Everything was measured, as far as the tests go |
| `no_tests`, `no_screens` | No test opens the app. `verify` can be `clean` all the same; say that nobody measured, and write a test for each screen you made |
| `no_platform` | The app does not say what it is made for. See above |
| `unsupported` | This NSH or this machine cannot do it, or `.nsh` in the app is a link that leads elsewhere. Say so, and make the window narrow in a screenshot instead |
| `too_large`, `timeout`, `failed`, `denied` | It was not done, or not to its end. `too_large` is also a single test file that opens thousands of screens: split it. With `denied` a tool wanted to write where only looking at an app does not allow it, such as a `target` folder that is a link. `verify` is not `clean` then. Run `verify --only test` to see whether the tests run at all, then the same command again, once; after that say so |

## Answers of `fit --target <app>`

| `code` | Do |
|---|---|
| `found` | `found` lists what does not hold, with `fixes`. Say the worst with the size it breaks at |
| `nothing_found` | Say so, and how many screens and sizes that is about |
| `partly_looked` | The field `fit` says why, in the table above |
| `running` | The same command again: it picks up the answer |
| `changed_meanwhile` | Somebody works on the app. The same command again, once |
