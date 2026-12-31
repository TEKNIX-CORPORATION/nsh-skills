import { describe, expect, open, test } from "nsh/test";

/** `version` is written out by whoever calls this, and is what `nsh.json` beside the app says. */
export function registerShipTests(entry: string, version: string) {
  describe("the version and the updates", () => {
    test("the row shows the number of nsh.json", async () => {
      const app = await open(entry);
      expect(app.texts("id:version")).toEqual([`Version${version}`]);
    });

    test("while updates are not set up there is no button and no word of them, also for an app that hands one over", async () => {
      const app = await open(entry);
      expect(app.texts("id:version-offered")).toEqual([`Version${version}`]);
      expect(app.layout("id:offered")).toBeNull();
      // The button would be seen: with updates that are there it is, and works.
      expect(app.texts("id:version-pretended")).toEqual([`Version${version}Check for updates`]);
      await app.press("id:pretended");
      expect(app.texts("id:pressed")[0]).toBe("1");
      // And nothing is invented for an app that hands none over.
      expect(app.texts("id:version-bare")).toEqual([`Version${version}`]);
    });

    test("the button comes and goes with what brings the updates", async () => {
      const app = await open(entry);
      expect(app.layout("id:later")).toBeNull();
      await app.press("id:switch");
      expect(app.texts("id:version-later")).toEqual([`Version${version}Check for updates`]);
      await app.press("id:switch");
      expect(app.layout("id:later")).toBeNull();
    });

    test("asked at once and again, they say `not_set_up`, send nothing and keep nothing", async () => {
      const app = await open(entry, { storage: { mine: "as it was" } });
      const sent = app.requests().length;
      await app.press("id:ask");
      const none = { code: "not_set_up" };
      expect(JSON.parse(app.texts("id:answers")[0])).toEqual([false, none, none, none]);
      expect(app.requests().length).toBe(sent);
      expect(sent).toBe(0);
      expect(app.storage()).toEqual({ mine: "as it was" });
    });

    test("a narrow window and large text: the whole number stays on the screen", async () => {
      const app = await open(entry, { width: 320, height: 700, fontScale: 2 });
      const row = app.layout("id:version")!;
      expect(row.x).toBeGreaterThanOrEqual(0);
      expect(row.x + row.width).toBeLessThanOrEqual(320);
      const number = app.layout(`id:version >> text:${version}`)!;
      expect(number.x + number.width).toBeLessThanOrEqual(320);
      expect(number.width).toBeGreaterThan(0);
    });
  });
}
