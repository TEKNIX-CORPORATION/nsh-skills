import { Scroll, signal, View } from "nsh";
import type { KitUi } from "./kit-types";

const LONG_INSIGHT =
  "Milk runs out on Thursday afternoon if deliveries stay at three crates per day across all stores in the district.";

/** Signal-switched harness for Places/Spot, Insight, and ToolStep without NavStack. */
export function Assistant(props: { ui: KitUi }) {
  const { AppRoot, Body, Button, Caption, Insight, Section, SettingsRow, Spot, ToolStep, createPlaces } = props.ui;

  const page = signal<"home" | "settings" | "late" | "missing" | "slow" | "staff" | "other">("home");
  const secretAllowed = signal(false);
  const staffAllowed = signal(true);
  const lateMounted = signal(false);
  const secondListMounted = signal(false);
  const homeSpotId = signal("home-spot");
  const lastResult = signal("");
  const twoResults = signal("");
  const badRunResults = signal("");
  const findResults = signal("");
  const validationResults = signal("");
  const openCounts = signal({
    homeSpot: 0,
    far: 0,
    second: 0,
    late: 0,
    missing: 0,
    secret: 0,
    slow: 0,
    gone: 0,
  });
  const spotPresses = signal(0);
  const insightActions = signal(0);
  const insightDismisses = signal(0);

  let lateTimer: ReturnType<typeof setTimeout> | undefined;

  const bump = (key: keyof ReturnType<typeof openCounts>) => {
    openCounts.update((prev) => ({ ...prev, [key]: prev[key] + 1 }));
  };

  const places = createPlaces([
    {
      id: "home-spot",
      title: "Home spot",
      says: "start, overview",
      open: () => {
        bump("homeSpot");
        page.set("home");
      },
    },
    {
      id: "far",
      title: "Far setting",
      says: "bottom, scroll",
      open: () => {
        bump("far");
        page.set("settings");
      },
    },
    {
      id: "second",
      title: "Second place",
      says: "other",
      open() {
        bump("second");
        page.set(this.id === "second" ? "settings" : "other");
      },
    },
    {
      id: "late",
      title: "Late spot",
      open: () => {
        bump("late");
        lateMounted.set(false);
        page.set("late");
        clearTimeout(lateTimer);
        lateTimer = setTimeout(() => {
          lateMounted.set(true);
        }, 500);
      },
    },
    {
      id: "missing",
      title: "Missing spot",
      open: () => {
        bump("missing");
        page.set("missing");
      },
    },
    {
      id: "secret",
      title: "Secret Panel",
      says: "hidden admin feature",
      when: () => secretAllowed(),
      open: () => {
        bump("secret");
        page.set("settings");
      },
    },
    {
      id: "broken-when",
      title: "Broken when",
      when: () => {
        throw new Error("when failed");
      },
      open: () => {},
    },
    {
      id: "throw-sync",
      title: "Throw sync",
      open: () => {
        throw new Error("open threw");
      },
    },
    {
      id: "reject-async",
      title: "Reject async",
      ready: () => Promise.reject(new Error("ready rejected")),
      open: () => page.set("other"),
    },
    {
      id: "return-false",
      title: "Return false",
      open: () => false,
    },
    {
      id: "resolve-false",
      title: "Resolve false",
      ready: () => Promise.resolve(false),
      open: () => page.set("other"),
    },
    {
      id: "slow-open",
      title: "Slow open",
      ready: () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 2500);
        }),
      open: () => {
        bump("slow");
        page.set("slow");
      },
    },
    {
      id: "staff",
      title: "Staff",
      when: () => staffAllowed(),
      ready: () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, 1000);
        }),
      open: () => {
        page.set("staff");
        // What it asked for is used up on the way.
        staffAllowed.set(false);
      },
    },
    {
      id: "gone-on-open",
      title: "Gone on open",
      open: () => {
        bump("gone");
        page.set("other");
      },
    },
    {
      id: "dup",
      title: "Duplicate target",
      open: () => {
        page.set("home");
      },
    },
  ]);

  const searchPlaces = createPlaces([
    { id: "co-chu", title: "Cỡ chữ", says: "font, zoom", open: () => {} },
    { id: "dat-hang", title: "Đặt hàng", says: "order, buy", open: () => {} },
    { id: "says-match", title: "Display", says: "chu lon, text", open: () => {} },
    { id: "title-match", title: "Text size", says: "zoom", open: () => {} },
    {
      id: "hidden-place",
      title: "Hidden secret",
      says: "forbidden",
      when: () => false,
      open: () => {},
    },
  ]);

  const runSingle = (id: string) => {
    void places.show(id).then((res) => {
      lastResult.set(JSON.stringify(res));
    });
  };

  const runTwo = () => {
    const p1 = places.show("far");
    const p2 = places.show("second");
    void Promise.all([p1, p2]).then(([r1, r2]) => {
      twoResults.set(JSON.stringify([r1, r2]));
    });
  };

  const runBadInputs = () => {
    const getterThrows = {};
    Object.defineProperty(getterThrows, "id", {
      enumerable: true,
      get() {
        throw new Error("bad getter");
      },
    });
    const inputs: unknown[] = [
      null,
      undefined,
      ["home-spot"],
      5,
      "home-spot",
      getterThrows,
      { id: 5 },
      { id: "__proto__" },
      { id: "constructor" },
      { id: "no-such-place" },
    ];
    void Promise.all(inputs.map((item) => places.run(item))).then((results) => {
      badRunResults.set(JSON.stringify(results));
    });
  };

  const runFindChecks = () => {
    const out = {
      coChu: searchPlaces.find("co chu").map((p) => p.id),
      datHang: searchPlaces.find("dat hang").map((p) => p.id),
      says: searchPlaces.find("font").map((p) => p.id),
      rank: searchPlaces.find("text").map((p) => p.id),
      empty: searchPlaces.find("").map((p) => p.id),
      spaces: searchPlaces.find("   ").map((p) => p.id),
      hiddenFind: searchPlaces.find("forbidden").map((p) => p.id),
      hiddenList: searchPlaces.list().map((p) => p.id),
      toolHasHidden:
        searchPlaces.tool.description.includes("hidden-place") ||
        searchPlaces.tool.description.includes("Hidden secret") ||
        searchPlaces.tool.description.includes("forbidden") ||
        JSON.stringify(searchPlaces.tool.parameters).includes("hidden-place"),
    };
    findResults.set(JSON.stringify(out));
  };

  const runValidationChecks = () => {
    let dupMsg = "";
    try {
      createPlaces([
        { id: "same-id", title: "One", open: () => {} },
        { id: "same-id", title: "Two", open: () => {} },
      ]);
    } catch (err) {
      dupMsg = err instanceof Error ? err.message : String(err);
    }
    let emptyMsg = "";
    try {
      createPlaces([{ id: "", title: "Empty", open: () => {} }]);
    } catch (err) {
      emptyMsg = err instanceof Error ? err.message : String(err);
    }
    validationResults.set(JSON.stringify({ dupMsg, emptyMsg }));
  };

  type ToolStepState = "waiting" | "running" | "asking" | "done" | "failed" | "refused";
  const stepState = signal<ToolStepState>("waiting");
  const allowCalls = signal(0);
  const refuseCalls = signal(0);
  const retryCalls = signal(0);
  const undoCalls = signal(0);
  const rejectNextAllow = signal(false);

  const handleAllow = () => {
    allowCalls.update((n) => n + 1);
    if (rejectNextAllow()) {
      return Promise.reject(new Error("rejected"));
    }
    return undefined;
  };

  return (
    <AppRoot>
      <Scroll testID="main-scroll" class="flex-1">
        <View class="w-full gap-4 p-4">
          <Caption testID="page-name">{page()}</Caption>
          <Caption testID="last-result">{lastResult()}</Caption>
          <Caption testID="two-results">{twoResults()}</Caption>
          <Caption testID="bad-results">{badRunResults()}</Caption>
          <Caption testID="find-results">{findResults()}</Caption>
          <Caption testID="validation-results">{validationResults()}</Caption>
          <Caption testID="open-counts">{JSON.stringify(openCounts())}</Caption>
          <Caption testID="spot-presses">{String(spotPresses())}</Caption>
          <Caption testID="secret-list">{places.list().map((p) => p.id).join(",")}</Caption>
          <Caption testID="secret-find">{places.find("Secret Panel").map((p) => p.id).join(",")}</Caption>
          <Caption testID="secret-tool">{JSON.stringify(places.tool)}</Caption>

          <View class="flex-row flex-wrap gap-2">
            <Button size="sm" onPress={() => page.set("home")} testID="nav-home">Home</Button>
            <Button size="sm" onPress={() => page.set("settings")} testID="nav-settings">Settings</Button>
            <Button size="sm" onPress={() => runSingle("home-spot")} testID="show-home">Show home</Button>
            <Button size="sm" onPress={() => runSingle("far")} testID="show-far">Show far</Button>
            <Button size="sm" onPress={() => runSingle("late")} testID="show-late">Show late</Button>
            <Button size="sm" onPress={() => runSingle("missing")} testID="show-missing">Show missing</Button>
            <Button size="sm" onPress={runTwo} testID="show-two">Show two</Button>
            <Button size="sm" onPress={() => runSingle("secret")} testID="show-secret">Show secret</Button>
            <Button size="sm" onPress={() => runSingle("broken-when")} testID="show-broken-when">Show broken</Button>
            <Button size="sm" onPress={() => runSingle("throw-sync")} testID="show-throw">Show throw</Button>
            <Button size="sm" onPress={() => runSingle("reject-async")} testID="show-reject">Show reject</Button>
            <Button size="sm" onPress={() => runSingle("return-false")} testID="show-false">Show false</Button>
            <Button size="sm" onPress={() => runSingle("resolve-false")} testID="show-resolve-false">Show res false</Button>
            <Button size="sm" onPress={() => runSingle("slow-open")} testID="show-slow">Show slow</Button>
            <Button size="sm" onPress={() => runSingle("staff")} testID="show-staff">Show staff</Button>
            <Button size="sm" onPress={() => staffAllowed.set(false)} testID="take-staff">Take staff</Button>
            <Button size="sm" onPress={() => runSingle("gone-on-open")} testID="show-gone">Show gone</Button>
            <Button size="sm" onPress={() => runSingle("dup")} testID="show-dup">Show dup</Button>
            <Button size="sm" onPress={runBadInputs} testID="run-bad">Run bad</Button>
            <Button size="sm" onPress={runFindChecks} testID="run-find">Run find</Button>
            <Button size="sm" onPress={runValidationChecks} testID="run-validate">Run validate</Button>
            <Button size="sm" onPress={() => secondListMounted.set(!secondListMounted())} testID="toggle-second-list">Toggle second</Button>
            <Button size="sm" onPress={() => homeSpotId.set("another")} testID="rename-spot">Rename spot</Button>
          </View>

          <If when={page() === "home"}>
            <Section title="Home" testID="home-page">
              <Spot of={places} id={homeSpotId()} testID="spot-home">
                <SettingsRow
                  label="Home item"
                  control={<Button size="sm" onPress={() => spotPresses.update((n) => n + 1)} testID="home-spot-btn">Tap</Button>}
                />
              </Spot>
              <Spot of={places} id="gone-on-open" testID="spot-gone">
                <Body>Gone on open</Body>
              </Spot>
              <Spot of={places} id="dup" testID="spot-dup-1">
                <Body>First dup</Body>
              </Spot>
              <Spot of={places} id="dup" testID="spot-dup-2">
                <Body>Second dup</Body>
              </Spot>
            </Section>
          </If>

          <If when={page() === "settings"}>
            <Section title="Settings" testID="settings-page">
              <View class="h-[1100px] w-full justify-start">
                <Spot of={places} id="second" testID="spot-second">
                  <Body>Second place target</Body>
                </Spot>
              </View>
              <Spot of={places} id="far" testID="spot-far">
                <SettingsRow
                  label="Far row"
                  control={<Button size="sm" onPress={() => spotPresses.update((n) => n + 1)} testID="far-spot-btn">Press far</Button>}
                />
              </Spot>
            </Section>
          </If>

          <If when={page() === "late"}>
            <Section title="Late" testID="late-page">
              <If when={lateMounted()}>
                <Spot of={places} id="late" testID="spot-late">
                  <Body>Late mounted spot</Body>
                </Spot>
              </If>
            </Section>
          </If>

          <If when={page() === "missing"}>
            <Section title="Missing" testID="missing-page">
              <Body>Nothing mounted here</Body>
            </Section>
          </If>

          <If when={page() === "slow"}>
            <Section title="Slow" testID="slow-page">
              <Spot of={places} id="slow-open" testID="spot-slow">
                <Body>Slow spot</Body>
              </Spot>
            </Section>
          </If>

          <If when={page() === "staff"}>
            <Section title="Staff" testID="staff-page">
              <Spot of={places} id="staff" testID="spot-staff">
                <Body>Staff list</Body>
              </Spot>
            </Section>
          </If>

          <If when={page() === "other"}>
            <Section title="Other" testID="other-page">
              <Body>Replaced page</Body>
            </Section>
          </If>

          <Section title="Insights" testID="insights-section">
            <Caption testID="insight-counts">{`${insightActions()},${insightDismisses()}`}</Caption>
            <Insight
              title={LONG_INSIGHT}
              figure="3 days"
              source="12 deliveries since 1 December"
              at="14:30 today"
              action={{ label: "Review stock", onPress: () => insightActions.update((n) => n + 1) }}
              onDismiss={() => insightDismisses.update((n) => n + 1)}
              testID="insight-full"
            />
            <Insight
              title="Orders are steady"
              testID="insight-plain"
            />
            <Insight
              title="Only source"
              source="From 8 invoices"
              testID="insight-source"
            />
            <Insight
              title="Only time"
              at="09:00 today"
              testID="insight-at"
            />
          </Section>

          <Section title="Tool steps" testID="steps-section">
            <Caption testID="step-counts">
              {`${allowCalls()},${refuseCalls()},${retryCalls()},${undoCalls()}`}
            </Caption>
            <View class="flex-row flex-wrap gap-2">
              <Button size="sm" onPress={() => stepState.set("waiting")} testID="state-waiting">Waiting</Button>
              <Button size="sm" onPress={() => stepState.set("running")} testID="state-running">Running</Button>
              <Button size="sm" onPress={() => stepState.set("asking")} testID="state-asking">Asking</Button>
              <Button size="sm" onPress={() => stepState.set("done")} testID="state-done">Done</Button>
              <Button size="sm" onPress={() => stepState.set("failed")} testID="state-failed">Failed</Button>
              <Button size="sm" onPress={() => stepState.set("refused")} testID="state-refused">Refused</Button>
              <Button size="sm" onPress={() => rejectNextAllow.set(!rejectNextAllow())} testID="toggle-reject-allow">Toggle reject</Button>
            </View>
            <ToolStep
              state={stepState()}
              title="Order 40 l of milk"
              detail="720.000 đ from the dairy, delivered tomorrow morning"
              allowLabel="Order"
              onAllow={handleAllow}
              onRefuse={() => refuseCalls.update((n) => n + 1)}
              onRetry={() => retryCalls.update((n) => n + 1)}
              onUndo={() => undoCalls.update((n) => n + 1)}
              testID="step"
            />
          </Section>
        </View>
      </Scroll>
    </AppRoot>
  );
}
