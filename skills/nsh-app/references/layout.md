# The layout, and the yes to it

The second step of a new app. The result is an app that runs, with all its screens, made of ready-made components, in neutral colours and the system's font. The person looks at it and says yes or what is wrong. Colours, pictures and a style come after that, and never change it.

Colour makes a layout look finished that is not. Without it everybody sees whether the right thing stands first.

## 1. From `product.md` to a screen

For each screen, before the code:

1. **Say the one question it answers**, in the words of somebody who uses it. "What do I have to pick next?" is one, "Warehouse overview" is none.
2. **Put the answer first**, at the size it deserves. What they look for first ("What follows for the screens") stands where the eye begins, and in reach of the hand they have free.
3. **Order the rest by how often it is needed.** What is needed once a month is not on this screen; it is behind one that leads there.
4. **Give it a form that fits the question**, as `references/add-ons/sections.md` says: a figure, a list, a table, steps.
5. **Choose the leading action**, one for the screen, as `references/add-ons/leading.md` says.
6. **Take words away until something is missing.** Then put the last one back.

Read these add-ons before the first screen: `sections`, `leading`, `menus`, `words`, `native-font`, `edges`, `room`, `waiting`, `records` where there are records, and `assistant` where `product.md` says that the app has AI: it needs a place in the layout. They are in `references/add-ons/`. The ones about light and dark and about pictures belong to the next step. Of motion only the column in `ui-map.md` is due now, and what the kit does by itself (`DataState`, `NavStack`, `Dialog`): its times and curves come with the theme.

**The shell differs as well.** "Choose a stable shell" in the official guide has six, from one single view to a workspace with a sidebar. A sidebar with a dashboard of four figures is what an app gets when nobody has thought about it.

## 2. Build it

`references/screens.md` says how several screens come out of one set of blocks, and `references/catalog.md` where these come from. In this step:

- **Every component is taken from the catalog.** What it does not have you write as `references/catalog.md` says, as plainly as the rest: this is no time for one that looks special.
- **No theme.** `nsh.json` has no colours yet (`theme_too_early`), and none is written into a screen. What NSH and the kit look like by themselves is meant: black, white, grey and one red.
- **A component that brings names of its own for colours** (`needs_setup`, `setup`, or `theme` after `catalog --take`) is used from the start all the same, for another one in its place later would be another layout. Until the theme comes, each of these names has a grey in `nsh.json`, such as `#71717a`, for light and for dark.
- **Real words and real sizes:** the longest name from "How much there is", as many rows as on a busy day, prices as they are written there. No "Lorem ipsum", no "Item 1", and nothing that names a person who exists.
- **The examples lie in `src/data/examples.ts` and nowhere else,** those the AI answers with as well. The screens do not load that file: they ask functions in `src/data/index.ts`, such as `orders()` and `saveOrder(order)`, which give a promise and hand out the examples for now. Later only these functions change, and the layout that was approved stays as it is. Written into the screens, the examples are found by nobody.
- **A test for each screen that opens it,** written together with it. No yes is written down for an app that has none (`no_tests`).
- Every state from `ui-map.md`: waiting, failed, nothing there.
- `verify --phase after --lease <lease>` until it is `clean`, as always.

## 3. Show it

Take a screenshot of each screen at its usual size and at the narrowest one, in light. **Look at every one yourself first**, for five seconds each:

- What is this screen for? Whoever does not know from the picture alone needs another layout, not a line that explains it.
- Which button would you press? If you see two, one of them is too loud.
- Which words could go without anybody missing them?
- Put the screens beside those of another app you have made. If only the words differ, `product.md` has not been used.

Then show the person the pictures, with one line for each screen: what stands first there, and why, from `product.md`. Say which guesses it stands on. Ask whether the layout is right, and **stop**. Change nothing while you wait: the yes is about these pictures. Where something has changed all the same, by you or by somebody else, show it again before you write the yes down. Do not begin with a theme, and do not make one "just to show".

| They say | Do |
|---|---|
| Yes, in whatever words | `stage --target <app> --to approved --said "<their words>"`, then `references/theme.md` |
| "Do it all, do not ask me" already at the beginning | That is a yes, with these words. Show the pictures all the same, and go on |
| What should be otherwise | Change it, show the screens it is about once more, ask again |
| Nothing, for nobody is there | Leave it here: a neutral app that works is a result. Say that the layout waits for a yes, and that the theme comes after it |

`--said` has what they wrote, letter by letter, or the first sentence of it. **Never one that nobody said**, and never your own opinion of the layout: the next agent goes by it.

## 4. When it changes later

- **During the theme** the layout stays as it was approved. `layout_moved` says which screen does not. Take the change back; or, when the person wants it otherwise now, run `stage --target <app> --to layout`, change it, and ask again. The theme stays where it is meanwhile.
- **After the theme** new screens and changes go their usual way, and nobody asks for a yes to each. What real data needs, such as a way to take in a file, is added as `references/finish.md` says, and shown to the person.
- **When the app is to be for something else,** or laid out anew, begin with `product.md`, then `stage --target <app> --to layout`. It goes through the later steps once more, its end as well.

| `stage` says | Do |
|---|---|
| `approved` | Go on with `references/theme.md` |
| `layout_moved` | A theme is being put on, and `screens` no longer show what the person said yes to. Run `--to layout` first, and ask them about the change |
| `no_answer` | `--said` is missing or says nothing. Without their yes there is none |
| `private_in_answer` | There is an address, a number or a key in it. Leave that part out |
| `no_screens` | There is nothing to say yes to yet. Where all of the screens are written in Rust there never will be: these steps read screens in TSX. Do first what `references/ship.md` says, for nothing sends you there later. Delete `design.json` after that, go on as with an app that is there, and tell the person that nothing compares its layout |
| `no_tests` | No test opens the app, so nobody has measured these screens at other sizes. Write one for each, run `verify` until it is `clean`, and then the same command with the same words. Where something moved for it, show it again first |
| `not_yet` | It is another step's turn, named in `stage` |
| `no_context`, `private_in_context` | Said by `--to layout`: `product.md` lacks something, or has something in it that must not be there. `references/context.md` |
| `unread_file` | `files` cannot be read, so nobody knows what is in them. `verify --only audit` says more |
| `changed_meanwhile`, `busy` | Somebody works on the app, or on this very step. The same command again, once |
| `not_an_app` | `--target` is not the folder of the app itself, the one `nsh.json` lies in. Not a folder in it, nor one around it |
| `repair_open`, `fix_manifest`, `state_unwritable`, `bad_request` | As for the same words from `start` and `verify` in `GUIDE.md` |
| `bad_design_file` | `design.json` cannot be used, and `field` says where. Mend it, or take it away and begin with `--to layout` |
| `offline`, `timeout` | What reads the code has to be fetched once on this machine, and could not be. The same command again when there is a connection |
| `denied`, `outside`, `failed`, `unsupported`, `too_large` | `design.json` could not be written, or the app not be read. With `denied` ask for permission; with `outside` it is a link that leads out of the app. Say what it was when it does not go away |
