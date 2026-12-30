# Finding a component

Read this before the first component of a piece of work, or when the person names a library.

## Order

1. The app's shared folder (`src/ui` or what the app has in its place).
2. `catalog --target <app> --needs "DatePicker,Kanban"`. Ask for everything the work needs in **one** call, so that one library can cover several needs. It looks through what the person's other apps have written, then the kit, then the libraries, and names one source for each need. Take that one.
3. Your own, in the shared folder, and only as under "Writing one yourself".

## `kit`

Copies shared blocks into the app and never writes over a file. Then install the library it stands on, as `library` says, and wrap the root component in `AppRoot`.

| Code | Do |
|---|---|
| `added`, `already_there` | Import from `place`. `library` is the one its controls are built on; null when they are built on something of the app's own |
| `names_taken` | The app has files with these names. Use its own blocks and take single ideas from `assets/ui`, beside `GUIDE.md`, by hand |
| `exists` | Another session is adding it at this moment. The same command again, once |
| `denied`, `failed` | It had to stop. `added` names the files that are there by now, and they stay. Once the reason is out of the way, the same command adds the rest. Otherwise say so |
| `no_base`, `outside` | There is no library to stand on here, or the shared folder, or the folder in it that this belongs into, is a link to somewhere else. Say so and go on with the catalog |
| `not_an_app`, `fix_manifest` | The target is not the app's folder, or `nsh.json` cannot be read. Run `start` and do what it says |

`lacks` names what the kit has today and the app's own older copies do not, by file. A file that was just added may need it, and `check` says so then: bring that part over by hand from the same file in `assets/ui`, and leave what the app has changed.

`installed_differs` in `library` means that the app has another release under that name, or another library altogether, than the one the blocks were written for. Run `verify` before you build on them, and do not change its version on your own.

## `catalog`

The `code` is `covered` when there is something for every need, `partly_covered` when `missing` names some, and `listed` without `--needs`.

| In the answer | Meaning |
|---|---|
| `use` | For each need the `component`, and how to get it: with `import`, the module path to import it from; with `kit`, by the command `kit`; with `take`, by `catalog --take`. `plainer` means that nothing goes by the whole name, and that this is what the name says at its end: put yours together from it, `BookingDatePicker` from `DatePicker` |
| `take`, `kit` | The names to bring with one `catalog --take`, and whether the kit is needed. Run `kit` first |
| `add` | Libraries the app does not have yet. Install them as below, before you use the components |
| `missing` | Nothing was found under that name. `near` lists similar ones, those that the person's apps have written first: `SeatPlan` when you asked for `SeatMap`. Ask again with one of them if it is what you mean, before you write anything |
| `same_look` | With `--look`: what else there is for that look, whatever you called it. Where one of them does the same, a `FilmButton` where you asked for a `HeroButton`, ask again with `--needs` by its name and the same `--look`, before you write anything for the look |
| `other_looks` | There is one, written for another look. Ask again with that `--look` when the person wants the same look here |
| `libraries`, `written` | Without `--needs`: all of them, with the names of their components, and what the person's apps have written. `installed` says whether the app has a library already |
| `installed_differs` | The app has another release under that name, or another library altogether. Look in the code it has whether the component is there. Do not change its version on your own: ask when the component is missing |

| Instead of these | Do |
|---|---|
| `bad_request` | A name is plain English of at most 41 letters, at most 60 of them in one call, `--look` is small letters, digits and hyphens, and `--prefer` is `owner/name`. Only one of `--needs`, `--take` and `--forget` goes into a call. Correct it |
| `internal_error` | Say so once, with the place in `log`, and go on with what the app has |

Names are matched with their usual synonyms, so ask by the common name in English.

## Bringing what was written before

`catalog --target <app> --take "SeatPlan,Ticket"` copies them into the shared folder, each into a folder of its own, and never writes over a file. Give the same `--look` as when you asked: it brings what `--needs` offers for that. From then on a copy is the app's own: change it as the work needs; it does not change the one in the catalog.

| Code | Do |
|---|---|
| `taken` | `taken` says where each one lies. Install what `add` names, define what `theme` names, and export the components from the shared folder |
| `partly_taken`, `not_taken` | `refused` names the others, each with a `code` from the table below |
| `switched_off` | The person does not want this. Use the kit and the libraries |
| `not_an_app`, `fix_manifest` | The target is not the app's folder, or `nsh.json` cannot be read. Run `start` and do what it says |

| `code` of one | Do |
|---|---|
| `not_in_catalog`, `damaged` | It is not there any more. Ask with `--needs` what else there is |
| `needs_kit` | It stands on the kit. Run `kit`, then the same command again |
| `kit_changed` | `needs` names what it draws from the kit and the kit in this app does not give out any more. Bring those blocks back from the same file in `assets/ui`, then the same command again |
| `name_taken` | In `place` lies something else, a file that an import in this one would lead to instead (`row.tsx` beside its `row.ts`), or a copy of this one that was changed and has lost a file. Look at it: if it does the job use it, otherwise ask the person which of the two should stay |
| `newer_toolchain` | It was written for a newer NSH than the one this app stays on. Use what else there is |
| `other_library`, `older_library`, `library_unknown`, `too_many_libraries` | It needs a library that the app has from somewhere else or in an older release, that nobody offers any more, or that would be one too many. Use what else there is |
| `exists`, `denied`, `outside`, `failed` | As for `kit`. The same command adds the rest |

