# The edges of the screen

A screen is no clean rectangle. A notch, a Dynamic Island or a camera sits in it, its corners are round, a line at the bottom belongs to the system, and on a desktop the window's own buttons lie on the app's first row. **What is only ground reaches to the edge. What is read or pressed does not.**

| What takes room | Where | On its side |
|---|---|---|
| Notch, Dynamic Island, the status bar | the top, up to 59 points on an iPhone of today | left **and** right, up to 59 each |
| A camera in the display (Android) | the top, 24 and more | one side only |
| The home indicator, or Android's buttons | the bottom, 21 to 48 | the bottom, or one side |
| Round corners | all four | all four |
| The traffic lights of a Mac, the buttons of a window | the first row, where the title bar is hidden | |
| The keyboard | the lower half, as long as it is there | almost everything |
| The fold of a phone | across the middle: `references/add-ons/room.md` | |

## Rules

- **Never a number of your own, always the system's:** `pt-[env(safe-area-inset-top)]` and the same for `right`, `bottom`, `left`; with a gap of your own `pb-[calc(env(safe-area-inset-bottom)+16px)]`. In code `safeArea()`. The next phone has another number.
- **One place takes each edge, once.** The header takes the top, the tab bar or the bar with the leading button takes the bottom. If both the root and the header add it, there is an empty strip. Inside a `NavPage` the insets are those below its header, and inside a `Dialog` the dialog's: write the same classes, and they are right there.
- **The ground goes behind it.** The class with the inset stands on the box that has the colour, so that the colour fills the edge: no black or white strip above a coloured header.
- **A picture that fills the top** goes behind the status bar, and the text and buttons on it do not. Set the colour of the status bar to go with it (`statusBar` of the page), also when the picture changes.
- **A list scrolls through below the edge**, and its content has the inset as padding at both ends: the first row begins below the island, and the last can be scrolled above the home indicator. A `Scroll` takes the classes in `contentClass`. A `List` does nothing with `env()` there: give it `contentStyle={{ paddingTop: edges().top, paddingBottom: edges().bottom }}`, with `const edges = safeAreaInsets()`.
- **A button at the bottom stands above the home indicator, not on it.** A swipe up begins there, and a press goes astray.
- **On its side** a phone loses room on the left and on the right. Rows get `pl-[env(safe-area-inset-left)]` and `pr-[env(safe-area-inset-right)]`; their ground still goes from edge to edge.
- **Nothing in the very corner.** What is 8 points from two edges is cut by the round corner on some phones. 16 is enough.
- **Do not draw the island**, neither a black pill nor something around it. The live display in it belongs to the system.
- **A title bar of your own** on a desktop leaves the room that `titleBar()` tells, `left` on a Mac and `right` on Windows and Linux, and its height comes from there too: "Choose a stable shell" in the official guide.
- **While somebody types** the button that sends rides on the keyboard, `pb-[env(keyboard-inset-height)]`. The larger of the two counts, not their sum: the home indicator is below the keyboard then.
- A dialog, a sheet and a toast have edges as well. A toast at the top begins below the island.

## What is measured

`fit` gives the app the insets of a phone, upright and on its side, and says what is read or pressed and lies under them (`under_cutout`). What scrolls through there on its way is fine, and what comes to rest there is not: the last row of a list is only measured where a test scrolls to its end. Of a phone on its side it cannot say where in a row the words of a text lie, so rows of nothing but text are yours to see. It knows no round corners, no colour of the status bar and no camera on one side alone: look at a screenshot for these, once upright and once on its side.
