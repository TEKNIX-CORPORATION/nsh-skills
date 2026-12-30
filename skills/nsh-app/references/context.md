# What the app is for: `product.md`

The first step of a new app, before any screen. Two apps with the same data look different when other people use them for something else: somebody who stands at a counter with a queue in front of them needs four large keys and a total, and somebody who counts stock in an office needs sixty rows and a filter. Nothing on a screen can be right as long as nobody has said which of the two it is.

What is found out here goes into `product.md` beside `nsh.json`. Every later step reads it, also in a year and also when another agent does the work.

## 1. Find out

Take what the person has said, what they gave you, and what lies in the folder. Then look at what is still open.

**Ask only where the answer changes the layout, and at most three questions, all at once.** Everything else you decide, and write it down as a guess. Good questions are about their work and not about the app:

| Ask | Do not ask |
|---|---|
| "Do they stand at the counter while they use it, or sit at a desk?" | "Do you want a sidebar or tabs?" |
| "How many orders are open at the same time on a busy day?" | "Should the list be paginated?" |
| "What is the worst thing somebody could press by mistake?" | "Which colours do you like?" |

Where nobody can be asked, go on with your guesses and say at the end which of them the layout stands on.

## 2. Write it down

These headings, in English and in this order, for `stage` looks for them. What stands below them is in the language of the person, in short lines and not in paragraphs.

```markdown
# <name of the app>

## Who uses it
Cashiers, two or three to a shift, trained in ten minutes. They stand. One hand holds the goods.

## Where and on what
An 11-inch tablet on the counter, lying at a slant, bright light, unsteady Wi-Fi.

## What they come to do
1. Take an order and get it paid, in under 30 seconds, some 200 times a day.
2. Look up an order that somebody asks about.
3. Close the day.

## How much there is
60 products in 6 groups; an order has 1 to 8 lines; the longest product name has 34 letters.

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

- **"What follows for the screens" is where the first six turn into an app.** Each entry has a reason in the lines above it. If you could have written the same table without them, go back: it is the table of any app.
- **One leading action for each screen**, the one that serves the first line of "What they come to do" there.
- **Dense or calm** comes from how often and how long: somebody who works in it all day wants more on the screen and shorter ways, somebody who looks in once a day wants one thing.
- **Nothing personal and nothing secret:** no names, addresses, telephone numbers, customers' data or keys. The file goes into the app's repository. `stage` refuses one in which it finds such a thing (`private_in_context`).
- A design, a site or a skill that the person names for the look is written down here in one line under "Guessed", as "Look: …, for later". It is the business of the last step.

## 3. Go on

Run `stage --target <app> --to layout`. From then on `start` says that the layout is due, and `references/layout.md` says how it is made.

| `stage` says | Do |
|---|---|
| `layout` | Go on with `references/layout.md` |
| `no_context` | `missing` names the headings that are not there or have nothing below them. Write them |
| `private_in_context` | `lines` says where. Take it out: what kind of thing it is will do |

## An app that is there

It is not sent through these steps, and nobody asks for its `product.md`. What it is for shows in what it does: read its screens, its words and its README.

- **A change inside one screen:** go by the screen.
- **A new screen, or one that is laid out anew:** where there is no `product.md`, write one from what the app shows, with everything in "Guessed" that you could not read somewhere, and tell the person in one sentence. Do not run `stage` for it, unless they want the whole app laid out anew.
