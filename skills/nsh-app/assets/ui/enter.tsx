// From the nsh-app kit; this copy is yours to change.
import type { JSX } from "nsh";
import { createMotion, untracked, View } from "nsh";
import { ARRIVE } from "./motion";

/** So long after the one before it a row begins, and only the first few do: nobody waits for the end of a long list. */
const STEP = 40;
const ROWS = 12;

export interface EnterProps {
  children: JSX.Element;
  /** Its place in a list, from 0: rows then come in one after the other, and those from the thirteenth on are there at once. */
  index?: number;
  /** For the box around it, such as "min-h-0 flex-1" when what it holds scrolls. */
  class?: string;
  testID?: string;
}

/** Brings in what has come up: it rises a little and fades in, once, when it is made. At once for people who asked for less motion. */
export function Enter(props: EnterProps) {
  // A row that is given another record or place later on is there already.
  const index = untracked(() => props.index ?? 0);
  const motion = createMotion(index < ROWS ? { enter: ARRIVE, delay: Math.max(0, index) * STEP } : {});
  return (
    <View testID={props.testID} class={props.class ?? "w-full"} style={motion.style}>
      {props.children}
    </View>
  );
}
