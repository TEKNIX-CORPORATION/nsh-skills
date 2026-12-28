import { describe, expect, open, test } from "nsh/test";

export function registerCoreTests(entry: string) {
  describe("Behaviour 1: AppRoot focus, popups, and Escape", () => {
    test("pressing outside a focused field blurs it and pressing another field moves focus", async () => {
      const app = await open(entry);
      await app.type("id:field-a", "alpha");
      expect(app.texts("id:focus-status")[0]).toBe("Focus: field-a | Blurs: 0");

      await app.type("id:field-b", "beta");
      expect(app.texts("id:focus-status")[0]).toBe("Focus: field-b | Blurs: 1");
      expect(app.value("id:field-a")).toBe("alpha");
      expect(app.value("id:field-b")).toBe("beta");

      await app.press("id:outside-tap");
      expect(app.texts("id:focus-status")[0]).toBe("Focus: none | Blurs: 2");

      await app.type("id:field-a", "!");
      expect(app.texts("id:focus-status")[0]).toBe("Focus: field-a | Blurs: 2");
      await app.touch([
        { id: 0, actions: [{ type: "down", target: "id:outside-inert" }, { type: "up" }] },
      ]);
      expect(app.texts("id:focus-status")[0]).toBe("Focus: none | Blurs: 3");
    });

    test("pressing outside closes open popups and Escape closes only the top-most popup", async () => {
      const app = await open(entry);
      await app.press("id:open-p1");
      expect(app.shows("id:popup-1")).toBe(true);
      await app.press("id:outside-tap");
      expect(app.shows("id:popup-1")).toBe(false);

      await app.press("id:open-p1");
      await app.press("id:open-p2");
      expect(app.shows("id:popup-1")).toBe(true);
      expect(app.shows("id:popup-2")).toBe(true);

      await app.keyboard.press("escape");
      expect(app.shows("id:popup-2")).toBe(false);
      expect(app.shows("id:popup-1")).toBe(true);

      await app.keyboard.press("escape");
      expect(app.shows("id:popup-1")).toBe(false);
    });
  });

  describe("Behaviour 2: SearchInput", () => {
    test("uses placeholder as accessibility label and shows clear button only with text", async () => {
      const app = await open(entry);
      const node = app.accessibility("id:search-input");
      expect(node?.label).toBe("Search items");
      expect(app.shows("id:search-input-clear")).toBe(false);
      expect(app.texts("id:forms-section").join(" ")).not.toContain("Search items");

      await app.type("id:search-input", "Ễ Ậ Ử Ỹ query");
      expect(app.value("id:search-input")).toBe("Ễ Ậ Ử Ỹ query");
      expect(app.shows("id:search-input-clear")).toBe(true);

      await app.press("id:search-input-clear");
      expect(app.value("id:search-input")).toBe("");
      expect(app.shows("id:search-input-clear")).toBe(false);
    });
  });

  describe("Behaviour 7 & 8: Stacked diacritics, 360px wrapping, and non-color tones", () => {
    test("diacritics are unclipped and long labels at 360px do not overlap or push controls", async () => {
      const app = await open(entry, { width: 360, height: 800 });
      const scroller = app.layout("id:gallery-scroll")!;
      const sectionBox = app.layout("id:typography-section")!;
      if (sectionBox.y > scroller.y + 20) {
        await app.scroll("id:gallery-scroll", sectionBox.y - scroller.y - 20);
      }

      for (const id of ["diacritic-title", "diacritic-body", "diacritic-label", "diacritic-caption"]) {
        const span = app.spanStyle(`id:${id} >> text:Ễ`);
        const box = app.layout(`id:${id}`);
        expect(span.lineHeight).toBeDefined();
        expect(span.lineHeight!).toBeGreaterThan(span.fontSize * 1.4);
        expect(box).not.toBeNull();
        expect(box!.clipped).toBe(false);
        expect(box!.height).toBeGreaterThanOrEqual(span.lineHeight! - 0.5);
      }

      if (app.layout("id:settings-action")?.clipped) {
        await app.scroll("id:gallery-scroll", 240);
      }

      const headerBtn = app.layout("id:long-header-action");
      expect(headerBtn).not.toBeNull();
      expect(headerBtn!.clipped).toBe(false);
      expect(headerBtn!.x + headerBtn!.width).toBeLessThanOrEqual(360);

      const settingsBtn = app.layout("id:settings-action");
      expect(settingsBtn).not.toBeNull();
      expect(settingsBtn!.clipped).toBe(false);
      expect(settingsBtn!.x + settingsBtn!.width).toBeLessThanOrEqual(360);
    });

    test("status chips and error states convey tones beyond colour alone", async () => {
      const app = await open(entry);
      expect(app.accessibility("id:chip-neutral")?.label).toContain("Neutral:");
      expect(app.accessibility("id:chip-info")?.label).toContain("Info:");
      expect(app.accessibility("id:chip-success")?.label).toContain("Success:");
      expect(app.accessibility("id:chip-warning")?.label).toContain("Warning:");
      expect(app.accessibility("id:chip-danger")?.label).toContain("Danger:");

      await app.press("Retry");
      expect(app.texts("id:retry-count")[0]).toBe("Retries: 1");
    });
  });
}
