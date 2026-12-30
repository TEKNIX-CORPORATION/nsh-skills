# How a screen has to behave

Read this before you design, change or judge a screen, together with the page of each platform the app is made for. The rules are those of the official `nsh-design-guides`; the headings named in quotation marks are found there. This page says what the app is made for, what to write down before the code, and which add-on to read for what you are about to do.

**What a screen shows, and in what order, comes from who uses it and what for.** That stands in `product.md` beside `nsh.json`. Read it first where there is one. `references/context.md` says how it is made, and what an app without one needs.

## What the app is made for

`start` names it in `app.platforms`, and gives the page of each in `app.pages`. Read those, and none of the others:

| `app.platforms` | Page |
|---|---|
| `desktop` | `references/platforms/desktop.md` |
| `ios` | `references/platforms/ios.md` |
| `android` | `references/platforms/android.md` |
| `web` | `references/platforms/web.md` |
| `watch` | `references/platforms/watch.md` |

It comes from `nsh.json`: a `window` with nothing else means the desktops, and otherwise the keys `macos`, `windows`, `linux`, `ios`, `android` and `web` count. `watch` stands there instead of `android` when the manifest says that the app is for one, which its page explains. When the list is empty, as it is before a new app has its `nsh.json`, go by what the person asked for and by the `platform` its tests open it with, and ask once when neither says. When the work changes the app, write the key into `nsh.json` then; an empty one will do (`"ios": {}`). When you only look, leave the file as it is and say that it does not tell.

## Add-ons

Each is one page about one thing. Read those whose second column fits what you are about to do, before you do it, and leave the others closed. A change of one word or one colour needs the page about words, or the one about light and dark, and no more.

| Add-on | Read it when the work touches |
|---|---|
| `references/add-ons/native-font.md` | Any text: which typeface, sizes and weights |
| `references/add-ons/leading.md` | A button, or any place with two things to press: which of them leads |
| `references/add-ons/sections.md` | What a screen or a section shows, in what form, in what order, with how few words |
| `references/add-ons/menus.md` | Four actions or more in one place, a toolbar, a menu, the navigation |
| `references/add-ons/words.md` | A text somebody will read. `start` names it every time |
| `references/add-ons/edges.md` | An edge of the screen: a header, a tab bar, a button at the bottom, a picture behind the notch, a phone on its side |
| `references/add-ons/room.md` | A layout: narrow windows, large text, zoom, phones that fold |
| `references/add-ons/records.md` | Records with the same fields: a table, or items with a popup |
| `references/add-ons/waiting.md` | Data that is loaded, sent or may be missing |
| `references/add-ons/light-dark.md` | Colours, the theme, the choice of light or dark |
| `references/add-ons/motion.md` | What arrives, changes, opens or closes |
| `references/add-ons/pictures.md` | Pictures, clips, drawings |
| `references/add-ons/assistant.md` | AI in the app: what it says, what it does, how it takes people to a place in the app |
| `references/add-ons/devices.md` | A kiosk, a refrigerator, a screen on a wall, a television, a car |
| `references/add-ons/search.md` | An app that is published on the web |
| `references/add-ons/performance.md` | The last step of a new app |

They hold for every app and under every theme. Where a theme, another skill or a design disagrees with one of them on what can be read, reached or used, the add-on wins.

`references/fit.md` says what `fit` measures of all this, and what its findings mean.

## Before the code

Write these down for each screen you make or change much, in `ui-map.md` beside `nsh.json`:

| Screen | Waiting | Failed | Nothing there | What moves, and with less motion | Picture or video | Narrow, or with large text |
|---|---|---|---|---|---|---|
| Orders | skeleton of five rows | message and a retry, old rows stay | "No orders yet" and a button | rows come in one after the other, a changed state turns, `base`; at once | photo of the goods in the popup; a drawing where there are no orders | filters wrap; below 1024 items: number, customer, total, status |

A gap is no answer. "None" is one, with a reason, in every column but the one on motion: on each screen something moves, unless the person wants none of it. For a whole screen the official `nsh-design-guides` want more on motion: "Motion inventory (required)" there.
