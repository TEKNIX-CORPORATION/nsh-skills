# Harbor

For things that are under way: trips, orders, deliveries, a warehouse, a fleet. People open such an app to see what has gone wrong, and close it again.

**What people remember** is the chart at the top of the first screen, and the flags. The chart is unrolled while the way is drawn on it, a ship sails along that way past land and depths to where the thing is by now, and a state that changes hauls one flag down and another one up. All else is quiet, so that these two are seen.

## How it is put together

- **Paper and ink.** Lists lie on the ground of the screen, on ruled lines. No cards around them, no shadows, no filled boxes.
- **One bright colour,** the magenta in which charts print a track: `track`, which is `destructive` as well. It is for the ship and for what is late or broken. Buttons are ink (`primary`).
- **Two typefaces.** `font-display font-extrabold` is wide, and only for the title of a screen and the name of the app, which `Shell` writes. All else is `font-sans`: figures line up in it.
- **The places** stand beside the scale of a chart, and the same ship, small, sails along it to the one that is open. In a narrow window they lie below, without it.
- **Corners** are soft, and come from the theme: `rounded-xl` for buttons, fields and the place that is open, `rounded-2xl` for a popup. The chart alone has those of paper.
- **Rows** are 60 points high and go across the whole width. Below 576 points the state stands under the value, above it in a column of its own.
- **One thing in full** is two columns from `lg` on, three parts what has happened and two parts what is known of it, and one below the other before that.
- **A photograph** is one for the record, such as how the goods were loaded: wide (21 to 10), in daylight, below what has happened, with a line under it that says when and where. One on a screen, and nothing written on it.
- **Figures** are drawn as water: `sea-shallow` filled, `sea-line` for the levels in it, `chart-ink` for its surface.

Its own names in the theme, each a class and a `token()`: `sea-shallow`, `sea-deep`, `sea-line`, `land`, `land-high`, `shore`, `tide`, `chart-ink`, `chart-frame`, `chart-paper`, `chart-shadow`, `track`, `flag-white`, `flag-yellow`, `flag-blue`, `flag-red`, `flag-edge`.

## Rhythm

For `motion.ts` of the kit:

```ts
export const ARRIVE = {
  keyframes: { opacity: [0, 1], translateY: [DISTANCE.md, 0] },
  duration: 260,
  easing: [0.22, 0.8, 0.2, 1] as [number, number, number, number],
};
```

What the app draws itself takes its times and curves from `look/motion.ts`: `SAIL` for what sets off, `VOYAGE` for a figure that is drawn, `MOOR` for going from one place to another, `TOUCH` for an answer to a finger.

## Signature

| Prop | It is |
|---|---|
| `stops` | the places on the way, each with a `name` and, below it, a `note` such as when it was reached. Two to twenty-four |
| `at` | where it is, counted in stops: 1.5 is halfway between the second and the third. A new value makes the ship sail there |
| `label` | all of it in one sentence, for people who cannot see it |

It is 208 points high and as wide as there is room. Where not all stops fit in, it shows those around the ship and is moved with a finger. Put the one that needs somebody first on it, not the newest. Without a way there is no chart: a warehouse has its first screen begin with the rows.

## Not in this look

- A second bright colour, or the magenta on a button.
- A flag without its word, or a flag for something that is no state.
- The chart on more than the first screen and the screen of one thing.
- Waves, gulls, anchors and wood as decoration. `EmptyArt` has the one anchor there is.

## Letters

Harbor Sans (400, 500, 700) and Harbor Wide (800), made from Archivo: all letters of Latin Europe and of Vietnamese, figures and the usual signs. Others come from the system. `look/fonts/ofl.txt` is their licence and stays with them.

## Tried on

NSH 0.11.1 on macOS, light and dark, at the sizes of a desktop, an iPhone, an iPad, an Android phone, a phone that folds or flips, and a kiosk, with text up to 200 %. Not on Windows or Linux: look at it there before you call it done.

## A whole screen

The entry of an app with two places. Everything the first can be is there: on its way, nothing yet, gone wrong, and there.

