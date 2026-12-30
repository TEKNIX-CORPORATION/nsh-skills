# iOS and iPadOS

Only what is different there; the rest is in `references/design.md`. In the guide read "Design for the platforms the app targets" and "Internationalization and platform fit", and for the code https://nsh.dev/docs/forms-and-keyboard.md and https://nsh.dev/docs/device-and-environment.md. **Not tried on a real app yet:** this page is from the official ones. Say so when a finding here decides something.

## Sizes it is measured at

| Points | Text | What it stands for |
|---|---|---|
| 393x852 | 100 % | an iPhone of today |
| 375x667 | 100 % | the smallest iPhone still sold or kept |
| 393x852 | 200 % | text at a size for weak eyes |
| 320x568 | 100 % | that small iPhone with Display Zoom on; it leaves most others 320 wide, too |
| 951x669 | 100 % | the inside of an iPhone that folds, half open |
| 375x667 | 135 % | a small phone with the largest usual text |
| 852x393 | 100 % | a phone on its side |
| 466x678 | 100 % | the outside of an iPhone that folds |
| 820x1180 | 100 % | an iPad |

## Edges

- The app draws under the notch and the line at the bottom. Keep what is read or pressed out of there: `pt-[env(safe-area-inset-top)]`, `pb-[env(safe-area-inset-bottom)]`, and on its side also left and right. A list scrolls under the edge and has the room as padding of its content.
- `fit` gives the app these insets and tells what is read or pressed and lies in them (`under_cutout`). `references/add-ons/edges.md` has the rules for all four edges.

## One that folds

- Its inside is wide and low, 951x669; its outside is a phone, 466x678. Each turns into the other while the app runs, and nothing typed is lost.
- Half open, the fold is a region of its own: `reservedRegions()` has one with `kind: "division"`, with the room that a finger needs around it. Put the parts of a row on its two sides, or move the group to one of them, and keep the rest of the layout as it is, so that nothing jumps while the phone is opened. Without such a region there is no fold to care about.
- `fit` measures with that fold, and tells what is pressed or typed into and lies on it (`on_fold`). It knows a control by its `role`, so what is pressed has one. A long text that runs across it is yours to see in a screenshot.
- The insets need not be the same on both sides, for a camera may lie on one. Ask for left and right each on its own (`pl-[env(safe-area-inset-left)]`, `pr-[env(safe-area-inset-right)]`).

## Going back

- Pages go through `NavStack` and `NavPage` with a `title`: the system draws the header, the back button and the swipe from the left edge.
- Nothing of your own starts a sideways drag at the left edge.
- What would lose something typed asks first.

## Text

- Dynamic Type goes from small to more than twice the size. Rows with a label and a value go below each other above 130 %.
- A large title may stop growing: `maxFontSizeMultiplier={1.4}`. Text that is read never does.

## Fingers

- What can be pressed is at least 44 by 44 points; `hitSlop` adds to what is drawn smaller. Look at ready-made controls, too: many are sized for a pointer.
- There is no pointer: nothing appears by hovering, and no tooltip says what a sign means.
- A held finger or a swipe is a second way to an action, never the only one.

## The keyboard covers half the screen

- Fields in a `Scroll` are brought into view by themselves. Give the `Scroll` `keyboardShouldPersistTaps="handled"`, or the first press on a button only closes the keyboard.
- A bar at the bottom rides on it: `pb-[env(keyboard-inset-height)]` on the page.
- Say what is typed (`keyboardType`, `autoComplete`), and let Return go to the next field.

## The system's own

Questions go through `AlertDialog`, choices and menus become sheets by themselves when they are made with `nsh/base`. The colour of the status bar belongs to the page (`statusBar`): a dark picture at the top needs a light one.
