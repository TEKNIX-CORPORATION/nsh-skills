# Records: a table, or items

Records that all have the same fields, such as orders, users or payments, are shown in one of two forms. This holds in every app, on every platform.

| Room | Form |
|---|---|
| The window is at least 1024 wide **and** every column has the width it needs | A table |
| Anything less | Items: a short summary each, and a press opens a popup with the whole record |

- **A table that has to be scrolled sideways, or cuts its cells to get in, does not fit.** It would still work, and looks bad: show items. So does a small table below 1024, although `fit` has nothing to say against it.
- **What counts is the room the table has.** `lg:` knows the window and neither the sidebar beside the table nor the size of the text. Add up the least widths of the columns, times `fontScale()`, and hold that against the width that `onLayout` gives for the place, beside `windowSize().width >= 1024`. An iPad on its side gets a table, upright it gets items: never go by the device.
- **An item is a summary and no squeezed row:** what the record is called, and the two or three fields people choose by, such as an amount, a state, a date. Two or three lines. It shows that it can be pressed, and the keyboard reaches it.
- **The popup has all that the row of the table has:** every column with its title, in the same order, in full length, and every action of the row. It is a `Dialog` in the middle, scrolls when it is higher than the window, and closes by Escape, back and a press outside. On a phone, too: the second page that the guide has there is for master and detail. A field that is too long or too seldom needed for a column may stand in the popup alone; then the rows of the table open it, too.
- **One list of columns makes all three:** title, how a value is drawn, least width, whether it is in the summary. A field that is added later is then missing nowhere.
- **What the head of the table does is there without it:** sorting and filters stand above the items. Sorting, filters, the selection and an open popup stay as they are when the window changes the form.
- **It is one shared block, `Records`.** Ask the catalog for it by this name first, and for a `DataTable` to build it with. Written once, it is kept for the next app.
- **Its tests** open the screen at 1280 and at 390 wide; the second presses an item and finds every field in the popup.

Messages, feeds, files with pictures and settings are no such records: they are lists at every width. The guide, "Designing data-heavy interfaces", says which is which.
