import { describe, expect, open, test } from "nsh/test";

type App = Awaited<ReturnType<typeof open>>;

function parseJson<T>(text: string | undefined): T {
  return JSON.parse(text || "null") as T;
}

export function registerAssistantTests(entry: string) {
  describe("places", () => {
    test("another page opens, and a place far down on it ends inside the window, lit for a moment", async () => {
      const app = await open(entry, { clock: {}, width: 390, height: 700 });
      await app.press("id:show-far");

      expect(app.texts("id:page-name")[0]).toBe("settings");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Far setting" });
      const spotBox = app.layout("id:spot-far")!;
      expect(spotBox).not.toBeNull();
      expect(spotBox.y).toBeGreaterThanOrEqual(0);
      expect(spotBox.y + spotBox.height).toBeLessThanOrEqual(700);
      expect(app.viewStyle("id:spot-far-light")?.opacity).toBe(1);

      // Light does not swallow presses or change full-width row layout.
      const pageBox = app.layout("id:settings-page")!;
      expect(spotBox.width).toBeGreaterThan(pageBox.width * 0.7);
      await app.press("id:far-spot-btn");
      expect(app.texts("id:spot-presses")[0]).toBe("1");

      await app.clock!.runFor(2700);
      expect(app.viewStyle("id:spot-far-light")?.opacity).toBe(0);
    });

    test("a place on the page that is open already", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-home");
      expect(app.texts("id:page-name")[0]).toBe("home");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Home spot" });
      expect(app.viewStyle("id:spot-home-light")?.opacity).toBe(1);
      await app.press("id:home-spot-btn");
      expect(app.texts("id:spot-presses")[0]).toBe("1");
    });

    test("a place that comes up late is waited for, and one that never comes is not found", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-late");
      expect(app.texts("id:page-name")[0]).toBe("late");
      expect(app.texts("id:last-result")[0]).toBe("");
      await app.clock!.runFor(600);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Late spot" });
      expect(app.viewStyle("id:spot-late-light")?.opacity).toBe(1);

      await app.press("id:show-missing");
      expect(app.texts("id:page-name")[0]).toBe("missing");
      await app.clock!.runFor(1500);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Late spot" });
      await app.clock!.runFor(600);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_found", title: "Missing spot" });
    });

    test("of two at once the first is replaced, and only the second is lit", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-two");
      expect(parseJson(app.texts("id:two-results")[0])).toEqual([
        { code: "replaced", title: "Far setting" },
        { code: "shown", title: "Second place" },
      ]);
      expect(app.viewStyle("id:spot-far-light")?.opacity).toBe(0);
      expect(app.viewStyle("id:spot-second-light")?.opacity).toBe(1);
      const counts = parseJson<{ far: number; second: number }>(app.texts("id:open-counts")[0]);
      expect(counts.far).toBe(1);
      expect(counts.second).toBe(1);
    });

    test("a place somebody may not see is not opened, and named nowhere", async () => {
      const app = await open(entry);
      expect(app.texts("id:secret-list")[0]).not.toContain("secret");
      expect(app.texts("id:secret-find")[0]).toBe("");
      const toolText = app.texts("id:secret-tool")[0];
      expect(toolText).not.toContain("secret");
      expect(toolText).not.toContain("Secret Panel");
      expect(toolText).not.toContain("hidden admin feature");

      await app.press("id:show-secret");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_now" });
      expect(app.texts("id:page-name")[0]).toBe("home");
      const counts = parseJson<{ secret: number }>(app.texts("id:open-counts")[0]);
      expect(counts.secret).toBe(0);

      await app.press("id:show-broken-when");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_now" });
    });

    test("a page that does not open, and a person who stays where they are", async () => {
      const app = await open(entry);
      await app.press("id:show-throw");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "failed", title: "Throw sync" });
      await app.press("id:show-reject");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "failed", title: "Reject async" });
      await app.press("id:show-false");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_now", title: "Return false" });
      await app.press("id:show-resolve-false");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_now", title: "Resolve false" });
    });

    test("the time that opening takes does not count", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-slow");
      await app.clock!.runFor(2200);
      expect(app.texts("id:page-name")[0]).toBe("home");
      await app.clock!.runFor(500);
      expect(app.texts("id:page-name")[0]).toBe("slow");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Slow open" });
      expect(app.viewStyle("id:spot-slow-light")?.opacity).toBe(1);
    });

    test("whoever leaves meanwhile is not pulled back, and a place that was lit is dark when it comes back", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-missing");
      expect(app.texts("id:page-name")[0]).toBe("missing");
      await app.press("id:nav-home");
      expect(app.texts("id:page-name")[0]).toBe("home");
      await app.clock!.runFor(2100);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_found", title: "Missing spot" });
      expect(app.texts("id:page-name")[0]).toBe("home");

      await app.press("id:show-far");
      expect(app.viewStyle("id:spot-far-light")?.opacity).toBe(1);
      await app.press("id:nav-home");
      await app.clock!.runFor(2700);
      await app.press("id:nav-settings");
      expect(app.viewStyle("id:spot-far-light")?.opacity).toBe(0);

      await app.press("id:nav-home");
      await app.press("id:show-gone");
      expect(app.texts("id:page-name")[0]).toBe("other");
      await app.clock!.runFor(2100);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_found", title: "Gone on open" });
    });

    test("with less motion it is lit for as long", async () => {
      const app = await open(entry, { clock: {}, reducedMotion: true });
      await app.press("id:show-home");
      expect(app.viewStyle("id:spot-home-light")?.opacity).toBe(1);
      await app.clock!.runFor(2650);
      expect(app.viewStyle("id:spot-home-light")?.opacity).toBe(0);
    });

    test("one that takes long to get ready goes nowhere once another one was asked for", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-slow");
      await app.press("id:show-home");
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Home spot" });
      await app.clock!.runFor(5000);
      expect(app.texts("id:page-name")[0]).toBe("home");
      expect(parseJson<{ slow: number }>(app.texts("id:open-counts")[0]).slow).toBe(0);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Home spot" });
    });

    test("a place that is taken from somebody while it gets ready is not opened", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-staff");
      await app.press("id:take-staff");
      await app.clock!.runFor(1500);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "not_now", title: "Staff" });
      expect(app.texts("id:page-name")[0]).toBe("home");
    });

    test("one that uses up on the way what it needed to go there is shown", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:show-staff");
      await app.clock!.runFor(1500);
      expect(parseJson(app.texts("id:last-result")[0])).toEqual({ code: "shown", title: "Staff" });
      expect(app.viewStyle("id:spot-staff-light")?.opacity).toBe(1);
    });

    test("whatever a model sends that names no place is unknown, and nothing is opened", async () => {
      const app = await open(entry);
      const before = app.texts("id:open-counts")[0];
      await app.press("id:run-bad");
      const results = parseJson<{ code: string }[]>(app.texts("id:bad-results")[0]);
      expect(results.length).toBe(10);
      for (const item of results) {
        expect(item).toEqual({ code: "unknown" });
      }
      expect(app.texts("id:open-counts")[0]).toBe(before);
    });

    test("places are found without accents and by other words for them, those with the title first", async () => {
      const app = await open(entry);
      await app.press("id:run-find");
      const out = parseJson<{
        coChu: string[];
        datHang: string[];
        says: string[];
        rank: string[];
        empty: string[];
        spaces: string[];
        hiddenFind: string[];
        hiddenList: string[];
        toolHasHidden: boolean;
      }>(app.texts("id:find-results")[0]);
      expect(out.coChu[0]).toBe("co-chu");
      expect(out.datHang[0]).toBe("dat-hang");
      expect(out.says).toContain("co-chu");
      expect(out.rank).toEqual(["title-match", "says-match"]);
      expect(out.empty).toEqual([]);
      expect(out.spaces).toEqual([]);
      expect(out.hiddenFind).toEqual([]);
      expect(out.hiddenList).not.toContain("hidden-place");
      expect(out.toolHasHidden).toBe(false);
    });

    test("two places cannot have one id, and of two spots for one place the newer is lit", async () => {
      const app = await open(entry);
      await app.press("id:run-validate");
      const out = parseJson<{ dupMsg: string; emptyMsg: string }>(app.texts("id:validation-results")[0]);
      expect(out.dupMsg).toContain("same-id");
      expect(out.emptyMsg.length).toBeGreaterThan(0);

      await app.press("id:show-dup");
      expect(app.viewStyle("id:spot-dup-1-light")?.opacity).toBe(0);
      expect(app.viewStyle("id:spot-dup-2-light")?.opacity).toBe(1);
    });

    test("a spot that stands for something else from now on is dark at once", async () => {
      const app = await open(entry);
      await app.press("id:show-home");
      expect(app.viewStyle("id:spot-home-light")?.opacity).toBe(1);
      await app.press("id:rename-spot");
      expect(app.viewStyle("id:spot-home-light")?.opacity).toBe(0);
    });
  });

  describe("insight", () => {
    test("it says what it stands on as far as that is known, fits a narrow phone with large text, and acts once", async () => {
      const app = await open(entry, { width: 320, height: 900, fontScale: 1.5 });
      const scroller = app.layout("id:main-scroll")!;
      const sectionBox = app.layout("id:insights-section")!;
      if (sectionBox.y > scroller.y + 20) {
        await app.scroll("id:main-scroll", sectionBox.y - scroller.y - 20);
      }
      expect(app.texts("id:insight-full-badge")[0]).toBe("AI");
      expect(app.texts("id:insight-full-meta")[0]).toBe("12 deliveries since 1 December · 14:30 today");
      expect(app.shows("id:insight-plain-meta")).toBe(false);
      expect(app.texts("id:insight-source-meta")[0]).toBe("From 8 invoices");
      expect(app.texts("id:insight-at-meta")[0]).toBe("09:00 today");

      const cardBox = app.layout("id:insight-full")!;
      const titleBox = app.layout("id:insight-full-title")!;
      expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(320 + 0.5);
      expect(titleBox.clipped).toBe(false);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 0.5);
      expect(titleBox.height).toBeGreaterThan(40);

      await app.press("id:insight-full-action");
      await app.press("id:insight-full-dismiss");
      expect(app.texts("id:insight-counts")[0]).toBe("1,1");
    });
  });

  describe("tool-step", () => {
    test("a screen reader hears each state, and the title stays in its place", async () => {
      const app = await open(entry);
      const expected: [string, string, string][] = [
        ["state-waiting", "status", "Waiting"],
        ["state-running", "status", "Working"],
        ["state-asking", "status", "Needs your answer"],
        ["state-done", "status", "Done"],
        ["state-failed", "alert", "Did not work"],
        ["state-refused", "status", "Not done"],
      ];
      let firstTitlePos: { x: number; y: number } | null = null;
      for (const [btn, role, label] of expected) {
        await app.press(`id:${btn}`);
        const status = app.accessibility("id:step-status");
        expect(status?.role).toBe(role);
        expect(status?.label).toBe(label);
        const titleBox = app.layout("id:step-title")!;
        if (!firstTitlePos) {
          firstTitlePos = { x: Math.round(titleBox.x), y: Math.round(titleBox.y) };
        } else {
          expect(Math.round(titleBox.x)).toBe(firstTitlePos.x);
          expect(Math.round(titleBox.y)).toBe(firstTitlePos.y);
        }
      }
    });

    test("an answer is given once, and again only when it did not work or is asked for anew", async () => {
      const app = await open(entry);
      await app.press("id:state-asking");
      await app.press("id:step-allow");
      expect(app.texts("id:step-counts")[0]).toBe("1,0,0,0");
      expect(app.enabled("id:step-allow")).toBe(false);
      expect(app.enabled("id:step-refuse")).toBe(false);
      await expect(app.press("id:step-allow")).rejects.toMatchObject({ code: "ERR_NSH_TEST_DISABLED" });
      await expect(app.press("id:step-refuse")).rejects.toMatchObject({ code: "ERR_NSH_TEST_DISABLED" });
      expect(app.texts("id:step-counts")[0]).toBe("1,0,0,0");

      await app.press("id:state-running");
      await app.press("id:state-asking");
      expect(app.enabled("id:step-allow")).toBe(true);
      expect(app.enabled("id:step-refuse")).toBe(true);

      await app.press("id:toggle-reject-allow");
      await app.press("id:step-allow");
      expect(app.texts("id:step-counts")[0]).toBe("2,0,0,0");
      expect(app.enabled("id:step-allow")).toBe(true);
      expect(app.enabled("id:step-refuse")).toBe(true);

      await app.press("id:step-refuse");
      expect(app.texts("id:step-counts")[0]).toBe("2,1,0,0");
      expect(app.enabled("id:step-allow")).toBe(false);
      expect(app.enabled("id:step-refuse")).toBe(false);
    });

    test("retry and undo appear only in their states", async () => {
      const app = await open(entry);
      for (const stateBtn of ["state-waiting", "state-running", "state-asking", "state-refused"]) {
        await app.press(`id:${stateBtn}`);
        expect(app.shows("id:step-retry")).toBe(false);
        expect(app.shows("id:step-undo")).toBe(false);
      }

      await app.press("id:state-failed");
      expect(app.shows("id:step-retry")).toBe(true);
      expect(app.shows("id:step-undo")).toBe(false);
      await app.press("id:step-retry");

      await app.press("id:state-done");
      expect(app.shows("id:step-retry")).toBe(false);
      expect(app.shows("id:step-undo")).toBe(true);
      await app.press("id:step-undo");
      expect(app.texts("id:step-counts")[0]).toBe("0,0,1,1");
    });
  });
}
