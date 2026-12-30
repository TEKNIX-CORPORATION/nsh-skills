# Watches (Wear OS)

Only what is different there; the rest is in `references/design.md`. An app for a watch is an Android app: `references/platforms/android.md` says how that system goes back and what a finger needs. The rules below are Google's: https://developer.android.com/docs/quality-guidelines/wear-app-quality. **Not tried on a real app yet:** NSH runs on Android 8 and later, and nobody here has seen it on a watch. Say so before the work begins, and try the first screen on a watch or its emulator before you build the others.

**An Apple Watch is out of reach.** NSH builds nothing for watchOS. Say so at once, and do not offer an iPhone app in its place as if it were the same.

## How an app says that it is for a watch

```json
"android": { "application": ["<meta-data android:name=\"com.google.android.wearable.standalone\" android:value=\"true\"/>"] }
```

`"true"` when it works without a phone, `"false"` when it needs one. From then on it is measured at the sizes of a watch and at none of a phone. Write it into `nsh.json` itself: what only a library brings along reaches the build, and nobody here sees it.

- **An app for both is two apps**, each with an `nsh.json` and tests of its own, which share their blocks: what a watch shows is another app, and no smaller one. A test file that is a link to the other app's is not run; let each have its own, and import what they share.
- **The store** also wants `<uses-feature android:name="android.hardware.type.watch"/>`, for which `nsh.json` has no key. A library (`.aar`) can bring it. Say so when the app is meant for the store; `fit` and `verify` do not check it.

## Sizes it is measured at

| Points | Text | What it stands for |
|---|---|---|
| 227x227 | 100 % | a large round watch |
| 192x192 | 100 % | the smallest round watch |
| 192x192 | 124 % | that one with the largest text a watch has |

`fit` measures the square around the circle. What lies in its corners it takes for visible, and nobody sees it.

## Round

- **What does not scroll stays in the square inside the circle:** 15 % free on every side, 29 points at 192. Margins are shares of the width and no numbers, so that they grow with the watch.
- **What scrolls uses the whole width in the middle** and has 5 % at the sides. The first and the last item have a quarter of the height as room above and below, so that both can be brought to where the circle is wide.
- Nothing to press or read in a corner: no close button at the top right, no row of tabs at the bottom.
- Look at it round: put a screenshot of 192x192 under a circle, or run it on the emulator.

## What a screen holds

- One thing: a figure, a question with two answers, or a list. Below 225 points only what is needed; a second figure or a third button comes from there on.
- Black behind everything, with no light theme. `"appearance": "dark"`, and `#000000` as the background.
- Text to read is at least 12, anything else at least 10. Lines wrap: a word cut in half cannot be read at a glance.
- Everything to press is at least 48 by 48. That is a quarter of the smallest watch: two buttons beside each other, never three.

## How people use it

- A swipe from the left goes back, from almost every screen. Nothing of your own moves sideways, a carousel least of all.
- They look for a few seconds: what they came for is on the first screen, and what was begun is still there when the arm goes up again.
- Nobody types a password on it. Sign in on the phone.
- While somebody scrolls, a bar shows where they are.
