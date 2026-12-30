import { Scroll, signal, View } from "nsh";
import type { DataSource, KitUi } from "./kit-types";

const PICTURE = "https://pictures.test/one.png";
const CLIP = "https://pictures.test/one.mp4";

/** What comes in, and pictures and clips that load, do not load, or have to stand still. */
export function Arrivals(props: { ui: KitUi }) {
  const { AppRoot, Body, Button, Caption, DataState, Enter, Media } = props.ui;
  const shown = signal(false);
  const long = signal(false);
  const first = signal(0);
  const made = signal(0);
  const picture = signal(PICTURE);
  const clip = signal<string | undefined>(CLIP);
  const active = signal(true);
  const value = signal<string[] | undefined>(["first"]);
  // One that has nothing to show while it loads anew, unlike a resource.
  const forgetful: DataSource<string[]> = Object.assign(() => value(), {
    loading: () => value() === undefined,
    error: () => undefined,
    state: () => (value() === undefined ? ("refreshing" as const) : ("ready" as const)),
    refetch: () => value.set(undefined),
  });
  // What it had could not be loaded anew, and changes all the same, as others write to it: here with each time it is tried.
  const kept = signal<string[]>(["old"]);
  const retries = signal(0);
  const failing: DataSource<string[]> = Object.assign(() => kept(), {
    loading: () => false,
    error: () => new Error("RAW_KEPT_ERROR"),
    state: () => "errored" as const,
    refetch: () => {
      retries.update((n) => n + 1);
      kept.set(kept().length > 0 ? [] : ["new"]);
    },
  });
  const Row = (row: { name: string }) => {
    made.update((n) => n + 1);
    return <Body>{row.name}</Body>;
  };
  return (
    <AppRoot>
      <Scroll class="flex-1">
        <View class="w-full gap-4 p-4">
          <Caption testID="retries">{`retries: ${retries()}`}</Caption>
          <DataState source={failing} testID="kept">
            {(items) => <Body testID="kept-content">{items().join(", ")}</Body>}
          </DataState>
          <Caption testID="made">{`made: ${made()}`}</Caption>
          <View class="flex-row flex-wrap gap-2">
            <Button size="sm" onPress={() => shown.set(!shown())} testID="toggle">Toggle</Button>
            <Button size="sm" onPress={() => first.update((n) => n + 1)} testID="move-rows">Move rows</Button>
            <Button size="sm" onPress={() => long.set(true)} testID="long">Long list</Button>
            <Button size="sm" onPress={() => picture.set("https://pictures.test/two.png")} testID="other-picture">Other picture</Button>
            <Button size="sm" onPress={() => clip.set("https://pictures.test/two.mp4")} testID="other-clip">Other clip</Button>
            <Button size="sm" onPress={() => active.set(!active())} testID="active">Active</Button>
            <Button size="sm" onPress={() => value.set(["changed"])} testID="change">Change</Button>
            <Button size="sm" onPress={() => value.set(undefined)} testID="forget">Forget</Button>
          </View>
          <DataState source={forgetful} testID="data">
            {(items) => <Row name={items().join(", ")} />}
          </DataState>
          <DataState source={forgetful} class="flex-row gap-2" testID="beside">
            {(items) => <>
              <View testID="left"><Caption>{items().join(", ")}</Caption></View>
              <View testID="right"><Caption>and beside it</Caption></View>
            </>}
          </DataState>
          <If when={shown()}>
            <Enter testID="entered">
              <Body>Something new</Body>
            </Enter>
            <Enter index={3} testID="fourth">
              <Row name={`row ${first()}`} />
            </Enter>
            <Enter index={12} testID="thirteenth">
              <Body>Far down</Body>
            </Enter>
            <Enter index={-1} testID="odd">
              <Body>Nowhere</Body>
            </Enter>
          </If>
          <If when={long()}>
            {Array.from({ length: 1000 }, (_, at) => (
              <Enter index={at} testID={`long-${at}`}>
                <Body>{`Line ${at}`}</Body>
              </Enter>
            ))}
          </If>
          <View class="w-[320px] gap-4">
            <Media alt="A boat on a river" image={picture()} testID="picture" />
            <Media alt="" image={picture()} ratio={1} testID="plain" />
            <Media alt="Rain" image={picture()} video={clip()} active={active()} testID="clip" />
            <Media alt="Rain" video={clip()} ratio={Number.NaN} testID="clip-alone" />
            <Media alt="Nothing yet" ratio={0} testID="none" />
          </View>
        </View>
      </Scroll>
    </AppRoot>
  );
}
