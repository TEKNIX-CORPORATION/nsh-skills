# Desktop: macOS, Windows, Linux

Only what is different there; the rest is in `references/design.md`. In the guide read "Responsive windows", "Pointer conventions" and "Finishing checklist"; the three systems have pages of their own at https://nsh.dev/docs/macos.md, https://nsh.dev/docs/windows.md and https://nsh.dev/docs/linux.md. Tried on a real app on macOS. What is said here about Windows and Linux is from their pages.

## Sizes it is measured at

| Points | Text | What it stands for |
|---|---|---|
| `defaultSize` | 100 % | the size the window opens at |
| `minSize` | 100 % | the smallest the window can be made |
| `defaultSize` | 150 % | text at 150 %, a setting of Windows, of Linux or of the app itself |
| `defaultSize` / 1.5 | 100 % | the usual window where the display is zoomed to 150 % |
| `minSize` | 150 % | the smallest window with text at 150 % |
| `defaultSize` | 125 % | the same setting at 125 % |
| 1092x566 | 100 % | a 1366 by 768 laptop zoomed to 125 %, less the bars |
| 640x672 | 100 % | half of a Full HD screen zoomed to 150 % |
| 1080x1920 | 100 % | a screen that stands upright: a kiosk, a panel on a wall |

`defaultSize` and `minSize` are those of `window` in `nsh.json`, and no size is smaller than `minSize`. Without them it is 1280x800 and 480x360: set both, so that what is measured is your window.

## Zoom and text size are two things

- **A display zoomed to 125 or 150 %** makes nothing larger inside the app. The same window has fewer points: 1180 by 780 becomes 787 by 520. So it is the narrow window that has to work, on every system.
- **Text size** makes only the text larger. Windows has a setting for it (up to 225 %), and Linux scales text as well. On macOS `fontScale()` is always 1, unless the app offers a size itself with `setFontScale`, keeps the choice, and sets it again at each start. In an app for the Mac alone that offers none, what only breaks with large text is no mistake anybody meets today; it does tell where a longer word or another language will break.
- **`minSize` has to fit on a small display that is zoomed.** A 1366 by 768 laptop at 125 % has about 1092 by 566 points left for a window. A least size above that cannot be shown whole there.

## The window

- Say at which width what goes: the sidebar folds, labels beside icons go, a side panel becomes a sheet. Use `md:` and `lg:`, or `windowSize()`; what `platform` says never changes with the width.
- Buttons in a title bar of your own need the room that `titleBar()` gives: on the left for macOS, on the right for Windows and Linux. The bar gets `desktop={{ windowDrag: true }}`, what can be pressed in it `false`.
- A list that is open for a long time keeps its place when the window changes its size.

## Pointer and keyboard

- Everything that can be pressed answers the pointer, and what only shows under the pointer can also be reached another way: a menu, a right click, a key.
- Every action has a way by keyboard. Frequent ones get a shortcut with `keymap`, written with `mod`, which is Command on a Mac and Control elsewhere, and the shortcut is shown in the menu or the tooltip.
- The ring around what has the keyboard (`focus-visible:`) is not cut off by the box around it.
- Escape closes the topmost layer; the kit's `AppRoot` sees to that and to presses outside.

## What only one of them has

| | macOS | Windows | Linux |
|---|---|---|---|
| Commands of the app | The menu bar, set by the app with `Menu.setApplicationMenu`: Settings at Command and comma, Edit, View, Window, Help | The same menu in the window, only while the system's title bar shows | No menu bar: a button in the app |
| Closing the last window | An app that opens its own with `<Window>` goes on: answer `reopen` by showing one | Ends the app, unless `quitMode` says otherwise | As on Windows |
| Tab goes | through fields and all that can be pressed | from text field to text field | from field to field |
| Glass and blur | Yes; other material before macOS 26 | Window `backdrop`; blur not inside a `filter` | None: `backdropFilter` and `mixBlendMode` do not draw. Give the surface a colour that covers |

Where Tab does not reach a button, a shortcut or the arrow keys have to.

## In a screenshot

At the usual size and at the narrowest, each in light and dark. `verify` has measured both; look at what it cannot see: whether the most important thing is still the first one, and whether a scrollbar lies on top of something.
