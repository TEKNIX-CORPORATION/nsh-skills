import { describe, expect, open, test } from "nsh/test";

/** The worst input for each block, written apart from the kit itself. */
export function registerEdgeTests(entry: string) {
  const log = (app: Awaited<ReturnType<typeof open>>) => app.texts("id:log")[0];

  describe("CopyButton", () => {
    test("says so when the clipboard refuses, and never claims to have copied", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:copy-breaks");
      await app.press("id:copy");
      await app.clock!.runFor(10);
      expect(app.accessibility("id:copy")?.label).toBe("Could not copy");
      expect(log(app)).toBe("log: ");
      await app.clock!.runFor(2100);
      expect(app.accessibility("id:copy")?.label).toBe("Copy");
    });

    test("a slow clipboard: two presses give one answer, and none after the button is gone", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:copy-slow");
      await app.press("id:copy");
      await app.clock!.runFor(300);
      await app.press("id:copy");
      await app.clock!.runFor(300);
      expect(app.accessibility("id:copy")?.label).toBe("Copy");
      await app.clock!.runFor(300);
      expect(app.accessibility("id:copy")?.label).toBe("Copied");
      expect(log(app)).toBe("log: copied");
      await app.clock!.runFor(2100);
      await app.press("id:copy");
      await app.press("id:unmount");
      await app.clock!.runFor(3000);
      expect(log(app)).toBe("log: copied");
    });
  });

  describe("SecretField", () => {
    const shown = (app: Awaited<ReturnType<typeof open>>) => app.accessibility("id:key-reveal")?.label === "Hide value";

    test("it stays readable while it is typed in, and hides when another field is used", async () => {
      const app = await open(entry);
      await app.press("id:key-reveal");
      await app.type("id:key", "!");
      expect(shown(app)).toBe(true);
      await app.type("id:find", "d");
      expect(shown(app)).toBe(false);
      expect(app.value("id:key")).toContain("hunter2");
    });
  });

  describe("SearchInput", () => {
    test("typing goes on after the text was cleared", async () => {
      const app = await open(entry, { platform: "macos" });
      await app.type("id:find", "d");
      await app.press("id:find-clear");
      expect(app.value("id:find")).toBe("");
      await app.keyboard.press("x");
      expect(app.value("id:find")).toBe("x");
    });
  });

  describe("ConfirmButton", () => {
    test("asking on one takes back the question on the other", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:first");
      expect(app.texts("id:first")[0]).toBe("Confirm?");
      await app.press("id:second");
      expect(app.texts("id:first")[0]).toBe("Delete one");
      expect(app.texts("id:second")[0]).toBe("Confirm?");
      await app.clock!.runFor(500);
      await app.press("id:second");
      expect(log(app)).toBe("log: second");
    });

    test("one that is disabled while it asks confirms nothing", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:first");
      await app.press("id:lock");
      await app.clock!.runFor(500);
      await expect(app.press("id:first")).rejects.toMatchObject({ code: "ERR_NSH_TEST_DISABLED" });
      expect(app.texts("id:first")[0]).toBe("Delete one");
      expect(log(app)).toBe("log: ");
    });

    test("one that goes away while it asks leaves nothing behind", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:first");
      await app.press("id:unmount");
      await app.clock!.runFor(5000);
      await app.press("id:unmount");
      expect(app.texts("id:first")[0]).toBe("Delete one");
    });
  });

  describe("FormDialog", () => {
    const fill = async (app: Awaited<ReturnType<typeof open>>, name: string) => {
      await app.press("id:open-form");
      await app.type("id:name", name);
    };

    test("missing and wrong values are named, nothing is sent, nothing typed is lost", async () => {
      const app = await open(entry);
      await app.press("id:open-form");
      await app.type("id:size", "ten");
      await app.press("id:form-submit");
      const text = app.texts("id:form").join(" ");
      expect(text).toContain("Name is required");
      expect(text).toContain("Digits only");
      expect(app.value("id:size")).toBe("ten");
      expect(log(app)).toBe("log: ");
      await app.type("id:name", "   ");
      await app.press("id:form-submit");
      expect(log(app)).toBe("log: ");
    });

    test("the buttons at its foot stay in it in a narrow window with large text", async () => {
      const app = await open(entry, { width: 320, height: 800, fontScale: 2 });
      await app.press("id:open-wordy");
      const form = app.layout("id:wordy")!;
      for (const name of ["wordy-cancel", "wordy-submit"]) {
        const button = app.layout(`id:${name}`)!;
        expect(button.x).toBeGreaterThanOrEqual(form.x - 0.5);
        expect(button.x + button.width).toBeLessThanOrEqual(form.x + form.width + 0.5);
      }
    });

    test("a save that fails after the dialog was closed does not come back in the next one", async () => {
      const app = await open(entry);
      await fill(app, "old");
      await app.submit("id:name");
      await app.press("id:form-cancel");
      expect(log(app)).toBe("log: save old, closed");
      await app.press("id:reject");
      await fill(app, "new");
      expect(app.value("id:name")).toBe("new");
      expect(app.texts("id:form").join(" ")).not.toContain("Too late");
      expect(app.enabled("id:form-submit")).toBe(true);
    });

    test("a save that succeeds late does not close the dialog opened since", async () => {
      const app = await open(entry, { clock: {} });
      await fill(app, "old");
      await app.submit("id:name");
      await app.keyboard.press("escape");
      await app.press("id:settle");
      await fill(app, "new");
      await app.clock!.runFor(100);
      expect(app.shows("id:form")).toBe(true);
      expect(log(app)).toBe("log: save old, closed");
    });

    test("Enter and a press at once send one save", async () => {
      const app = await open(entry);
      await fill(app, "once");
      await Promise.all([app.submit("id:name"), app.submit("id:name")]);
      expect(log(app)).toBe("log: save once");
    });
  });

  describe("Too little room", () => {
    test("long text stays inside its place, with nothing cut from its height", async () => {
      const app = await open(entry, { width: 360, height: 900 });
      const place = app.layout("id:narrow")!;
      for (const id of ["long-chip", "long-empty"]) {
        const box = app.layout(`id:${id}`)!;
        expect(box.x + box.width).toBeLessThanOrEqual(place.x + place.width + 0.5);
      }
      expect(app.accessibility("id:long-chip")?.label).toContain("and then some more");
    });

    test("a long dialog title leaves the close button in the window", async () => {
      const app = await open(entry, { width: 360, height: 900 });
      await app.press("id:open-long");
      const box = app.layout("id:long-dialog")!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      await app.press("label:Close");
      expect(app.shows("id:long-dialog")).toBe(false);
    });
  });
}
