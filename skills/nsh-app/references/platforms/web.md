# Web

Only what is different there; the rest is in `references/design.md`. In a browser with a mouse an app is a desktop app, and on a phone a phone app: read "Pointer and keyboard" in `references/platforms/desktop.md`, and "Fingers" in `references/platforms/ios.md` when phones count. For the code see https://nsh.dev/docs/web.md. **Not tried on a real app yet:** this page is from the official ones. Say so when a finding here decides something.

## Sizes it is measured at

| Points | Text | What it stands for |
|---|---|---|
| 1280x720 | 100 % | a page on a laptop |
| 320x568 | 100 % | the narrowest phone, or a page zoomed to 400 % |
| 1280x720 | 200 % | text at 200 % |
| 640x360 | 100 % | the page zoomed to 200 % |
| 853x480 | 100 % | the page zoomed to 150 % |
| 1024x576 | 100 % | the page zoomed to 125 %, where `lg:` has the least room |
| 1067x600 | 100 % | the page zoomed to 120 % |
| 1080x1920 | 100 % | a screen that stands upright: a kiosk, a refrigerator |

## Width and zoom

- Zooming the page takes points away, as a zoomed display does on a desktop: at 200 % a laptop's page is 640 wide. All of it has to work there, without scrolling sideways.
- `platform.idiom` is decided when the page loads and stays. A desktop window made narrow is still `desktop`: lay out by `windowSize()` or `md:`, not by the idiom.
- The browser has a text size of its own, which `fontScale()` follows.

## Addresses and the back button

- When the app is the whole page, each page pushed on a `NavStack` and each open dialog is a step of the browser's back button. Do not build a second way.
- What somebody would send to a friend, or find again after loading the page anew, has an address: set it with `UrlScheme.setUrl`, and open the right page from `UrlScheme.url()` at the start.
- What leads to another page is a `Link` with an `href`, so that it opens in a new tab as well. What does something is a `Button`.

## Reading

- Headings have `role="header"` and an `accessibilityLevel`; `Head` from `nsh/web` gives the page its title.
- Text can be selected as on any page. Leave it so where it is read.
- A font of your own is measured when it has arrived, and the first frame waits for it: few and small ones.

## The first moment

The app has to be loaded before anything shows. Split off what the first screen does not need (`import("./Screen")`), and show a skeleton while a part is on its way.

## What a browser does not allow

Sound that starts by itself, reading the clipboard without asking and without HTTPS, and pages of other sites that are looked into. The rest is under "Limits" on the page above.
