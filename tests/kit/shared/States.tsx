import { colorScheme, resource, Scroll, setColorScheme, signal, Storage, View } from "nsh";
import type { DataSource, KitUi } from "./kit-types";

interface PendingFetch {
  query: string;
  resolve: (value: string[]) => void;
  reject: (error: Error) => void;
}

/** Focused test harness for motion tokens, Skeleton, DataState, ThemePicker, and keepAppearance. */
export function States(props: { ui: KitUi }) {
  const {
    AppRoot,
    Body,
    Button,
    Caption,
    DataState,
    DISTANCE,
    EASE,
    keepAppearance,
    MOTION,
    ms,
    PRESS,
    Section,
    Skeleton,
    ThemePicker,
  } = props.ui;

  void keepAppearance();

  const pickerKey = signal("appearance");
  let resolveSlowRead: ((value: string | null) => void) | undefined;

  const query = signal<string | false>("alpha");
  const fetchCalls = signal(0);
  const childMounts = signal(0);
  const pending: PendingFetch[] = [];

  const mainSource = resource(query, (q) => {
    fetchCalls.update((n) => n + 1);
    return new Promise<string[]>((resolve, reject) => {
      pending.push({ query: q, resolve, reject });
    });
  });

  const unresolvedQuery = signal<string | false>(false);
  const unresolvedSource = resource(unresolvedQuery, async (q) => [q]);

  const scalarSource = resource(async () => 0);

  // Sources in the states that are easily forgotten.
  const still = (state: "ready" | "refreshing" | "errored", value: string[] | null | undefined, loading = false): DataSource<string[]> =>
    Object.assign(() => value as string[] | undefined, {
      loading: () => loading,
      error: () => (state === "errored" ? new Error("RAW_STILL_ERROR") : undefined),
      state: () => state,
      refetch: () => {},
    });

  const guardCalls = signal(0);
  const guardLoading = signal(false);
  const guardSource: DataSource<string[]> = Object.assign(() => undefined, {
    loading: () => guardLoading(),
    error: () => new Error("RAW_GUARD_ERROR"),
    state: () => "errored" as const,
    refetch: () => {
      guardCalls.update((n) => n + 1);
      guardLoading.set(true);
    },
  });

  const startSlowRead = () => {
    Storage.getItem = () =>
      new Promise<string | null>((resolve) => {
        resolveSlowRead = resolve;
      });
    pickerKey.set("appearance-slow");
    void keepAppearance("appearance-slow");
  };

  const startFailRead = () => {
    Storage.getItem = () => Promise.reject(new Error("storage read failed"));
    pickerKey.set("appearance-fail-read");
    void keepAppearance("appearance-fail-read");
  };

  // As an app is whose manifest has settled on dark.
  const settleOnDark = () => {
    setColorScheme("dark");
    void keepAppearance("appearance-none");
  };

  const breakStorageWrite = () => {
    Storage.setItem = () => Promise.reject(new Error("storage write failed"));
  };

  const resolveNewest = () => {
    const item = pending.pop();
    if (item) {
      item.resolve([`${item.query}-item`]);
    }
  };

  const resolveOldest = () => {
    const item = pending.shift();
    if (item) {
      item.resolve([`${item.query}-item`]);
    }
  };

  const resolveEmpty = () => {
    const item = pending.pop();
    if (item) {
      item.resolve([]);
    }
  };

  const rejectLatest = () => {
    const item = pending.pop();
    if (item) {
      item.reject(new Error("RAW_SECRET_ERROR"));
    }
  };

  return (
    <AppRoot>
      <Scroll testID="states-scroll" class="flex-1">
        <View class="w-full gap-4 p-4">
          <Section title="Appearance" testID="appearance-section">
            <Caption testID="color-scheme">{colorScheme()}</Caption>
            <ThemePicker storageKey={pickerKey()} testID="picker" />
            <View class="flex-row flex-wrap gap-2">
              <Button size="sm" onPress={settleOnDark} testID="settle-on-dark">
                Settle on dark
              </Button>
              <Button size="sm" onPress={startSlowRead} testID="slow-read-start">
                Slow read
              </Button>
              <Button
                size="sm"
                onPress={() => resolveSlowRead?.("dark")}
                testID="slow-read-finish"
              >
                Finish read
              </Button>
              <Button size="sm" onPress={startFailRead} testID="fail-read-start">
                Fail read
              </Button>
              <Button size="sm" onPress={breakStorageWrite} testID="fail-write">
                Fail write
              </Button>
            </View>
          </Section>

          <Section title="Motion" testID="motion-section">
            <Caption testID="motion-base">{String(ms("base"))}</Caption>
            <Caption testID="motion-tokens">
              {`${MOTION.instant},${MOTION.fast},${MOTION.base},${MOTION.slow},${MOTION.slower}`}
            </Caption>
            <Caption testID="motion-distance">
              {`${DISTANCE.sm},${DISTANCE.md},${DISTANCE.lg}`}
            </Caption>
            <Caption testID="motion-ease">{EASE.settle.join(",")}</Caption>
            <View
              onPress={() => {}}
              class={`rounded-lg border border-border bg-card px-3 py-2 ${PRESS}`}
              testID="press-surface"
            >
              <Body>Press surface</Body>
            </View>
          </Section>

          <Section title="Skeleton" testID="skeleton-section">
            <Skeleton lines={0} testID="skel-zero" />
            <Skeleton lines={-1} testID="skel-neg" />
            <Skeleton lines={2.5} testID="skel-frac" />
            <Skeleton class="h-8 w-8 rounded-full" testID="skel-custom" />
          </Section>

          <Section title="DataState" testID="data-section">
            <Caption testID="fetch-calls">{`fetches: ${fetchCalls()}`}</Caption>
            <Caption testID="child-mounts">{`mounts: ${childMounts()}`}</Caption>
            <Caption testID="guard-calls">{`guard: ${guardCalls()}`}</Caption>
            <View class="flex-row flex-wrap gap-2">
              <Button size="sm" onPress={resolveNewest} testID="resolve-newest">
                Resolve newest
              </Button>
              <Button size="sm" onPress={resolveOldest} testID="resolve-oldest">
                Resolve oldest
              </Button>
              <Button size="sm" onPress={resolveEmpty} testID="resolve-empty">
                Resolve empty
              </Button>
              <Button size="sm" onPress={rejectLatest} testID="reject-latest">
                Reject latest
              </Button>
              <Button size="sm" onPress={() => mainSource.refetch()} testID="refetch-main">
                Refetch
              </Button>
              <Button size="sm" onPress={() => query.set("beta")} testID="set-source-beta">
                Source beta
              </Button>
              <Button size="sm" onPress={() => query.set(false)} testID="set-source-none">
                Source none
              </Button>
            </View>

            <DataState source={mainSource} testID="ds-main">
              {(items) => {
                childMounts.update((n) => n + 1);
                return (
                  <View testID="ds-main-content" class="w-full gap-1">
                    <Body>{items().join(", ")}</Body>
                  </View>
                );
              }}
            </DataState>

            <DataState source={unresolvedSource} testID="ds-unresolved">
              {(items) => <Body>{items().join(", ")}</Body>}
            </DataState>

            <DataState source={scalarSource} testID="ds-scalar">
              {(value) => <Body testID="ds-scalar-value">{`scalar: ${value()}`}</Body>}
            </DataState>

            <DataState source={still("ready", undefined)} testID="ds-nothing">
              {(items) => <Body>{items().join(", ")}</Body>}
            </DataState>
            <DataState source={still("ready", null)} testID="ds-null">
              {(items) => <Body>{items().join(", ")}</Body>}
            </DataState>
            <DataState source={still("refreshing", undefined, true)} testID="ds-again">
              {(items) => <Body>{items().join(", ")}</Body>}
            </DataState>
            <DataState source={still("errored", [])} testID="ds-empty-failed">
              {(items) => <Body>{items().join(", ")}</Body>}
            </DataState>
            <View testID="ds-room" class="h-[120px] w-full">
              <DataState source={still("ready", ["filled"])} class="min-h-0 flex-1" testID="ds-fills">
                {(items) => (
                  <Scroll testID="ds-scroll" class="min-h-0 flex-1">
                    <Body>{items().join(", ")}</Body>
                  </Scroll>
                )}
              </DataState>
            </View>

            <View testID="ds-low-room" class="h-[90px] w-full">
              <DataState source={still("errored", undefined)} class="min-h-0 flex-1" errorMessage={() => "It could not be loaded. Look at the connection and try again."} testID="ds-low">
                {(items) => <Body>{items().join(", ")}</Body>}
              </DataState>
            </View>

            <DataState source={guardSource} testID="ds-guard">
              {(items) => <Body>{items().join(", ")}</Body>}
            </DataState>
          </Section>
        </View>
      </Scroll>
    </AppRoot>
  );
}
