# Which button leads

On every screen somebody has to see at once what to press next. That is one button. Everything else that can be pressed stands back from it.

## The ranks

| Rank | How it looks | For |
|---|---|---|
| **Leading** | filled, `variant="primary"` | The one thing people came to this place to do. One for each area |
| **Secondary** | quiet ground or outline, `variant="secondary"` | What goes with it: another way, a step aside |
| **Plain** | text or an icon alone, `variant="ghost"`, `IconButton` | What is needed now and then: edit, copy, filter, more |
| **Dangerous** | `variant="danger"` | Only in the question that asks before it is done. Everywhere else a deletion is plain, apart from the others, or in a menu |

- **An area is a screen, a section, a card, a dialog, a bar.** Each has at most one leading button (`two_leading`). Where two things can be pressed in it, one leads and one follows; two of the same rank leave the choice to the person who has the least time for it.
- **Areas have ranks among themselves.** The leading button of the screen is the only filled one that is always there. In cards that stand beside each other or in the rows of a list the action is secondary or plain, for ten filled buttons lead nowhere. Where a press on the card or the row itself does the thing, it needs no button at all.
- **None at all is right** where people only read. Do not fill a button to have one.
- **A dialog:** the leading button does what the title says, with the same verb. The way out is plain or secondary, never filled.
- **A plain button does not begin or end a line at the edge of its area.** It has room in itself, so its word stands 12 to 16 further in than everything above and below it, and looks misplaced. Put it beside another button, or give it the secondary look there.
- **Not yet possible:** the leading button stays in its place, disabled, and what is missing shows at the field; it does not appear out of nothing.

## Where and how large comes from the context

Look it up in `product.md` under "Who uses it" and "Where and on what":

| There it says | Then |
|---|---|
| They stand, one hand is taken, they are in a hurry | The leading button is as wide as its area, 56 to 64 high, at the bottom, where the thumb is. The amount or the count stands in it: `Take payment $24.50` |
| They sit at a desk all day, with a keyboard | It has the usual size, top right or at the end of what it is about, and a key that does the same (`⌘↵`), shown in its tooltip |
| They look at it on the way, with a phone | One at the bottom above the home indicator, as wide as the screen. What is secondary goes to the header |
| A mistake costs money or cannot be undone | It is not where the last screen had a harmless one, 16 or more away from its neighbours, and says what will happen: `Refund $24.50` |
| They come seldom, or for the first time | It has words, no icon alone, and nothing beside it competes |

- On a phone it is at the bottom, on a desktop beside what it acts on. The same screen may place it differently in the two; it is the same button.
- In a row it is the last one, with the way out before it. An app for Windows alone may have it the other way round, as Windows does; one app has one order everywhere.
- **The label is a verb and its object**, at most three words: `Close the day`. `OK`, `Submit` and `Continue` say nothing. How it is worded: `references/add-ons/words.md`.

## Look at it

Take a screenshot and squint, or make it small enough that no word can be read. One spot stands out: the leading button, or the figure it is about. If there are two, make one of them quieter; if there is none, the screen has not decided what it is for.
