import { describe, expect, open, test } from "nsh/test";

export function registerActionTests(entry: string) {
  describe("Behaviour 5: CopyButton", () => {
    test("copies, shows check for 2s without flicker on rapid press, and unmounts safely", async () => {
      const app = await open(entry, { clock: {} });
      expect(app.accessibility("id:copy-btn")?.label).toBe("Copy");

      await app.press("id:copy-btn");
      expect(app.clipboard()).toBe("copy-payload-Ễ-Ậ");
      expect(app.accessibility("id:copy-btn")?.label).toBe("Copied");

      await app.clock!.runFor(500);
      await app.press("id:copy-btn");
      expect(app.accessibility("id:copy-btn")?.label).toBe("Copied");

      await app.clock!.runFor(1600);
      expect(app.accessibility("id:copy-btn")?.label).toBe("Copied");

      await app.clock!.runFor(500);
      expect(app.accessibility("id:copy-btn")?.label).toBe("Copy");

      await app.press("id:copy-btn");
      expect(app.accessibility("id:copy-btn")?.label).toBe("Copied");
      await app.press("id:toggle-copy-mount");
      expect(app.shows("id:copy-btn")).toBe(false);
      await app.clock!.runFor(2500);
      expect(app.shows("id:copy-btn")).toBe(false);
    });
  });

  describe("Behaviour 6: ConfirmButton", () => {
    test("arms on first press, ignores double press <400ms, confirms >=400ms, resets after 4s or outside press", async () => {
      const app = await open(entry, { clock: {} });
      expect(app.texts("id:confirm-btn")[0]).toBe("Delete Item");

      await app.press("id:confirm-btn");
      expect(app.texts("id:confirm-btn")[0]).toBe("Confirm?");
      expect(app.texts("id:action-stats")[0]).toContain("Confirms: 0");

      await app.clock!.runFor(150);
      await app.press("id:confirm-btn");
      expect(app.texts("id:confirm-btn")[0]).toBe("Confirm?");
      expect(app.texts("id:action-stats")[0]).toContain("Confirms: 0");

      await app.clock!.runFor(350);
      await app.press("id:confirm-btn");
      expect(app.texts("id:confirm-btn")[0]).toBe("Delete Item");
      expect(app.texts("id:action-stats")[0]).toContain("Confirms: 1");

      await app.press("id:confirm-btn");
      expect(app.texts("id:confirm-btn")[0]).toBe("Confirm?");
      await app.clock!.runFor(4100);
      expect(app.texts("id:confirm-btn")[0]).toBe("Delete Item");
      expect(app.texts("id:action-stats")[0]).toContain("Confirms: 1");

      await app.press("id:confirm-btn");
      expect(app.texts("id:confirm-btn")[0]).toBe("Confirm?");
      await app.press("id:outside-tap");
      expect(app.texts("id:confirm-btn")[0]).toBe("Delete Item");
      expect(app.texts("id:action-stats")[0]).toContain("Confirms: 1");
    });
  });
}
