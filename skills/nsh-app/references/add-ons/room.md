# Every window, every screen, every size of text

A window is made narrow, a phone is folded or turned, text is made larger. The app is the same app in all of them.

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
| A kiosk, a refrigerator, a screen on a wall | 1080x1920, on Android, the web and a computer | `references/add-ons/devices.md` |
| A television, the screen of a car, an Apple Watch | not at all | `references/add-ons/devices.md` says what can be done |
