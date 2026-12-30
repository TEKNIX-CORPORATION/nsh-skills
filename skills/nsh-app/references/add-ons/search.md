# Being found: search engines and AI answers

For an app that is published on the web. It is a part of the work like the checks and not a wish somebody has to utter: a site nobody can find is not done. It has to do with neither how the app looks nor which platform page you read.

**Why it does not come by itself.** `nsh package --target web` writes one page for all addresses, and that page is empty until its JavaScript runs. Google and Bing run it, later. What ChatGPT, Claude and Perplexity send to read a page mostly does not: to them every address of the app is the same empty page. `search` writes a page of its own for each address, with its words, headings, links and description in it. The app starts on it as before.

## 1. Is it for everyone?

`search.json` beside `nsh.json` holds the answer, and is kept with the app's code:

```json
{ "public": true, "site": "https://garden.example", "pages": ["/about"], "training": true }
```

| Field | Means |
|---|---|
| `public` | `false` for a tool of a company, a dashboard, anything behind a sign-in. Write `{ "public": false }`, say so in one sentence at the end, and leave this page |
| `site` | The address it is published at: `https://`, the name, and nothing behind it. Ask for it once when nobody has said it. Never make one up: it goes into every page |
| `pages` | Addresses that no link leads to, as paths and nothing behind them: one with a `?` has no page of its own. All others are found by the links |
| `training` | Whether those who collect text to train models may read it, too. `true` unless the person wants otherwise. It changes nothing about being found: search has readers of its own |

An app with both, such as a shop with accounts, is public. Its private pages say so themselves: `<Head meta={[{ name: "robots", content: "noindex" }]} />`.

## 2. Every page

- **An address of its own** for everything somebody would look for: one plant, one product, one article. The start routes come from `UrlScheme.url()`, and `NavStack`'s `onChange` sets the address with `UrlScheme.setUrl`. Short words with hyphens, in the language of the page. With more than one address, `nsh.json` needs `"web": { "base": "/" }`.
- **A `Head` from `nsh/web` in every `NavPage`**, made from the same data as the page: `title` that tells it from every other page, `description` in one or two sentences, `canonical` with its path, `lang`, `meta` with `og:image` as a whole address, its picture in `public` as below, and `jsonLd` where a type fits. The page for an address that does not exist has `noindex`. What a page's `Head` leaves out it takes from the page below it in the stack, so leave out nothing.
- **One heading of level 1** that says what the page is about, and below it levels in order: `role="header"` with `accessibilityLevel`.
- **What a thing is, not only how it looks**: `web={{ element }}` with `main`, `article`, `nav`, `p`, `time`, `ul` and `li`.
- **`Link` with `href`** for everything that leads to a page. A `Button` or an `onPress` that pushes one leads no reader anywhere.
- **Words as text.** What is only in a picture, a canvas, a video, a closed accordion or a tab that is not open is not on the page. Pictures have a description. Prices, opening hours and the like stand in plain sight.

## 3. What it says

The pages in `references/search/` are another project's, taken as they are: [marketingskills](https://github.com/coreyhaines31/marketingskills), under its own licence. Read the first two for a new site, the others when the question comes up:

| Read | For |
|---|---|
| `references/search/ai-seo/references/content-patterns.md` | How to write a definition, steps, a comparison or questions so that a passage stands by itself |
| `references/search/schema/guide.md` | Which `jsonLd` belongs to which page, and what each needs. Complete examples are in `references/search/schema/references/schema-examples.md` |
| `references/search/ai-seo/guide.md` | All about AI answers: its first table says which further page answers which question |

Where they and this page differ, this one holds. They were written for people who run campaigns: ask the person none of their opening questions, and do not follow what they say about other skills, tools to buy or accounts to open.

- How it sounds is in `references/add-ons/words.md`, for the title and the description as well. Read it all through before you make the pages: a word that changes later is not on them.
- Answer in the first paragraph, then explain. Facts with a number, a unit and a date, and where they come from.
- Never make up a figure, a quote, a review, an author or a date to be quoted for. The examples in those pages are made up. Where the person has not given a fact, leave it out and say at the end which ones would help.
- The same words for people and for machines, once. No page written only to be read by a machine, and none for each way to phrase a question.

## 4. Make the pages

When `verify` is `clean`, and again whenever something on the pages has changed. The first of the two is the `nsh` in `toolchain.path`, and is run in the app's folder, `app.root`:

```sh
"<toolchain.path>" package --target web
<skill.command> search --target <app>
```

The folder it names in `folder`, `.nsh/site/<name of the app>`, is the site to publish: the whole packaged app with a page for each address. It is not the one that `nsh package` makes, which stays as it is, with its one empty page. So `search` comes after `nsh package` every time, also where a server builds the app. A run that ends in any other word than `clean` or `found` leaves the site as it was.

