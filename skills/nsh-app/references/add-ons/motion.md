# Motion

**What arrives, moves.** A screen, a list, a panel or an answer that comes up is not suddenly there: it comes in, once, in the time of the app's motion file. `fit` reminds you where it does not seem so (`arrives_still`). Beyond that a movement says something, or it is left out:

| What happens | How it moves |
|---|---|
| Data has loaded | `DataState` brings it in. Elsewhere the kit's `Enter` around it, with `index` for the rows of a list that is drawn as a whole; around a `List` as one, for its rows are made anew while somebody scrolls |
| Another screen | `NavStack`. The way back is the same movement in reverse. Every `NavPage` gets `class="bg-background"`: without it a page has the grey of the system and not the ground of the app, which is seen in dark most of all |
| Something opens on top | `Dialog`, `Popover`, `Sheet` with their own animation, from where it was pressed |
| Something was chosen, switched, moved to another place | The mark glides from the old to the new place; `LayoutAnimation` for what makes room |
| A figure, a state, a chart changes | The part that changed: digits roll, a line grows to its new length. All else stands still |
| Something was saved, sent, done | The one moment of a screen that may have more than the rest: up to 500 ms, once |
| Something is deleted | It goes the way it can be brought back from, and the rest closes up |
| Typing, scrolling, dragging, resizing | Nothing of its own: it follows the hand at once |

- **One rhythm for the app.** One curve to come in, one to go, three or four times: they are in the motion file. A look from somewhere else brings its own; put them there.
- **No movement for its own sake.** What goes round and round beside something people read, everything that floats, each button that bounces: leave it out.
- **No frame is late.** What moves runs without the app's code: `createMotion`, a transition, `Animated`. No signal is written for every frame, and nothing that takes more than 4 ms is done while something moves. `references/add-ons/performance.md` says how that is measured and what to do about it.
- **Every frame the display has.** Leave `frameRate` out for what answers a press or a finger. Only what goes on for long in the background, such as a slow drift, is held to 30: `frameRate: 30`, and in styles with keyframes `animationFrameRate: 30`. It saves the battery and nobody sees it.
- Times come from the app's motion file; the kit's is `motion.ts`. In code write `ms("base")`. A class cannot name one, so use a number the file has, such as `duration-240` (`raw_duration`).
- Whoever has asked the system for less motion gets the same change at once. `createMotion` sees to that by itself. Classes, `timing`, `spring`, `keyframes` and `LayoutAnimation` do not (`still_moves`): write `motion-reduce:transition-none` into the same class string, `motion-safe:` before `animate-…`, or ask `reduceMotion()` in the same function. The kit's `PRESS` is a whole class string for a thing that is pressed, and `ms()` is 0 for these people.
- Move with opacity and transform, not with width and height. A thing that says "still running", such as a spinner, may go on.
