# How an app reaches people: version, updates, icon and signing

Read this before a new app is called finished, and whenever the person speaks of an icon, a version, an installer, a store, signing or updates. An app that was there before gets none of this unasked.

**Nothing on this page signs, uploads, downloads or installs anything.** It gives each of these things its place, says what is only a placeholder, and lists what the person will need. A release is a piece of work of its own that they have to ask for; the official NSH documentation says how it is done (https://nsh.dev/docs/packaging.md and https://nsh.dev/docs/publish.md).

| | In the app now | Before a release |
|---|---|---|
| Version | **Real:** `version` and `build` in `nsh.json`, shown in Settings | Raise both |
| Updates | **Placeholder:** `updates` in the shared folder answers `not_set_up` | For a direct download, something that brings the next version |
| Icon | **Placeholder:** a name for the file, and no file | The picture |
| Signing | **Nothing,** only the list below | The certificates and accounts of the person |
| `id` in `nsh.json` | What `nsh init` wrote, which begins with `com.example.` | A name under a domain of theirs. Once people have the app it cannot change: it would be another app, with none of their data |

None of these keeps an app from being `finished`. And `finished` says nothing about a release. **Never say that an app is ready to release**, to publish or for a store, whatever `stage` answers: say what is in its place and what is missing.

## 1. Who brings the next version

"How people get it" in `product.md` says which of these it is. Several may hold at once.

| People get it | The next version is brought by |
|---|---|
| From a store | The store. The app needs nothing, and must not look for one by itself. The Microsoft Store does this for an MSIX only, and not for an installer (EXE, MSI) |
| On the web | Nothing has to: whoever loads the page has the newest |
| From what their company hands out apps with | That does. The app needs nothing |
| As a direct download: an installer, an archive, an APK | **Nobody yet.** It needs an updater, and which one is for the person to choose, later on |
| Not decided yet | Take it for a direct download until they have decided |

## 2. The version

- **It stands in `nsh.json` and nowhere else:** `version` is what people read (`1.4.0`), `build` a whole number that is higher with every release. Where `version` is missing, write it in: the one people have already, or `1.0.0`. Otherwise the app shows a dash while its package calls itself 1.0.0.
- So use neither a number in the code nor `--app-version` or `--build` of `nsh package`. A machine that builds releases changes `nsh.json` first.
- **Settings shows it with `<VersionRow />` of the kit,** in development and in what people get, straight above `PerformanceRow`, and as the last one where there is no such row. An app without Settings gets a section "Settings" in the menu it has, and one without a menu shows the row at the very end of its screen. Make no screen for it, and put it never on a page that only development builds have.
- Screens in Rust read the same two numbers with `app_info()`. The row is written by hand there, in the same place, and says nothing of updates either.

`kit --target <app>` adds `updates.ts` and `version.tsx`; import from the `place` it names. In an app with an older kit look first:

- `lacks` in its answer names what the older files do not have yet, such as the word `version`. `references/catalog.md` says how to bring that over.
- Where the shared folder has an `updates.ts` or a `version.tsx` of its own, do not run `kit`: it would put a whole second kit beside the one the screens stand on. Copy these two files from `assets/ui` into the kit the app uses, under names that are free, let the row import `updates` from the new name, and add the word `version` to `words.ts` and the row to `index.ts` there. What the app has under the old names stays as it is.

## 3. Updates

`updates.ts` holds `Updates`, which is all that a screen knows of them: `isSetUp`, and `check()`. No screen names who brings them.

| When | `check()` answers | What a screen says |
|---|---|---|
| Nothing brings the next version: the placeholder, always | `not_set_up` | Nothing: no button, not even a grey one, no "coming soon", and not that it is up to date |
| It has asked, and there is none | `up_to_date` | That this is the newest |
| It has asked, and there is one | `available`, with its `version` | Which one, and a button |
| It could not ask | `failed` | That nobody could be asked, and never that it is up to date |

- `isSetUp` is false exactly where `check()` answers `not_set_up`. `VersionRow` draws its `action` only when it is true, so write none until then.
- The placeholder sends nothing and writes nothing. That there is a place for an updater is no reason to build one.
- Leave `"updater"` out of `nsh.json` until one is chosen: with it `nsh package` makes files for updates, and an APK asks for the right to install apps. The one that is chosen gets a file of its own, and `updates` in `updates.ts` names it in place of the placeholder. No screen changes.
- **An app that updates itself already keeps what it has.** Do not put the placeholder in its place. The row takes what is there as `updates`, or shows the number alone.

## 4. The icon

- **Its place is `icon.png` beside `nsh.json`:** one square PNG of 1024 × 1024, from which `nsh package` makes all sizes. An SVG will do as well.
- **Write `"icon": "icon.png"` only together with the file.** With the entry and no file everything else runs, and `nsh package` stops. Without both an app gets a plain icon: say so, and draw one only when the person asks for it.
- An app that has an `icon` keeps it, be it one name or one for each platform. Look at every path in it, also at those of `android` in it (`foreground`, `background`, `monochrome`; a colour is no path), and name each file that is not there to the person, as something to put right before a release. Take no entry out for it.
- One picture for all is a beginning. iOS wants it opaque, macOS wants room around it (824 of 1024), the others want it filled to the edge. `"icon": { "ios": …, "macos": …, "android": … }` gives each its own.

## 5. What each platform will need

*Needed:* without it nobody can install the app, or the system keeps it shut. *Wanted:* it works, and people are warned of it.

| Platform and channel | Account | Signing | Besides |
|---|---|---|---|
| iOS, App Store | Needed: Apple Developer Program | Needed: an Apple Distribution certificate and an App Store profile | An opaque icon |
| macOS, Mac App Store | Needed: Apple Developer Program | Needed: an Apple Distribution and a Mac Installer Distribution certificate, and a profile for this store | It runs in the sandbox; a category |
| macOS, direct download | Needed: Apple Developer Program | Needed: a Developer ID Application certificate, and to be notarized by Apple | |
| Android, Google Play | Needed: Google Play developer account | Needed: an AAB, signed with an upload key | |
| Android, direct download (APK) | Wanted: a verified developer account (https://developer.android.com/developer-verification). In a growing number of countries Android lets people install an app from elsewhere only by a longer way without it | Needed: a release key that is kept for good. Without the same key no version can follow | Never the debug key |
| Windows, Microsoft Store | Needed: Partner Center | Not needed for an MSIX: the store signs it. An installer (EXE, MSI) has to be signed by them | The names that Partner Center gives |
| Windows, direct download | Not needed | Wanted: a code signing certificate or a signing service. An MSIX cannot be installed without | Package it on Windows, or Explorer shows a plain icon for it |
| Linux, Flathub | Needed: one at GitHub, for the pull request | Not needed | An archive that everybody can load |
| Linux, direct download | Not needed | Not needed | |
| The web | Not needed, but a place to put it | Not needed | An address with `https` |

- **Google Play and an APK besides:** the upload key is not the key that people's devices see, for Google signs the app once more. An APK can only follow an app from the store, or the other way round, when both have the same `id` and carry the same app signing key, and its `build` is not lower. Whoever wants both settles that before the first upload.
- **No key, certificate, password or account goes into the app's folder**, nor into `product.md`, not even as an example. Do not create, buy, sign up for or ask for one. They are the person's, in their keychain or among the secrets of the machine that builds.

## 6. What to say

At the end of the work say exactly one of these about updates, the first that fits, in the person's language:

| The app | Say |
|---|---|
| A direct download is among its ways, or nobody has decided how people get it, and nothing brings updates to that | "Updates are not set up: whoever installs a directly downloaded version now has to install the next one by hand." |
| People get it from a store or from their company only | "New versions come with the store. In the app itself updates are not set up: whoever installs it from a file has to install the next one by hand." |
| It is on the web and nowhere else | "There is nothing to install: people have the newest version when they load the page." |
| It updates itself already | "The app keeps the updates it has; nothing about them was changed." |

What else is missing, such as the icon, is said in one more sentence, and what a platform will need when they ask how to give the app to people.
