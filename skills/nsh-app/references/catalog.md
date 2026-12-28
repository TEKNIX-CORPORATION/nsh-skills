# Finding a component

Read this before the first component of a piece of work, or when the person names a library.

## Order

1. The app's shared folder (`src/ui` or what the app has in its place).
2. The kit: `kit --target <app>`.
3. The catalog: `catalog --target <app> --needs "DatePicker,Kanban"`. Ask for everything the work needs in **one** call, so that one library can cover several needs.
4. Your own, in the shared folder, with a note of what was looked for.

## `kit`

Copies shared blocks into the app and never writes over a file. Then install the library it stands on, as `library` says, and wrap the root component in `AppRoot`.

| Code | Do |
|---|---|
| `added`, `already_there` | Import from `place`. `library` is the one its controls are built on; null when they are built on something of the app's own |
| `names_taken` | The app has files with these names. Use its own blocks and take single ideas from `<skill>/assets/ui` by hand |
| `exists` | Another session is adding it at this moment. The same command again, once |
| `denied`, `failed` | It had to stop. `added` names the files that are there by now, and they stay. Once the reason is out of the way, the same command adds the rest. Otherwise say so |
| `no_base`, `outside` | There is no library to stand on here, or the shared folder is a link that leads out of the app. Say so and go on with the catalog |
| `not_an_app`, `fix_manifest` | The target is not the app's folder, or `nsh.json` cannot be read. Run `start` and do what it says |

`installed_differs` in `library` means that the app has another release under that name, or another library altogether, than the one the blocks were written for. Run `verify` before you build on them, and do not change its version on your own.

## `catalog`

The `code` is `covered` when there is something for every need, `partly_covered` when `missing` names some, and `listed` without `--needs`.

| In the answer | Meaning |
|---|---|
| `use` | For each need: the `component`, and the module path to `import` it from |
| `add` | Libraries the app does not have yet. Install them as below |
| `missing` | Nothing was found. `near` lists similar names: ask again with one of them if it is what you mean |
| `libraries` | Without `--needs`: all of them, with the names of their components. `installed` says whether the app has it already |
| `installed_differs` | The app has another release under that name, or another library altogether. Look in the code it has whether the component is there. Do not change its version on your own: ask when the component is missing |

| Instead of these | Do |
|---|---|
| `bad_request` | A need is a plain English name of at most 41 letters, at most 60 of them in one call, and `--prefer` is `owner/name`. Correct it |
| `internal_error` | Say so once, with the place in `log`, and go on with what the app has |

Without `--needs` it lists everything. Names are matched with their usual synonyms, so ask by the common name in English.

## Installing

Always exactly what the answer says, never the newest:

```sh
<toolchain.path> add <address> --rev <commit>    # when commit is given
<toolchain.path> add <module>@=<version>         # when only a version is given; without the = it takes a newer one
```

Then export the component from the shared folder and import it from there. Run `verify --phase after --lease <lease>` next. An app takes at most two outside libraries; the catalog already counts them.

- **`checked`: false** means that it has not been tried with this NSH on this machine. Say so if something in it fails.
- **`native`: true** means Rust. The first build takes several minutes and needs a Rust toolchain. Only libraries chosen by hand for this skill are offered that way.
- **`setup`** is not null when the library needs its own theme before it looks right. Follow its README for the theme, or choose another component.

## A library the person names

`catalog --prefer owner/name --needs "…"` looks at it now and puts it first. `preferred.status` tells how that went:

| `preferred` | Do |
|---|---|
| `usable` | Use it |
| `needs_setup` | Use it after installing its theme |
| `rejected` | `code` says why: it reaches for the network, files or processes, does not build with this NSH, or has too few components. Tell the person. When they still want it, it is their decision: install it, and say that it was not checked |
| null as a whole | You named none, or one that is in the catalog by default: look for it in `use` and `add` |
| no status | It could not be looked at (`no_toolchain`, `state_unwritable`, `offline`, `rate_limited`, `gone`, `busy`, `unsupported`; `older_toolchain`: this app stays on an older NSH, and new libraries are only tried out on the current one). `toolchain_changed` or `busy`: the same command again, once. Otherwise say so and use the rest of the catalog |

New libraries are looked for once a day in the background. Each one is read and built in a closed-off folder with no network before it can appear here; that catches much, not everything.