```tsx
import "./src/ui/look/fonts";
import { List, mount, resource, Scroll, signal, View } from "nsh";
import { AppRoot, Body, Button, DataState, FormDialog, Title } from "./src/ui";
import { EmptyArt } from "./src/ui/look/empty-art";
import type { State } from "./src/ui/look/mark";
import { Row, RowsWaiting } from "./src/ui/look/row";
import { Shell } from "./src/ui/look/shell";
import { Signature, type Stop } from "./src/ui/look/signature";

interface Trip { code: string; from: string; to: string; driver: string; leaves: string; state: State; at: number; stops: Stop[] }

const SAID: Record<State, string> = { idle: "Waiting", running: "Under way", good: "On time", attention: "Papers missing", broken: "Late", done: "Arrived" };
const trip = (code: string, from: string, to: string, driver: string, leaves: string, state: State, at: number, middle: Stop[] = []): Trip => ({ code, from, to, driver, leaves, state, at, stops: [{ name: from, note: `left ${leaves}` }, ...middle, { name: to }] });

/** Where a real app asks its server. */
const loadTrips = async (): Promise<Trip[]> => [
  trip("RT-118", "Rotterdam", "Hamburg", "Maud Visser", "10:15", "broken", 1.45, [{ name: "Utrecht", note: "at 10:52" }, { name: "Bremen", note: "due 14:20" }]),
  trip("AN-204", "Antwerp", "Lyon", "Jonas Peeters", "05:10", "running", 0.7),
  trip("DU-077", "Dublin", "Belfast", "Sean Byrne", "10:50", "good", 0.4),
  trip("GE-031", "Genoa", "Turin", "Luca Ferri", "11:20", "attention", 0),
  trip("BA-262", "Barcelona", "Valencia", "Marta Soler", "12:05", "idle", 0),
  trip("NA-190", "Naples", "Bari", "Sara Conti", "13:40", "idle", 0),
  trip("LE-120", "Le Havre", "Paris", "Hugo Martin", "06:30", "done", 1),
];

const PLACES = [
  { id: "today", label: "Today", icon: "M5 17.5H3.5a1 1 0 0 1-1-1V7A1.5 1.5 0 0 1 4 5.5h8.5A1.5 1.5 0 0 1 14 7v10.5H9M14 9h3a2 2 0 0 1 1.7 1l2.4 3.800a2 2 0 0 1 .4 1.2v1.5a1 1 0 0 1-1 1H19M15 17.5h-1M7 15.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M17 15.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4" },
  { id: "arrived", label: "Arrived", icon: "M6 21V4.5M6 5c3-1.5 5.5 1.5 8.5.5 1.5-.5 3-.7 4-.5v8.5c-3.5-1-5 1.5-8 .5-2-.7-3.5-.6-4.5 0" },
];

function App() {
  const trips = resource(loadTrips);
  const at = signal("today");
  const adding = signal(false);
  const here = (all: Trip[]) => all.filter(({ state }) => (state === "done") === (at() === "arrived"));
  /** The one that needs somebody first is on the chart. */
  const first = (all: Trip[]) => all.find(({ state }) => state === "broken") ?? all[0]!;
  const add = () => adding.set(true);
  return (
    <AppRoot>
      <Shell name="Harbor" places={PLACES} at={at()} onGo={(id) => at.set(id)} title={at() === "today" ? "Trips today" : "Arrived today"} action={<Button testID="add" onPress={add}>Add a trip</Button>}>
        <DataState
          source={trips}
          testID="trips"
          class="min-h-0 flex-1"
          errorMessage={() => "The trips could not be loaded. Check the network and try again."}
          loading={<View class="px-4 md:px-7"><RowsWaiting /></View>}
          empty={
            <View class="w-full items-center gap-6 px-6 py-10">
              <EmptyArt />
              <View class="w-full max-w-90 items-center gap-1.5">
                <Title centered>No trips today</Title>
                <Body tone="muted" centered>The first one leaves from here.</Body>
              </View>
              <Button onPress={add}>Add a trip</Button>
            </View>
          }
        >
          {(all) => (
            <Scroll class="flex-1">
              <View class="w-full gap-3 px-4 pb-6 md:px-7">
                <If when={at() === "today"}><Signature testID="chart" stops={first(all()).stops} at={first(all()).at} label={`${first(all()).code} from ${first(all()).from} to ${first(all()).to}, ${SAID[first(all()).state]}`} /></If>
                <List viewport="parent" each={here(all())} keyExtractor={(one) => one.code} estimatedItemSize={60} class="w-full">
                  {(one, i) => <Row testID={`trip-${i()}`} index={i()} title={`${one().from} to ${one().to}`} note={`${one().code}, ${one().driver}`} value={one().leaves} mark={{ state: one().state, label: SAID[one().state] }} onPress={() => {}} />}
                </List>
              </View>
            </Scroll>
          )}
        </DataState>
      </Shell>
      <FormDialog open={adding()} testID="new-trip" title="Add a trip" fields={[{ key: "from", label: "From", required: true }, { key: "to", label: "To", required: true }]} submitLabel="Add" onSubmit={() => adding.set(false)} onClose={() => adding.set(false)} />
    </AppRoot>
  );
}

mount(() => <App />);
```
