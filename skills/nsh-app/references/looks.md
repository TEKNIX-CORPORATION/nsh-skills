# Ready-made looks

Read this in a new app, after its screens are listed and before the first one is written. A look is a folder: a theme for light and for dark, typefaces, a rhythm, and blocks that are drawn for one another. It is copied into the app once, and is the app's own from then on.

**None of them is used** where the person has named a skill, a site or a design: everything that can be seen follows that one, as "A look from somewhere else" in `references/design.md` says. Where none of them fits, begin with the kit alone, say so in one sentence, and go on with "Make it this app's" below. Colours or a typeface the person has named go into either.

## 1. Choose

| Look | For | What people remember | Read |
|---|---|---|---|
| Harbor | Things that are under way: trips, orders, deliveries, a warehouse, a fleet | A sea chart with land, depths and a ship on its way; each state is a signal flag that is hauled down and up | `assets/looks/harbor/LOOK.md` |

Go by what people do in the app, not by its trade. Look at `light.jpg` and `dark.jpg` beside the `LOOK.md` of the two that fit best, take one, and tell the person in one sentence which one and why. Where you know of another app of theirs that has the one you would take, take the other. The language of the app decides nothing: letters that a typeface does not have come from the system, in the right weight.

## 2. Bring it in

One session does all of this in one go. Another one that works on the same app waits until that is done, reads the app again, and copies and connects nothing.

1. Run `kit --target <app>` and install the library it names. The `place` in its answer is `<place>` below, such as `src/ui`.
2. See how far the app is. `<place>/look.new` is what is left of a copy that was cut short: delete it first. **Which look an app has is said in the first line of `<place>/look/shell.tsx`**, whatever you have chosen above:

   | `<place>/look` | `"theme"` or `"tailwind"` in `nsh.json` | It is | Do |
   |---|---|---|---|
   | not there | neither | a new app | go on with 3 |
   | not there | one of them | an app with a look of its own | stop, and work with what it has |
   | a folder, and `shell.tsx` in it begins with `// From the look "…" of nsh-app` | neither, or `<place>/look/theme.json` | a look that is all there and may not be connected yet | go on with 4, with the look that this line names |
   | the same | something else | an app that has gone its own way | stop, and leave it as it is |
   | anything else: a file, a link, a folder without that line, `Look` | whatever it says | the app's own | stop, and work with the kit as it is |

3. Copy the folder beside the blocks of the kit, first under another name, so that `look` is there only when all of it is. `<look>` is the folder of its `LOOK.md`. On macOS and Linux:

   ```sh
   cp -R "<look>/look" "<place>/look.new" && mv "<place>/look.new" "<place>/look"
   ```

   On Windows, in PowerShell:

   ```powershell
   Copy-Item -Recurse "<look>\look" "<place>\look.new"; if ($?) { Rename-Item "<place>\look.new" look }
   ```

4. Connect it in three places, each only where that is still missing:
   - **The theme:** `"theme": "<place>/look/theme.json"` in `nsh.json`.
   - **The typefaces:** `import "./<place>/look/fonts";` as the first line of the app's entry, seen from there. Leave it out in an app that is written for the most part in letters which the `LOOK.md` says are not in them, so that all of it is in one typeface.
   - **The rhythm:** `ARRIVE` in `<place>/motion.ts` gets the value from the `LOOK.md`, while it still has the one of the kit. It stays where it is and keeps its name.
5. `verify --target <app> --phase after --only check --lease <lease>`, and then the shared blocks and the screens.

When something goes wrong on the way, begin again with 2: it leads to what is still missing.

## 3. Build with it

Each look has the same files with the same blocks, and its `LOOK.md` shows a whole screen made of them:

| Import from | Block | It is |
|---|---|---|
| `<place>/look/shell` | `Shell` | the frame of every screen: `name` of the app, `places` (each an `id`, a `label` and an `icon`: the outline of a sign on a square of 24, as the `d` of an icon says it), `at` which of them, `onGo`, `title`, `back` (`label` and `onPress`) on a screen below another one, and one `action` |
| `<place>/look/row` | `Row`, `RowsWaiting` | one line of a list: `title`, `note`, `value`, `mark` (`state` and `label`, as below), `onPress`, `index`; and the list while it loads: `rows` |
| `<place>/look/mark` | `Mark` | a state as a sign: `state`, which is `idle`, `running`, `good`, `attention`, `broken` or `done`, and `label`, which is what the app calls it |
| `<place>/look/empty-art` | `EmptyArt` | the picture where there is nothing yet, for above the words and the button |
| `<place>/look/signature` | `Signature` | what people remember, once in the app: its props are in the `LOOK.md` |

- **All else comes from the kit and the catalog**, as `references/catalog.md` says. It wears the theme by itself. What these blocks do is not asked for there.
- **Give every state its own words** in `label`. The six are the same in each look, so a list of the app's own words for them is written once.
- **A shared block that is drawn with the look stays in this app.** `verify` does not put it into the catalog, and does not ask why. One that takes only from the kit goes to other apps as always.
- **Change the look freely.** No newer version of this skill touches it. Keep the first line of each file: `verify` knows the look by it.

## 4. Make it this app's

A look is where an app begins and no uniform, and neither is the kit without one. Change what this app needs otherwise without asking, and say in one sentence what that was:

- **Navigation** goes by how many places there are and how often people change between them: at the side, along the bottom, above the content, or none where there is one screen. With the kit alone, do not leave a library's as it comes: give it the corners of the buttons, a sign that is filled in where people are, and a mark that goes along when they change places.
- **Buttons and fields:** height, corners and weight are in `SHAPE` in `<place>/primitives.tsx`, and all of the kit follows.
- **A colour of its own:** the one the business has, or one that belongs to what the app is about. Black, white and grey are what every app has that nobody has thought about.
- **The first screen** begins with what people come for, large. Where the signature of a look does not say that of this app, draw another one in its manner, or put a picture there.
- **How much there is on a screen:** closer where people work with it all day, wider where they look in now and then.

What stays: a value for light and one for dark, contrast, the names and props of the blocks, everything `references/design.md` checks, and what a `LOOK.md` lists under "Not in this look", unless the person asks for it.
