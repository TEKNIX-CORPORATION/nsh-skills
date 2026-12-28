# Several screens from one set of blocks

Read this when the work covers two screens or more, or a new app. For a change inside one screen, only "Where things go" applies.

## Steps

Work through them in order. Each one has a result the next one needs.

1. **Take stock.** List every screen with its states (empty, loading, error, filled), and every element on it. Count on how many screens each element appears. Write it to `ui-map.md` beside `nsh.json`, in the table below. Write no screen before this table is complete.
2. **Name a source for each element**, in this order: a block already in the app's shared folder, the kit, a library the app already has, then `catalog --needs "Name,Name"`. Only what none of them has is written new, and its row says what was looked for.
3. **Build the shared blocks first.** Run `kit`, install the library it names, add the counted elements that are still missing, and put all of them on one gallery screen. Look at a screenshot in light and in dark before going on.
4. **Build the hardest screen first.** It shows which blocks are missing. Run `verify --phase after --lease <lease>` until it is `clean`. That ends the lease, so run `verify --phase before` again and use the new one from here on: it notes this state, and holds NSH still for the screens to come.
5. **Build the others.** A screen that needs a new block gets it in the shared folder first. Run `verify --phase after --only audit --lease <lease>` after each screen until it is `step_clean`, and at the end the whole `verify --phase after --lease <lease>` until it is `clean`.
6. **Look for repeats once more** over the whole app. `repeated_block` names both places.

```markdown
| Element | Screens | Source | Notes |
|---|---|---|---|
| Page header with one action | all 10 | kit `PageHeader` | |
| Status chip | Orders, Payments, Users | kit `StatusChip` | tones map to order state in the screen |
| Date range filter | Orders, Reports | library `DateRangePicker` | exported again from `src/ui` |
| Seat plan | Booking | new, in `screens/booking` | catalog: no match for SeatPlan, near: none |
```

## Where things go

- **Basic elements are shared from their first use:** text by role, button, field, chip, dialog, menu, and the empty, loading and error states.
- **A composed block is shared once two screens need it.** Until then it stays in its screen's folder.
- **The shared folder knows nothing of the app.** Its blocks take data and events as props. They import no screen, no store and no data type of the app.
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
| States | `EmptyState`, `ErrorState`, `LoadingState`, `StatusChip` |

Wrap the root component in `AppRoot`. Every word the kit says by itself is in `words.ts`; translate it there. `primitives.tsx` is the only file that imports a component library, so another library means changing that one file.

## Exceptions

When a rule is wrong for one place, say so on the line above:

```tsx
{/* nsh-app: allow raw_color because the brand mark keeps its own colour */}
```

An exception without a reason counts as a finding. Do not use one to get to a clean result: change the code, or ask the person when the rule stands in the way of what they want.

An app that already breaks these rules is not cleaned up in passing. Only new findings count. Bring a screen in line when the work touches it, and say how many earlier findings remain.
