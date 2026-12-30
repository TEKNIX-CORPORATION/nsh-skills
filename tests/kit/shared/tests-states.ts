import { describe, expect, open, test } from "nsh/test";

function findNode(
  nodes: ReturnType<Awaited<ReturnType<typeof open>>["layoutTree"]>,
  testID: string,
): ReturnType<Awaited<ReturnType<typeof open>>["layoutTree"]>[number] | null {
  for (const node of nodes) {
    if (node.testID === testID) {
      return node;
    }
    const found = findNode(node.children, testID);
    if (found) {
      return found;
    }
  }
  return null;
}

export function registerStatesTests(entry: string) {
  describe("Motion & Skeleton", () => {
    test("reduced motion switched on: ms('base') is 0 with reducedMotion true and 240 without", async () => {
      const normal = await open(entry, { reducedMotion: false });
      expect(normal.texts("id:motion-base")[0]).toBe("240");
      expect(normal.texts("id:motion-tokens")[0]).toBe("120,180,240,360,500");
      expect(normal.texts("id:motion-distance")[0]).toBe("4,8,16");
      expect(normal.texts("id:motion-ease")[0]).toBe("0.22,1,0.36,1");

      const reduced = await open(entry, { reducedMotion: true });
      expect(reduced.texts("id:motion-base")[0]).toBe("0");
    });

    test("Skeleton with lines 0, -1, 2.5 renders whole blocks >= 1 and stays hidden from screen readers", async () => {
      const app = await open(entry);
      const tree = app.layoutTree();
      const zero = findNode(tree, "skel-zero")!;
      const neg = findNode(tree, "skel-neg")!;
      const frac = findNode(tree, "skel-frac")!;
      expect(zero.children.length).toBe(0);
      expect(zero.frame.height).toBeGreaterThan(0);
      expect(neg.children.length).toBe(0);
      expect(neg.frame.height).toBeGreaterThan(0);
      expect(frac.children.length).toBe(2);
      expect(frac.children[1].frame.width).toBeLessThan(frac.children[0].frame.width);
      expect(app.accessibility("id:skel-zero")).toBeNull();
      expect(app.accessibility("id:skel-neg")).toBeNull();
      expect(app.accessibility("id:skel-frac")).toBeNull();
    });
  });

  describe("DataState", () => {
    test("first load shows busy loading status and hides raw skeleton blocks", async () => {
      const app = await open(entry);
      const dsAcc = app.accessibility("id:ds-main");
      expect(dsAcc).not.toBeNull();
      const statusNode = dsAcc!.children.find((node) => node.role === "status");
      expect(statusNode).toBeDefined();
      expect(statusNode!.busy).toBe(true);
      expect(statusNode!.label).toBe("Loading");
      expect(app.shows("id:ds-main-content")).toBe(false);
    });

    test("error with no value hides raw error text, then retry succeeds", async () => {
      const app = await open(entry);
      await app.press("id:reject-latest");
      expect(app.shows("id:ds-main-error")).toBe(true);
      const allText = app.texts().join(" ");
      expect(allText).not.toContain("RAW_SECRET_ERROR");
      expect(JSON.stringify(app.accessibility())).not.toContain("RAW_SECRET_ERROR");

      await app.press("id:ds-main-error >> text:Retry");
      expect(app.texts("id:fetch-calls")[0]).toBe("fetches: 2");
      expect(app.shows("id:ds-main-error")).toBe(false);

      await app.press("id:resolve-newest");
      expect(app.texts("id:ds-main-content")[0]).toBe("alpha-item");
    });

    test("while a retry runs it says so, and there is nothing to press a second time", async () => {
      const app = await open(entry);
      await app.press("id:ds-guard-error >> text:Retry");
      expect(app.texts("id:guard-calls")[0]).toBe("guard: 1");
      expect(app.shows("id:ds-guard-error")).toBe(false);
      expect(app.accessibility("id:ds-guard")!.children.find((node) => node.role === "status")?.busy).toBe(true);
    });

    test("refresh error keeps the old value and shows the notice above it without raw error text", async () => {
      const app = await open(entry);
      await app.press("id:resolve-newest");
      expect(app.texts("id:ds-main-content")[0]).toBe("alpha-item");

      await app.press("id:refetch-main");
      expect(app.texts("id:ds-main-content")[0]).toBe("alpha-item");
      expect(app.texts("id:child-mounts")[0]).toBe("mounts: 1");
      expect(app.shows("id:ds-main-notice")).toBe(false);

      await app.press("id:reject-latest");
      expect(app.texts("id:ds-main-content")[0]).toBe("alpha-item");
      expect(app.texts("id:child-mounts")[0]).toBe("mounts: 1");
      expect(app.shows("id:ds-main-notice")).toBe(true);
      expect(app.shows("id:ds-main-retry")).toBe(true);
      expect(app.texts().join(" ")).not.toContain("RAW_SECRET_ERROR");

      const noticeBox = app.layout("id:ds-main-notice")!;
      const contentBox = app.layout("id:ds-main-content")!;
      expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(contentBox.y + 0.5);
    });

    test("empty list vs. not loaded yet and non-array values", async () => {
      const app = await open(entry);
      expect(app.texts("id:ds-unresolved")[0]).toContain("Nothing here yet");
      expect(app.texts("id:ds-scalar-value")[0]).toBe("scalar: 0");

      await app.press("id:resolve-empty");
      expect(app.texts("id:ds-main")[0]).toContain("Nothing here yet");
      expect(app.shows("id:ds-main-content")).toBe(false);
    });

    test("a source never leaves its screen blank, whatever state it is in", async () => {
      const app = await open(entry);
      expect(app.texts("id:ds-nothing")[0]).toContain("Nothing here yet");
      expect(app.texts("id:ds-null")[0]).toContain("Nothing here yet");
      const again = app.accessibility("id:ds-again");
      expect(again!.children.find((node) => node.role === "status")?.busy).toBe(true);
      expect(app.texts("id:ds-empty-failed").join(" ")).toContain("Nothing here yet");
      expect(app.shows("id:ds-empty-failed-notice")).toBe(true);
    });

    test("told to fill its place, it gives that room to a list that scrolls", async () => {
      const app = await open(entry);
      expect(app.layout("id:ds-scroll")!.height).toBe(120);
    });

    test("a message that is higher than its place scrolls there, and has all the room it needs elsewhere", async () => {
      const app = await open(entry, { width: 320, height: 800, fontScale: 1.5 });
      const low = findNode(app.layoutTree(), "ds-low")!;
      const scroll = low.children[0];
      const message = findNode(low.children, "ds-low-error")!;
      expect(low.frame.height).toBe(90);
      expect(scroll.type).toBe("scroll");
      expect(scroll.frame.height).toBeLessThanOrEqual(90);
      expect(message.frame.height).toBeGreaterThan(90);

      const free = findNode(app.layoutTree(), "ds-guard")!;
      const whole = findNode(free.children, "ds-guard-error")!;
      expect(free.frame.height).toBeGreaterThanOrEqual(whole.frame.height);
    });

    test("source changed while loading shows only the newest even when older settles last", async () => {
      const app = await open(entry);
      await app.press("id:set-source-beta");
      await app.press("id:resolve-newest");
      expect(app.texts("id:ds-main-content")[0]).toBe("beta-item");

      await app.press("id:resolve-oldest");
      expect(app.texts("id:ds-main-content")[0]).toBe("beta-item");
      expect(app.texts().join(" ")).not.toContain("alpha-item");
    });
  });

  describe("ThemePicker & keepAppearance", () => {
    test("saved appearance 'dark' is applied at start", async () => {
      const app = await open(entry, { storage: { appearance: "dark" }, colorScheme: "light" });
      expect(app.texts("id:color-scheme")[0]).toBe("dark");
      const group = app.accessibility("id:picker");
      expect(group?.role).toBe("radiogroup");
      expect(app.accessibility("id:picker-dark")?.role).toBe("radio");
      expect(app.accessibility("id:picker-dark")?.checked).toBe("true");
      expect(app.accessibility("id:picker-light")?.checked).toBe("false");
      expect(app.accessibility("id:picker-system")?.checked).toBe("false");
    });

    test("saved appearance is a foreign word or read fails -> counts as system", async () => {
      const app = await open(entry, { storage: { appearance: "ultraviolet" }, colorScheme: "dark" });
      expect(app.texts("id:color-scheme")[0]).toBe("dark");
      expect(app.accessibility("id:picker-system")?.checked).toBe("true");

      await app.press("id:fail-read-start");
      expect(app.texts("id:color-scheme")[0]).toBe("dark");
      expect(app.accessibility("id:picker-system")?.checked).toBe("true");
    });

    test("where nothing was saved, or it cannot be read, the app stays as it is", async () => {
      const app = await open(entry, { colorScheme: "light" });
      await app.press("id:settle-on-dark");
      expect(app.texts("id:color-scheme")[0]).toBe("dark");
      await app.press("id:fail-read-start");
      expect(app.texts("id:color-scheme")[0]).toBe("dark");
    });

    test("choice made before the read ended wins", async () => {
      const app = await open(entry, { colorScheme: "dark" });
      await app.press("id:slow-read-start");
      await app.press("id:picker-light");
      expect(app.texts("id:color-scheme")[0]).toBe("light");
      expect(app.accessibility("id:picker-light")?.checked).toBe("true");

      await app.press("id:slow-read-finish");
      expect(app.texts("id:color-scheme")[0]).toBe("light");
      expect(app.accessibility("id:picker-light")?.checked).toBe("true");
    });

    test("a choice is saved, shown as checked, reachable by keyboard, and holds if save fails", async () => {
      const app = await open(entry, { platform: "macos", colorScheme: "light" });
      await app.keyboard.press("tab");
      await app.keyboard.press("arrowright");
      expect(app.texts("id:color-scheme")[0]).toBe("light");
      expect(app.storage().appearance).toBe("light");
      expect(app.accessibility("id:picker-light")?.checked).toBe("true");

      await app.keyboard.press("arrowright");
      expect(app.texts("id:color-scheme")[0]).toBe("dark");
      expect(app.storage().appearance).toBe("dark");
      expect(app.accessibility("id:picker-dark")?.checked).toBe("true");

      await app.keyboard.press("space");
      expect(app.accessibility("id:picker-dark")?.checked).toBe("true");

      await app.keyboard.press("enter");
      expect(app.accessibility("id:picker-dark")?.checked).toBe("true");

      // When saving fails, the choice still holds for this run
      await app.press("id:fail-write");
      await app.press("id:picker-system");
      expect(app.texts("id:color-scheme")[0]).toBe("light");
      expect(app.accessibility("id:picker-system")?.checked).toBe("true");
      expect(app.storage().appearance).toBe("dark");
    });

    test("picker where a phone can be unfolded: a fold across any part leaves 44 points of it to press", async () => {
      for (const [width, height] of [[669, 951], [951, 669], [1200, 800]]) {
        const app = await open(entry, { width, height });
        for (const option of ["system", "light", "dark"]) {
          expect(app.layout(`id:picker-${option}`)!.width).toBeGreaterThanOrEqual(88);
        }
      }
    });

    test("picker on a narrow phone fills the line, and its three parts stand beside each other", async () => {
      const app = await open(entry, { width: 360, height: 640 });
      const whole = app.layout("id:picker")!;
      const parts = ["system", "light", "dark"].map((option) => app.layout(`id:picker-${option}`)!);
      expect(new Set(parts.map((part) => Math.round(part.y))).size).toBe(1);
      expect(Math.round(whole.width - (parts[2].x + parts[2].width - parts[0].x))).toBe(8);
    });

    test("picker at width 320 with fontScale 1.5: every label lies inside its own box", async () => {
      const app = await open(entry, { width: 320, height: 800, fontScale: 1.5 });
      const pickerBox = app.layout("id:picker")!;
      expect(pickerBox.x + pickerBox.width).toBeLessThanOrEqual(320 + 0.5);

      for (const option of ["system", "light", "dark"]) {
        const itemBox = app.layout(`id:picker-${option}`)!;
        const labelBox = app.layout(`id:picker-${option}-label`)!;
        expect(itemBox).not.toBeNull();
        expect(labelBox).not.toBeNull();
        expect(itemBox.clipped).toBe(false);
        expect(labelBox.clipped).toBe(false);
        expect(labelBox.x).toBeGreaterThanOrEqual(itemBox.x - 0.5);
        expect(labelBox.y).toBeGreaterThanOrEqual(itemBox.y - 0.5);
        expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(itemBox.x + itemBox.width + 0.5);
        expect(labelBox.y + labelBox.height).toBeLessThanOrEqual(itemBox.y + itemBox.height + 0.5);
        expect(itemBox.x + itemBox.width).toBeLessThanOrEqual(320 + 0.5);
      }
    });
  });
}
