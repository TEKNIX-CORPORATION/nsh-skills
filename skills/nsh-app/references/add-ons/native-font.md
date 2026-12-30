# The system's own typeface

Every text of the app is set in the typeface of the system it runs on: San Francisco on a Mac and an iPhone, Roboto on Android, Segoe on Windows. It is there at once, has every letter of every language, follows the size people have set, and makes the app look as if it belonged on the machine. NSH uses it by itself, so there is **nothing to do but to leave it alone**.

- **No typeface in the theme, none in a style, no font file in the app** (`own_font`). That goes for a font a design brings along as well: take its colours and leave its letters.
- `font-mono` is the system's as well. It is for code, identifiers and keys on the keyboard. Figures that stand below each other need no other typeface: `tabular-nums` puts them into columns.
- **Rank comes from size, weight, colour and room, in this order.** Three sizes and two weights carry a whole screen: the kit's `Title`, `Heading`, `Body`, `Label`, `Caption` and `Figure`. If a screen needs more than that to be understood, it shows too much.
- A text that is read is never smaller than the system's own for that place, and grows with the setting: `references/add-ons/room.md`.
- No lines in capitals and no wide letter spacing: Vietnamese loses its marks in it, and everybody reads it slower.
- A component from a library that brings a typeface of its own is the wrong one, or loses it: give it `font-sans`.

**When the person insists on a typeface**, such as the one of their brand, they have it. Say in one sentence what it costs: the files go along with the app, and have to hold every letter of its languages. Then write what they said into `design.json` beside `nsh.json`, `"own_font": "<their words>"`; an app that has no such file gets one with `{ "own_font": "<their words>" }` and nothing else. Or say it above the one place where it is used: `nsh-app: allow own_font because <their words>`. A logo is a picture and no text.
