import type { JSX } from "nsh";
import { View } from "nsh";
import { DataState, type DataSource } from "./data-state";
import { EmptyArt } from "./look/empty-art";
import { RowsWaiting } from "./look/row";
import { Body, Title } from "./text";

export interface NothingProps {
  title: string;
  note: string;
  action?: JSX.Element;
  testID?: string;
}

/** A place with nothing in it yet: what will be here, and the one thing that brings it here. */
export function Nothing(props: NothingProps) {
  return (
    <View testID={props.testID} class="w-full items-center gap-6 px-2 py-10">
      <EmptyArt />
      <View class="w-full max-w-90 items-center gap-1.5">
        <Title centered>{props.title}</Title>
        <Body tone="muted" centered>{props.note}</Body>
      </View>
      <If when={props.action}>{props.action}</If>
    </View>
  );
}

export interface ListingProps<T> {
  source: DataSource<T>;
  children: (value: () => T) => JSX.Element;
  nothing: NothingProps;
  isEmpty?: (value: T) => boolean;
  /** What is said when it could not be loaded. */
  failed: string;
  /** Names each of its states for a test: `<testID>-waiting`, `-none`, `-error`. */
  testID: string;
}

/** Everything a place can be: on its way, empty, gone wrong, or there. What is there scrolls by itself, up to the edge of the window. */
export function Listing<T>(props: ListingProps<T>) {
  const shows = () => props.source() !== undefined && props.source() !== null && props.source.state() !== "errored";
  return (
    <DataState
      source={props.source}
      isEmpty={props.isEmpty}
      testID={props.testID}
      class={`min-h-0 flex-1 ${shows() ? "" : "px-4 md:px-7"}`}
      errorMessage={() => props.failed}
      loading={<RowsWaiting testID={`${props.testID}-waiting`} />}
      empty={<Nothing {...props.nothing} testID={`${props.testID}-none`} />}
    >
      {props.children}
    </DataState>
  );
}
