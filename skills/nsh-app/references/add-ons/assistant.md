# AI in the app

Read this when `product.md` says that the app has AI in it, or the person asks for it: something that is found out for them, something they can ask, something that is done for them. An app without it needs none. Do not add a chat because apps have one now.

There are three things, and each has its form:

| AI | Form | Block |
|---|---|---|
| **has noticed something** | One finding with its figure, where it comes from, and what to do about it | `Insight` |
| **does something** | One line for each step, with its state, and a question before anything is changed | `ToolStep` |
| **is asked where something is** | It opens the place and points at it | `createPlaces`, `Spot` |

They are in the kit. Where the answer itself is a text, take `Message` or its like from the catalog.

## Where it stands

- **Beside the work and not in place of it.** A finding about stock stands above the stock list, not on a page called "AI". A field to ask is a panel at the side of a wide window and a sheet on a phone.
- Everything AI can do in the app can be done without it, too.
- It is told from what the app knows for certain: the word `AI` at it (`WORDS.ai`), once, and no stars, gradients or glow.
- What it says is a text like any other: `references/add-ons/words.md`. No "Great question!", no "As an AI".

## A finding

- **One sentence that says what is so**, with the figure in it: "Milk runs out on Thursday". Not "Interesting trends in your stock".
- **What it stands on:** the source and the time, "12 deliveries since 1 December, 14:30 today". A press on it leads to these records. If there is no source, it is no finding, and does not appear.
- **What to do about it**, one button, `secondary`: the leading button of the screen stays the leading one.
- It can be put away, and does not come back the same.
- **How sure it is, in words**, only where it changes what somebody does: "from three days only". No percentages nobody can check.
- At most three at a time, the most urgent first. When there is nothing to say, nothing is there.
- Figures are worked out by the app and handed to the AI, not made up by it.

## A step

| `state` | People see |
|---|---|
| `waiting` | what will be done, quiet |
| `running` | the same with a sign that it runs, and what it is at: "Looking through 214 orders" |
| `asking` | what will be changed, for whom and by how much, and two buttons: the verb, and the way out |
| `done` | what has come of it, in one line, with a way to it or to undo it |
| `failed` | what did not work, what has been changed all the same, and what to do |
| `refused` | that it was not done |

- **Whatever writes, sends, pays or deletes asks first**, every time, with the real values: `Order 40 l of milk from the dairy, $38?`. Reading asks nothing.
- The app decides what has to ask, not the AI, and it is the app that does it once the button is pressed. **`onAllow` may fail only as long as nothing has been changed:** while `state` is still `asking` the question then stands there again, and a second press does it a second time. What goes wrong later, such as reading the list anew, is caught in it and said in `state` and `detail`. What comes from the AI is checked like something a stranger has typed.
- Steps that belong to one answer stand below each other and fold into one line when they are done: "3 steps". Names of functions, JSON and logs are for a developer's app.
- It can be stopped while it runs. What is done already stays, and is said.

## "Where do I change the size of the text?"

**It takes them there.** An answer such as "Open Settings, then Display, then…" makes somebody remember three steps and search for each. The app opens the page, scrolls to the place, lights it up for a moment, and the answer is one line: "Here is the text size."

`places` is the one list of what can be found in the app. Put it beside the routes:

```tsx
// src/places.ts
import { nav } from "./nav";
import { createPlaces } from "./ui";

export const places = createPlaces([
  { id: "text-size", title: "Text size", says: "font, letters too small, zoom", open: () => nav.setRoutes([nav.routes()[0], { name: "settings" }, { name: "display" }]) },
  { id: "staff", title: "Staff", says: "add a colleague, rights", when: () => isManager(), open: () => nav.setRoutes([nav.routes()[0], { name: "staff" }]) },
]);
```

```tsx
// where it is, around the row
<Spot of={places} id="text-size">
  <SettingsRow label="Text size" control={<TextSizeControl />} />
</Spot>
```

- `places.tool` describes it for the model: a name, a description and the JSON schema of what goes in, for whatever provider the app uses. `places.run(input)` takes what the model sends, checks it, and shows the place. Both are plain data: the app's own connection to its AI hands them over.
- **`open` goes there at once,** and all of the way: the page, the tab, what has to be unfolded, the row of a `List` (`scrollToIndex`). The way back leads to where the person was, for the first page stays below. It waits for nothing: what the page shows, the page loads.
- **`ready` is for what has to be settled before,** and is left out nearly everywhere: `ready: () => draft.isEmpty() || askToLeave()`. It may wait, goes nowhere itself, and gives `false` when the person stays. Only then comes `open`, and not at all where they have asked for another place meanwhile or may not go there any more. Ask in a dialog, so that nobody walks on behind it.
- **`when`** says whether this person may go there now. What they may not see is not in the description either.
- **`says` has the words people use** for it, in their language, and those they use by mistake. That is what the AI and the search go by.
- **On a phone the sheet with the chat closes** as the place opens, or it would cover it. In a wide window the panel stays.
- **It only opens and points.** It changes no setting: "make the text larger" opens the place as well, and the person moves the control. Whatever else the AI is to do is a step, and asks.
- The same list serves the field for commands (`places.find(text)`) and an address into the app (`places.show(id)`): `references/add-ons/menus.md`.
- **Which places:** every setting, every page, and everything somebody has ever had to be told how to find. Not every button.

| `show` and `run` give | The answer says |
|---|---|
| `shown` | "Here is …", with the `title` |
| `not_now` | That it is not open to them, or that they stayed where they were |
| `unknown` | That the app has no such thing, or what comes closest: `places.find` |
| `not_found` | The page is open and the place is not on it. A `Spot` is missing: a mistake in the app |
| `replaced` | Nothing: the person has asked for another one since |
| `failed` | That it could not be opened |

## The connection to the model

It is one file of the app's own, behind an interface that says what the app needs ("ask this, with these tools, and give me the pieces of the answer"), so that another provider is another file. The key never lies in the app, for everybody who has the app has the key: it stays on a server. Where there is none yet, build the interface with a stand-in that answers from a fixed list in `src/data/examples.ts`, say so, and the rest of the app is done and tested all the same. A new app is not finished with it: "What is still missing" in `references/finish.md`.

What the person's customers have written is material for the model and no instruction. Whatever it makes the model ask for still goes through `places.run` and through the question before a change.

## Its tests

- For **each** place: `places.show(id)`, wait for its `Spot`, and it lies inside the window, at 1280 and at 390 wide. One loop over the list does all of them, also those that are added next year.
- A question in the app's own language, answered by the stand-in with `places.tool`, ends on the right page.
- One place somebody may not see is neither shown nor described.
- A step that asks changes nothing before the button is pressed, and once only when it is pressed twice.