`made_with` names libraries that a copy was written on in another release than this app has or gets. That mostly works: run `verify` before you build on the copy, and when `check` finds something in it, change the copy and not the release.

`theme` names colours, sizes and fonts that the copies use and this app does not know, as the app they come from has defined them: `value` belongs under `name` in the part of `nsh.json`, or of its theme file, that `place` says. Another value is fine where this app looks different; without any, `verify` calls the class unknown. While the layout of a new app is being made, a colour among them is a grey: `references/layout.md`.

`catalog --forget "SeatPlan"` takes one out of the catalog, when the person says that they do not want it any more. The apps keep their copies. The answer is `forgotten`, or `partly_forgotten` with the others in `refused`. `busy` means that another session is at it: the same command again, once. `unreadable` names one that a newer version of this skill wrote, or that is broken; say so.

## Writing one yourself

It is a block in the app's shared folder from the start: data and events come in as props, and it needs nothing but other shared blocks, the kit and libraries from `nsh.lock`. Put it together from what the catalog has wherever you can: a `BookingDialog` that draws the library's `Dialog` is no new dialog. One drawn from nothing is, and the audit finds it (`catalog_has_it`).

- **The catalog has none.** Write it. Nothing has to be said above it.
- **The person turned down the one there is.** They have seen it, or know it, and said what is wrong with it. Repeat that above the component:

  ```tsx
  // nsh-app: allow catalog_has_it because they find the arrow of the ready-made one too heavy
  export function Tooltip(props: TooltipProps) {
  ```

  From then on this one comes before the library's in every app.
- **The person wants a look of its own**, such as a cinematic page that another skill designs, or an app that follows a design they named. Give the look a short name in small letters, for a design its own, and write the line above **every** shared component made for it, also where the catalog has nothing like it, so that none of them is offered for an ordinary screen. Use the same name in later apps that are to look the same:

  ```tsx
  // nsh-app: allow catalog_has_it for cinematic because the start page is to look like a film
  export function HeroButton(props: HeroButtonProps) {
  ```

  Ask first with `catalog --needs "Button,Card" --look cinematic`: another app may have some already. These are only offered where that look is asked for, so they never end up on an ordinary screen.

Not liking the ready-made one yourself, or its being more work to use, is no reason. When you think the person would not like it, show it to them first.

`not_reusable` names a shared component that could not go to another app, and what it needs that others do not have. Pass that in as a prop. A block you add to one of the kit's files is such a one: give it a file of its own.

Once the app is `clean`, `verify` keeps what is new or changed, also what an earlier piece of work left unfinished, and names it in `saved`. What it names in `not_saved` works in this app all the same:

| `code` | Meaning |
|---|---|
| `other_there` | Another app has one under this name, and it stays the one that is offered. Tell the person that there are two. When later apps should have this one as well, give it a name of its own |
| `too_large` | It is too much for a component. Split it when that makes sense anyway |
| `busy`, `no_room`, `denied`, `failed` | It is tried again with the next `clean`. Say so when the disk is full or closed |
| `unreadable` | A newer version of this skill wrote the one that is there, or it is broken. It stays |

## Installing

Always exactly what the answer says, never the newest:

```sh
<toolchain.path> add <address> --rev <commit>    # when commit is given
<toolchain.path> add <module>@=<version>         # when only a version is given; without the = it takes a newer one
```

Then export the component from the shared folder and import it from there. Run `verify --phase after --lease <lease>` next. An app takes at most two outside libraries; the catalog already counts them.

- **`checked`: false** means that it has not been tried with this NSH on this machine. Say so if something in it fails.
- **`native`: true** means Rust. The first build takes several minutes and needs a Rust toolchain. Only libraries chosen by hand for this skill are offered that way.
- **`setup`** is not null when the library needs its own theme before it looks right. Follow its README for the theme, or choose another component. While the layout of a new app is being made, its names get greys: `references/layout.md`.

## A library the person names

`catalog --prefer owner/name --needs "…"` looks at it now and puts it first. `preferred.status` tells how that went:

| `preferred` | Do |
|---|---|
| `usable` | Use it |
| `needs_setup` | Use it after installing its theme, in greys while the layout of a new app is being made: `references/layout.md` |
| `rejected` | `code` says why: it reaches for the network, files or processes, does not build with this NSH, or has too few components. Tell the person. When they still want it, it is their decision: install it, and say that it was not checked |
| null as a whole | You named none, or one that is in the catalog by default: look for it in `use` and `add` |
| no status | It could not be looked at (`no_toolchain`, `state_unwritable`, `offline`, `rate_limited`, `gone`, `busy`, `unsupported`; `older_toolchain`: this app stays on an older NSH, and new libraries are only tried out on the current one). `toolchain_changed` or `busy`: the same command again, once. Otherwise say so and use the rest of the catalog |

New libraries are looked for once a day in the background. Each one is read and built in a closed-off folder with no network before it can appear here; that catches much, not everything.
