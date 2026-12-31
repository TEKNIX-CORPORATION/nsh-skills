# What the app is for: `product.md`

The first step of a new app, before any screen. Two apps with the same data look different when other people use them for something else: somebody who stands at a counter with a queue in front of them needs four large keys and a total, and somebody who counts stock in an office needs sixty rows and a filter. Nothing on a screen can be right as long as nobody has said which of the two it is.

What is found out here goes into `product.md` beside `nsh.json`. Every later step reads it, also in a year and also when another agent does the work.

## 1. Find out

Take what the person has said, what they gave you, and what lies in the folder. Then look at what is still open.

**Ask only where the answer changes the layout, where the data has to live or how the app reaches people, and at most three questions, all at once.** Everything else you decide, and write it down as a guess. Good questions are about their work and not about the app:

| Ask | Do not ask |
|---|---|
| "Do they stand at the counter while they use it, or sit at a desk?" | "Do you want a sidebar or tabs?" |
| "How many orders are open at the same time on a busy day?" | "Should the list be paginated?" |
| "What is the worst thing somebody could press by mistake?" | "Which colours do you like?" |
| "When one of them changes something, do the others have to see it?" | "Do you need a database?" |
| "Who installs it, and from where: a store, a link, a file you send them?" | "Which certificate shall I use?" |

Whether others have to see it is worth a question whenever more than one person or device is spoken of. A yes means a server, and no layout makes up for one that nobody has thought of.

Where nobody can be asked, go on with your guesses and say at the end which of them the layout stands on.

## 2. Write it down

These headings, in English and in this order, for `stage` looks for them. What stands below them is in the language of the person, in short lines and not in paragraphs.

```markdown
# <name of the app>

## Who uses it
Cashiers, two or three to a shift, trained in ten minutes. They stand. One hand holds the goods.

## Where and on what
An 11-inch tablet on the counter, lying at a slant, bright light, unsteady Wi-Fi.

## How people get it
- The cashiers, on Android tablets: Google Play, for the staff only.
- The office, on Windows: not decided yet.

## What they come to do
1. Take an order and get it paid, in under 30 seconds, some 200 times a day.
2. Look up an order that somebody asks about.
3. Close the day.

## How much there is
60 products in 6 groups; an order has 1 to 8 lines; the longest product name has 34 letters.

## Where the data lives
Products and prices: in the shop's own system, which is there already. Open tabs: all three tablets have to see the same ones, so on a server; there is none yet. Without Wi-Fi the tablet keeps what was typed and sends it later.

## What must not go wrong
Taking a wrong amount. Cancelling an order that is paid.

## Words of the trade
| What it is | They say | Not |
|---|---|---|
| An order that is not paid yet | open tab | pending transaction |

## What follows for the screens
| Screen | They look for first | The leading action | Sections, in order | Dense or calm |
|---|---|---|---|---|
| Sell | the product | Take payment | products, tab, total | calm, large keys |
| Orders | the number on the receipt | Open | search, today's orders | dense |

## Guessed
- That orders are taken at the counter only, not at the table.
```

- **"Where the data lives" says three things:** where each kind of data is kept, who sees the same, and what is not there yet. "On this device only" is an answer, and has to be one that somebody would give who knows that the colleague at the next desk sees nothing of it.
- **"How people get it" has a line for each way to somebody:** who installs it, on which platform, and through which channel, such as a store, a direct download, the web or what their company hands out apps with. Keep what they have said and write "Not decided yet" for what is open, or for all of it. That is a full answer, and a guess is none: do not choose a channel for them. The kind of channel will do, without an account, a number that a store or a team has, or a key. `stage` does not know all of these when it sees one.
- **An app with AI in it** says so under "What they come to do", with what people ask it for, in their words. The layout needs a place for it.
- **"What follows for the screens" is where those before it turn into an app.** Each entry has a reason in the lines above it. If you could have written the same table without them, go back: it is the table of any app.
- **One leading action for each screen**, the one that serves the first line of "What they come to do" there.
- **Dense or calm** comes from how often and how long: somebody who works in it all day wants more on the screen and shorter ways, somebody who looks in once a day wants one thing.
- **Nothing personal and nothing secret:** no names, addresses, telephone numbers, customers' data or keys. The file goes into the app's repository. `stage` refuses one in which it finds such a thing (`private_in_context`). Long numbers count as well, so describe a code and do not copy one: "a barcode of 13 digits".
- A design, a site or a skill that the person names for the look is written down here in one line under "Guessed", as "Look: …, for later". It is the business of the theme.

## 3. Go on

Run `stage --target <app> --to layout`. From then on `start` says that the layout is due, and `references/layout.md` says how it is made.

| `stage` says | Do |
|---|---|
| `layout` | Go on with `references/layout.md` |
| `no_context` | `missing` names the headings that are not there or have nothing below them. Write them |
| `private_in_context` | `lines` says where. Take it out: what kind of thing it is will do |

## Keep it true

`start` names `product.md` in `app.pages` as long as the app has one, for whoever works on the app next goes by it. **When a request says something that is not in it, write that down before you build:** a new screen gets its row in the table, a new word its line, somebody else who uses the app now their sentence. When a request goes against it ("they sit at a desk now"), change the line and look which screens stood on it. Tell the person in one sentence what you changed there. A change of a colour or a word on a button is none of this.

## An app that is there

This is about an app that was there before anybody began with these steps. It is not sent through them, and nobody asks for its `product.md`. What it is for shows in what it does: read its screens, its words and its README.

- **A change inside one screen:** go by the screen.
- **A new screen, or one that is laid out anew:** where there is a `product.md`, see "Keep it true". Where there is none, write one from what the app shows, with everything in "Guessed" that you could not read somewhere, and tell the person in one sentence. Do not run `stage` for it, unless they want the whole app laid out anew.
