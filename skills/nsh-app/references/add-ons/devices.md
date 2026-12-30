# Kiosks, refrigerators and other screens on a wall

Read this when the person names such a device. Where the app runs decides what else holds: `references/platforms/android.md`, `web.md` or `desktop.md`. **Not tried on a real one yet.** Say so, and ask for the model: its system, its points and its zoom decide more than this page.

## How the app gets there

| Device | Way | Find out first |
|---|---|---|
| A kiosk, a panel on a wall | `android`, `windows`, `linux`, or `web` in a browser that shows only this page | Which system it has |
| A refrigerator or another appliance with a browser | `web` | Its browser: NSH needs Chrome 97 or later, or Safari 16.4. Its zoom: one that starts at 200 % shows 1080x1920 as 540x960 |
| A television, the screen of a car | An Android app can be put on some of them | Nothing here is about that: they are used with a remote control, or have rules of their own for what may be shown while driving. Say so |
| An Apple Watch, an Apple TV | None | NSH does not build for them |

Keeping people inside the app is the system's work and not the app's: lock task mode on Android, assigned access on Windows, the browser's own kiosk mode. Say who has to set it up.

## Upright and large

- 1080x1920 is measured on Android, on the web and on a computer; where an app is for several computers, on the first of them. One that is zoomed to 200 % has 540x960 points, and what holds on a phone holds there.
- It is as wide as a small laptop and far higher: `lg:` holds there, so a sidebar and a table have the least room of all.
- **Height is no reason to spread out.** What belongs together stays together; what is left over goes to the picture or to the list.
- **What is pressed lies where everybody reaches it**, also from a wheelchair: between 380 and 1220 mm above the floor. On a screen that begins at 900 mm this is its lower part. Pictures and titles go above.
- People stand an arm's length away or more. Begin with text from 20 points and with things to press of 64, 16 apart, and change that once somebody has stood in front of it. Put it into the theme, so that all blocks grow at once.

## Used by everybody

- **It begins anew by itself.** After a while without a touch, a minute to begin with, ask "Are you still there?", count down, then go back to the first screen. A film or a payment that runs is no idle time.
- **Nothing of the last person stays:** what was typed, the basket, the language, the size of the text, where a list was scrolled to. Clear them in one place, at the end as well as on the countdown, and write a test that types something, lets the time pass on its clock and finds the first screen empty.
- Nothing personal is written to the disk or to the log.
- One finger, one press. No dragging, pinching or holding as the only way, no swipe from an edge.
- No keyboard of the system where it can be avoided: choices instead of fields, and digits of your own for a number.
- The language and a larger text are chosen on the first screen.

## Always on

- It runs for weeks. Let every timer and listener go (`cleanup`), and go through the last case in `references/add-ons/performance.md`.
- The connection goes and comes back by itself: what is there stays, and it tries again without anybody pressing.
- A picture that stands still for days burns in. Let something move now and then on the screen it rests at, or make that dark.
- After a crash or a power cut it opens at the first screen, without a question.
