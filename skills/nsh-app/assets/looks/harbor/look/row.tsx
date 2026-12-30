// From the look "harbor" of nsh-app; this copy is yours to change.
import { Text, View } from "nsh";
import { Enter } from "../enter";
import { Skeleton } from "../states";
import { Body, Label } from "../text";
import { WORDS } from "../words";
import { Mark, type State } from "./mark";

export interface RowProps {
  title: string;
  /** What tells it apart from others like it. */
  note?: string;
  /** The one figure or time that is looked for in the list. */
  value?: string;
  /** Its state, and what the app calls it. */
  mark?: { state: State; label: string };
  onPress?: () => void;
  /** Its place in the list, from 0. */
  index?: number;
  testID?: string;
}

/** A long name goes on in a second line, and so does each one where text is large: cut off, two of them could look the same. */
const TITLE = "min-w-0 line-clamp-2 text-sm font-medium leading-6 text-foreground";
const NOTE = "min-w-0 line-clamp-2 text-xs leading-5 text-muted-foreground";
/** Titles are not all of one length, and neither are the lines that stand in for them. */
const WIDTHS = [210, 260, 180, 230, 150];

/**
 * One line of a log book: the flag first, then what it is, and the time where
 * the eye finds it. What the flag means is always written out, in a column of
 * its own where there is room, and else below the time.
 */
export function Row(props: RowProps) {
  return (
    <Enter index={props.index}>
      <View
        testID={props.testID}
        role={props.onPress ? "button" : undefined}
        accessibilityLabel={[props.title, props.note, props.mark?.label, props.value].filter(Boolean).join(", ")}
        disabled={!props.onPress}
        onPress={props.onPress}
        class="@container min-h-15 w-full border-b border-border px-1 transition-colors duration-120 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:bg-accent motion-reduce:transition-none"
      >
        <View class="w-full flex-1 flex-row items-center gap-3.5 py-2">
          <If when={props.mark}>{(mark) => <Mark state={mark().state} label={mark().label} />}</If>
          <View class="min-w-0 flex-1 @xl:flex-7 @xl:flex-row @xl:items-center @xl:gap-4">
            <View class="min-w-0 @xl:flex-3"><Text class={TITLE}>{props.title}</Text></View>
            <If when={props.note}><View class="min-w-0 @xl:flex-3"><Text class={NOTE}>{props.note}</Text></View></If>
            <If when={props.mark}>{(mark) => <View class="hidden min-w-0 @xl:flex @xl:flex-2"><Body tone="muted" truncate>{mark().label}</Body></View>}</If>
          </View>
          <View class="max-w-2/5 shrink-0 items-end @xl:min-w-0 @xl:flex-2">
            <If when={props.value}><Label>{props.value}</Label></If>
            <If when={props.mark}>{(mark) => <View class="max-w-full @xl:hidden"><Text class={`${NOTE} text-right`}>{mark().label}</Text></View>}</If>
          </View>
        </View>
      </View>
    </Enter>
  );
}

/** A list that is on its way: as many lines as a window shows, where the rows will be. */
export function RowsWaiting(props: { rows?: number; testID?: string }) {
  return (
    <View testID={props.testID} role="status" accessibilityLabel={WORDS.busy} accessibilityState={{ busy: true }} class="w-full">
      <Each of={Array.from({ length: props.rows ?? 7 }, (_, row) => row)}>
        {(row) => (
          <View class="min-h-15 w-full flex-row items-center gap-3.5 border-b border-border px-1 py-2">
            <View class="h-6 w-9 shrink-0"><Skeleton class="h-6" /></View>
            <View class="min-w-0 flex-1" style={{ maxWidth: WIDTHS[row() % WIDTHS.length] }}><Skeleton /></View>
            <View class="flex-1" />
            <View class="w-12 shrink-0"><Skeleton /></View>
          </View>
        )}
      </Each>
    </View>
  );
}
