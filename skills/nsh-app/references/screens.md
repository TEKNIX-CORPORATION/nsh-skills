# Several screens from one set of blocks

Read this when the work covers two screens or more, or a new app. For a change inside one screen, only "Where things go" applies.

## Steps

Work through them in order. Each one has a result the next one needs.

1. **Take stock.** List every screen with its states (empty, loading, error, filled), and every element on it. Count on how many screens each element appears. Write it to `ui-map.md` beside `nsh.json`, in the table below, and under it the one from `references/design.md`: what each screen shows while it waits, when that failed and when there is nothing, what moves, and what gives way in a narrow window. Write no screen before both are complete.
2. **Settle the look of a new app** before anything is drawn. The person named a design, a site or a skill for it: "A look from somewhere else" in `references/design.md`. They did not: `references/looks.md`, which has you run `kit` and bring in a look. An app that is there keeps the look it has.
3. **Name a source for each element**: a block already in the app's shared folder, and for everything else what `catalog --needs "Name,Name"` answers, asked once for the whole list. Written new is only what it has nothing for, what the person turned down, and what belongs to a look of its own; the row says which.
4. **Build the shared blocks first.** Run `kit` where that is not done yet, install the library it names, bring what was written before with `catalog --take "Name,Name"`, write what is still missing, and put all of them on one gallery screen. Look at a screenshot in light and in dark before going on.
5. **Build the hardest screen first.** It shows which blocks are missing. Run `verify --phase after --lease <lease>` until it is `clean`. That ends the lease, so run `verify --phase before` again and use the new one from here on: it notes this state, and holds NSH still for the screens to come.
6. **Build the others.** A screen that needs a new block gets it in the shared folder first. Run `verify --phase after --only audit --lease <lease>` after each screen until it is `step_clean`, and at the end the whole `verify --phase after --lease <lease>` until it is `clean`.
7. **Look for repeats once more** over the whole app. `repeated_block` names both places.
8. **The performance panel comes last**, in a new app: `references/performance.md`. It is a row in the Settings the app has, and adds no screen that people get to see.

```markdown
| Element | Screens | Source | Notes |
|---|---|---|---|
| Page header with one action | all 10 | kit `PageHeader` | |
| Status chip | Orders, Payments, Users | kit `StatusChip` | tones map to order state in the screen |
| Date range filter | Orders, Reports | library `DateRangePicker` | exported again from `src/ui` |
| Ticket | Booking, Orders | written before, `Ticket` | `catalog --take` |
| Seat plan | Booking | new, in `src/ui` | catalog: no match for SeatPlan, near: none |
```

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
| Motion | `Enter`, which brings in what has come up; `MOTION`, `EASE`, `DISTANCE`, `ms`, `PRESS` in `motion.ts` |

Wrap the root component in `AppRoot`. Every word the kit says by itself is in `words.ts`; translate it there. `primitives.tsx` is the only file that imports a component library, so another library means changing that one file.

## Exceptions

When a rule is wrong for one place, say so on the line above:

```tsx
{/* nsh-app: allow raw_color because the brand mark keeps its own colour */}
```

An exception without a reason counts as a finding. Do not use one to get to a clean result: change the code, or ask the person when the rule stands in the way of what they want. The one for `catalog_has_it` repeats what the person said, and belongs right above the component; `references/catalog.md` has both of its forms.

An app that already breaks these rules is not cleaned up in passing. Only new findings count. Bring a screen in line when the work touches it, and say how many earlier findings remain.
