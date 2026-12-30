# Several screens from one set of blocks

Read this when the work covers two screens or more, or a new app. For a change inside one screen, only "Where things go" applies. A new app comes here from `references/layout.md`: its screens are built in neutral colours, and steps 1 to 6 are done before the person is shown any of them.

## Steps

Work through them in order. Each one has a result the next one needs.

1. **Take stock.** List every screen with its states (empty, loading, error, filled), and every element on it. Count on how many screens each element appears. Which screens there are, and what stands first on each, comes from `product.md`. Write the list to `ui-map.md` beside `nsh.json`, in the table below, and under it the one from `references/design.md`: what each screen shows while it waits, when that failed and when there is nothing, what moves, and what gives way in a narrow window. Write no screen before both are complete.
2. **Name a source for each element**: a block already in the app's shared folder, and for everything else what `catalog --needs "Name,Name"` answers, asked once for the whole list. Written new is only what it has nothing for, what the person turned down, and what belongs to a look of its own; the row says which.
3. **Build the shared blocks first.** Run `kit`, install the library it names, bring what was written before with `catalog --take "Name,Name"`, write what is still missing, and put all of them on one gallery screen. Look at a screenshot in light and in dark before going on.
4. **Build the hardest screen first.** It shows which blocks are missing. Run `verify --phase after --lease <lease>` until it is `clean`. That ends the lease, so run `verify --phase before` again and use the new one from here on: it notes this state, and holds NSH still for the screens to come.
5. **Build the others.** A screen that needs a new block gets it in the shared folder first. Run `verify --phase after --only audit --lease <lease>` after each screen until it is `step_clean`, and at the end the whole `verify --phase after --lease <lease>` until it is `clean`.
6. **Look for repeats once more** over the whole app. `repeated_block` names both places.
7. **In a new app the layout is shown now**, and the theme comes after the yes to it: "Show it" in `references/layout.md`, then `references/theme.md`. What is left after that is under "The last steps".

```markdown
| Element | Screens | Source | Notes |
|---|---|---|---|
| Page header with one action | all 10 | kit `PageHeader` | |
| Status chip | Orders, Payments, Users | kit `StatusChip` | tones map to order state in the screen |
| Date range filter | Orders, Reports | library `DateRangePicker` | exported again from `src/ui` |
| Ticket | Booking, Orders | written before, `Ticket` | `catalog --take` |
| Seat plan | Booking | new, in `src/ui` | catalog: no match for SeatPlan, near: none |
```

## The last steps

They come once the theme of a new app is on (`themed`), in this order. An app that is there gets them only when the person asks for it.

1. **Where the app has AI, it takes people to the place they ask for.** "Where do I change the size of the text?" opens that page and points at the row, and does not explain the way. `references/add-ons/assistant.md` has the list of places, the block that shows one, and the tests. An app without AI has nothing to do here; the same list also serves a field to find commands, where there is one.
2. **The performance panel comes last:** `references/add-ons/performance.md`. It is a row in the Settings the app has, and adds no screen that people get to see.

Then `verify` until it is `clean` once more, also where there was nothing to do here. For an app that everyone may find on the web it says since the theme that its pages are due (`search`): make them now, when nothing in it changes any more.

## Where things go

- **Basic elements are shared from their first use:** text by role, button, field, chip, dialog, menu, and the empty, loading and error states.
- **A component written in place of one from the catalog, or because it has none, is shared at once.** That is how it gets into the catalog. A part of one screen, put together from shared blocks, stays in that screen's folder until a second screen needs it.
- **The shared folder knows nothing of the app.** Its blocks take data and events as props. They import no screen, no store and no data type of the app, and carry no picture or name of it.
- **Inside the shared folder import from the file a block is in**, not from its `index`: a block that reaches for the whole list cannot go to another app without all of it.
- **A different meaning is a `variant`.** An option that only one screen sets is a sign of two different blocks.
- **Screens import components from the shared folder and from their own folder.** They import no library and no other screen. To use a library's component as it is, export it again from the shared folder; do not wrap it only to rename it.
- **What scrolls reaches to the edge of the page, and the gap beside it is padding of its content.** With the gap outside, the scrollbar lies on top of the rows.
- **Behaviour of the whole app sits at its root, once:** a press outside ends typing and closes popups, Escape closes the top layer. The kit's `AppRoot` does this.

The layout `verify` understands is `src/ui` and `src/screens/<name>/`. It also knows `components/ui`, `components`, `pages`, `views` and `features`. In an app that has one of these, keep it.

## The kit

`kit` copies the blocks into the app and never writes over a file. From then on they belong to the app: change them freely.

| Group | Blocks |
|---|---|
| Text | `Title`, `Heading`, `Body`, `Label`, `Caption`, `Figure` |
| Frame | `AppRoot`, `PageHeader`, `Section`, `SettingsRow` |
| Forms | `FormDialog`, `SearchInput`, `SecretField` |
| Actions | `CopyButton`, `RevealButton`, `ConfirmButton` |
| States | `EmptyState`, `ErrorState`, `LoadingState`, `Skeleton`, `StatusChip`, and `DataState`, which picks among them for a `resource` |
| Light and dark | `ThemePicker`, and `keepAppearance` to call at the start |
| Pictures and video | `Media`: a picture or a clip in a box of a fixed shape |
| AI | `Insight`, one finding with its figure, source and time; `ToolStep`, one step of what AI does, with its state and the question before a change; `createPlaces` and `Spot`, which take people to a place in the app. `references/add-ons/assistant.md` |
| Motion | `Enter`, which brings in what has come up; `MOTION`, `EASE`, `DISTANCE`, `ms`, `PRESS` in `motion.ts` |

Wrap the root component in `AppRoot`. Every word the kit says by itself is in `words.ts`, in English. When the kit comes into an app that speaks another language, write them anew there, as `references/add-ons/words.md` says. In one with several languages have it take them from where the app keeps its texts. `primitives.tsx` is the only file that imports a component library, so another library means changing that one file.

## Exceptions

When a rule is wrong for one place, say so on the line above:

```tsx
{/* nsh-app: allow raw_color because the brand mark keeps its own colour */}
```

An exception without a reason counts as a finding. Do not use one to get to a clean result: change the code, or ask the person when the rule stands in the way of what they want. The one for `catalog_has_it` repeats what the person said, and belongs right above the component; `references/catalog.md` has both of its forms.

An app that already breaks these rules is not cleaned up in passing. Only new findings count. Bring a screen in line when the work touches it, and say how many earlier findings remain.
