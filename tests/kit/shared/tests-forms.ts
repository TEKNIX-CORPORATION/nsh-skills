import { describe, expect, open, test } from "nsh/test";

export function registerFormTests(entry: string) {
  describe("Behaviour 3: FormDialog", () => {
    test("opens centered, focuses first field, footer on right, Escape closes", async () => {
      const app = await open(entry, { platform: "macos", width: 800, height: 700 });
      await app.press("id:open-form-btn");
      expect(app.shows("id:form-dialog")).toBe(true);

      const dialogBox = app.layout("id:form-dialog")!;
      expect(dialogBox.x).toBeGreaterThan(50);
      expect(dialogBox.y).toBeGreaterThan(50);

      const cancelBox = app.layout("id:form-dialog-cancel")!;
      const submitBox = app.layout("id:form-dialog-submit")!;
      expect(cancelBox.x).toBeLessThan(submitBox.x);
      expect(Math.abs(cancelBox.y - submitBox.y)).toBeLessThanOrEqual(4);
      expect(submitBox.x).toBeGreaterThan(dialogBox.x + dialogBox.width / 2);

      await app.keyboard.press("a");
      expect(app.value("id:f0")).toContain("a");

      await app.keyboard.press("escape");
      expect(app.shows("id:form-dialog")).toBe(false);
    });

    test("Enter submits, pending blocks double submit, rejected submit preserves typed draft", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:open-fail-form-btn");
      await app.clear("id:f0");
      await app.type("id:f0", "Typed Draft Value");
      await app.submit("id:f0");

      expect(app.accessibility("id:form-dialog-submit")?.busy).toBe(true);
      expect(app.enabled("id:form-dialog-submit")).toBe(false);
      await expect(app.press("id:form-dialog-submit")).rejects.toMatchObject({
        code: "ERR_NSH_TEST_DISABLED",
      });
      await app.submit("id:f0");

      await app.clock!.runFor(350);
      expect(app.shows("id:form-dialog")).toBe(true);
      expect(app.value("id:f0")).toBe("Typed Draft Value");
      expect(app.texts("id:form-dialog").join(" ")).toContain("Server rejected request");
      expect(app.texts("id:form-stats")[0]).toContain("Submits: 1");
    });

    test("underlying data change while typing does not reset draft, and backdrop press does not close", async () => {
      const app = await open(entry, { clock: {} });
      await app.press("id:open-form-btn");
      await app.clear("id:f0");
      await app.type("id:f0", "Kept User Input");

      await expect(app.press("id:outside-tap")).rejects.toMatchObject({
        code: "ERR_NSH_TEST_COVERED",
      });
      expect(app.shows("id:form-dialog")).toBe(true);

      await app.press("id:mutate-inside-form");
      expect(app.texts("id:form-stats")[0]).toContain("Source: Mutated External Name");
      expect(app.value("id:f0")).toBe("Kept User Input");

      await app.press("id:form-dialog-submit");
      await app.clock!.runFor(350);
      expect(app.shows("id:form-dialog")).toBe(false);
      expect(app.texts("id:form-stats")[0]).toContain("Last: Kept User Input");
    });

    test("lays out six fields in one column when narrow and two columns when wide", async () => {
      const app = await open(entry, { width: 360, height: 800 });
      await app.press("id:open-6field-btn");
      expect(app.shows("id:six-dialog")).toBe(true);

      const narrow0 = app.layout("id:g0")!;
      const narrow1 = app.layout("id:g1")!;
      expect(Math.abs(narrow0.x - narrow1.x)).toBeLessThanOrEqual(2);
      expect(narrow0.y).toBeLessThan(narrow1.y);

      await app.setViewport(800, 800);
      const wide0 = app.layout("id:g0")!;
      const wide1 = app.layout("id:g1")!;
      expect(wide0.x).toBeLessThan(wide1.x);
      expect(Math.abs(wide0.y - wide1.y)).toBeLessThanOrEqual(2);
    });
  });

  describe("Behaviour 4: SecretField", () => {
    test("masks by default, reveals on toggle, re-masks on blur or unmount, and never leaks value", async () => {
      const app = await open(entry);
      expect(app.accessibility("id:secret-field-reveal")?.label).toBe("Show value");

      await app.type("id:secret-field", "-extra");
      await app.press("id:secret-field-reveal");
      expect(app.accessibility("id:secret-field-reveal")?.label).toBe("Hide value");

      await app.press("id:outside-tap");
      expect(app.accessibility("id:secret-field-reveal")?.label).toBe("Show value");

      await app.press("id:secret-field-reveal");
      expect(app.accessibility("id:secret-field-reveal")?.label).toBe("Hide value");
      await app.press("id:toggle-secret-mount");
      expect(app.shows("id:secret-field")).toBe(false);
      await app.press("id:toggle-secret-mount");
      expect(app.accessibility("id:secret-field-reveal")?.label).toBe("Show value");

      const secret = "s3cr3t-value-xyz";
      expect(JSON.stringify(app.accessibility())).not.toContain(secret);
      expect(JSON.stringify(app.layoutTree())).not.toContain(secret);
      expect(app.texts().join(" ")).not.toContain(secret);
    });
  });

  describe("Behaviour 9: Popups inside a dialog", () => {
    test("Escape closes inner popup first and dialog on the next press", async () => {
      const app = await open(entry);
      await app.press("id:open-plain-dialog-btn");
      expect(app.shows("id:plain-dialog")).toBe(true);

      await app.press("id:dialog-popup-trigger");
      expect(app.shows("id:dialog-inner-popup")).toBe(true);

      await app.keyboard.press("escape");
      expect(app.shows("id:dialog-inner-popup")).toBe(false);
      expect(app.shows("id:plain-dialog")).toBe(true);

      await app.keyboard.press("escape");
      expect(app.shows("id:plain-dialog")).toBe(false);
    });
  });
}
