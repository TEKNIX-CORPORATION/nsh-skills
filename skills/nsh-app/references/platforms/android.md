# Android

Only what is different there; the rest is in `references/design.md`. In the guide read "Design for the platforms the app targets" and "Internationalization and platform fit", and for the code https://nsh.dev/docs/android.md and https://nsh.dev/docs/forms-and-keyboard.md. **Not tried on a real app yet:** this page is from the official ones. Say so when a finding here decides something.

## Sizes it is measured at

| Points | Text | What it stands for |
|---|---|---|
| 412x915 | 100 % | a common phone |
| 360x640 | 100 % | a small phone with three buttons below |
| 412x915 | 200 % | the largest text the system offers |
| 360x374 | 100 % | about the outside of a phone that flips |
| 320x569 | 100 % | that small phone with the largest display size; Android allows none narrower |
| 673x841 | 100 % | the inside of a phone that folds like a book |
| 360x640 | 130 % | a small phone with large text |
| 915x412 | 100 % | a phone on its side |
| 1080x1920 | 100 % | a screen that stands upright: a kiosk, a refrigerator |
| 800x1280 | 100 % | a tablet |

Screens come in every width between these, and one that folds changes it while the app runs. Decide by `windowSize()` or `md:`, never by the name of a device.

## One that folds, one that flips

- Opened like a book it is about 673x841, nearly a square: wide enough for a list with what is chosen in it below or in a sheet, too narrow for a table. Each model is a little different.
- The outside of one that flips is about 360x374. One thing at a time, and it scrolls: a title and a bar that both stay leave no room between them.
- **NSH does not tell where the fold is on Android:** `reservedRegions()` is empty there, so neither the app nor `fit` can know. Where an app is meant for such phones, look at it half open on an emulator of one that folds, and leave the middle of a wide screen free of buttons. Say that nobody has looked when nobody has.
- Opening and closing changes the size while the app runs. Nothing typed, chosen or scrolled to is lost.

## The system's back

- It closes what is on top, then goes back one page, then leaves the app. Dialogs, sheets and pages made with `nsh/base` do that by themselves. Whatever else covers the screen needs a `BackHandler`.
- The gesture comes from both edges. Nothing of your own starts a sideways drag there.

## Edges

- The app draws behind the bars above and below. The one below is about 24 points with gestures and 48 with three buttons: use `pb-[env(safe-area-inset-bottom)]`, no number.
- `fit` gives the app these insets and tells what is read or pressed and lies in them (`under_cutout`). `references/add-ons/edges.md` has the rules for all four edges.

## Text

The system's font size goes up to 200 %. Rows with a label and a value go below each other above 130 %; boxes around text have a least height.

## Fingers

- What can be pressed is at least 48 by 48 points; `hitSlop` adds to what is drawn smaller. Look at ready-made controls, too: many are sized for a pointer.
- Nothing appears by hovering, and a held finger is never the only way to an action.

## The keyboard

A focused field is scrolled clear of it by itself. Leave `windowSoftInputMode` as NSH sets it. A bar at the bottom rides on the keyboard with `pb-[env(keyboard-inset-height)]`.

## What does not draw everywhere

Before Android 12 there is no blur behind a surface: give it a colour that covers. Haptics and some system calls depend on the version; the tables in https://nsh.dev/docs/platforms.md say which.