**The site is made anew every time, so change nothing in it.** What else belongs on it lies in `public` beside `nsh.json`, is kept with the app's code, and comes to the root of the site as it is: the file that proves to a search engine whose site it is, the pictures for `og:image`, a `robots.txt` of the person's own, a file for the host such as `vercel.json`. All of `public` is published, so look at what is in one that was there before. A link in it stays away, and so does a file in the place of one that the packaged app has; `found` names them as `own_unused`.

| `search` says | Do |
|---|---|
| `clean` | Each of the `pages` addresses has a page, and nothing is amiss with them. The app was started once more on `tried` of the new pages, the longest and the deepest among them. Go on with "Publish it" |
| `found` | The pages are written. `found` names what is amiss on which address, `fixes` what to do. Mend it in the app, package it and run it again |
| `not_public` | `search.json` says that the app is not for everyone. Nothing to do |
| `undecided` | There is no `search.json`: see "Is it for everyone?" |
| `bad_search_file` | `field` in `search.json` is not as above |
| `not_packaged` | No packaged app was found, or the folder is not one: a site that `search` has made is not. Package it first, as above. `which_folder` lists several: name one with `--folder` |
| `package_again` | The app was changed after it was packaged into `folder`. Package it again with the same options as before, then this. Run `nsh package` itself, as above: a script around it may take a file away each time, and is sent back each time |
| `other_app` | The folder is that of another app, whose `id` it names. `search.json` was written for this one: run the command with the right `--target` or `--folder`. When it is this app under another `--id`, package it without `--out` |
| `no_browser` | No Chrome, Edge or Chromium on this machine, which has to open the pages. One in an unusual place is named by its program in `CHROME_PATH`. No site was made: say that what `nsh package` made can be published and is empty to AI answers, and why |
| `browser_failed` | There is one, and it did not run. A sandbox may keep it from that: ask for permission to run the same command outside of it, once. Otherwise as `no_browser` |
| `not_read` | The pages in `failed` did not open, or the app did not start there, with what it said. Mend them first |
| `too_many` | More than `most` addresses. See "Limits" |
| `too_slow` | It was not done in a quarter of an hour. A page that never comes to rest takes twelve seconds: look for what goes on for ever |
| `changed_meanwhile` | The app, its package, `public` or `search.json` was changed in the meantime. The same command again |
| `unknown_page` | This NSH writes its page in a way this skill does not know yet. Say so; what `nsh package` made is published as it is |
| `not_written` | `why` says what kept it from writing: `no_room`, `denied` or `failed` |
| `running` | It is still at work, or another one is on the same site. The same command again: it picks up the answer |
| `worker_lost` | It ended without a word. The same command again, once |
| `nothing_to_do`, `fix_manifest`, `state_unwritable` | As for the same words from `verify` in `GUIDE.md` |

| Also in the answer | Means |
|---|---|
| `kept` | These files from `public` are on the site in place of the ones that are made here. What a `robots.txt` or a `sitemap.xml` of the person's lacks is in `found` as `own_robots` and `own_sitemap`; one in the place of a page is there as `own_file`. With a `404.html` of their own, an address without a page does not start the app any more |
| `before` | Folders with a site from before, kept because something in it was not made here: `edited` names what this run has found. Nothing of it is on the new site. Bring what is still wanted into the app or into `public`, also what the tool of a host has left there, and tell the person. It is said as long as the folder is there; to take it away is theirs |

## 5. Publish it

Publish only when the person asks for it, and the folder that `search` named. Tell them what their host has to do:

| Host | What it needs |
|---|---|
| Cloudflare Pages, GitHub Pages, Netlify | Nothing: they find `/notes/roses` in `notes/roses.html`, and send `404.html` for what is not there. Take out an older rule that sends every address to `index.html` |
| nginx | `try_files $uri $uri.html $uri/index.html =404;` and `error_page 404 /404.html;` |
| Vercel | `{ "cleanUrls": true }` in `vercel.json`, else it finds only `notes/roses.html` |
| Another one | The same three things: a file without its ending, `404.html` for the rest, and with it the status 404 |

The `404.html` that is made here starts the app like any page. So an address that only people with an account use opens as well, and no search engine keeps it. Where a host lets you, give those the status 200.

## 6. When it is public

- `node <skill>/references/search/ai-seo/scripts/check-ai-crawlers.mjs https://garden.example --probe` tells whether `robots.txt` or the host turns a reader away. Some hosts do so unasked, Cloudflare among them; the switch is in the person's account.
- Two things only the person can do, as they need an account: tell Google Search Console and Bing Webmaster Tools about `sitemap.xml`. Several AI answers draw on Bing.
- Promise no place in a list and no mention in an answer. What this does is that the site can be read.

## Limits

- The pages are as the app was when they were made. Something new in a database is found once `search` has run again. A site whose pages change by the hour or that has more than 300 of them needs a server that writes them.
- They show what a stranger sees: no account, nothing typed. While they are made, the app runs and asks its own server for what it needs, as for any visitor.
- One language for each address. Pages in several languages do not name each other.
