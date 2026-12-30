import { describe, expect, open, test } from "nsh/test";

type App = Awaited<ReturnType<typeof open>>;
type Part = ReturnType<App["layoutTree"]>[number];

function find(parts: Part[], testID: string): Part | null {
  for (const part of parts) {
    const found = part.testID === testID ? part : find(part.children, testID);
    if (found) {
      return found;
    }
  }
  return null;
}

/** What a box of `Media` holds at the moment. */
const held = (app: App, testID: string) => find(app.layoutTree(), testID)!.children.map((part) => part.type);

export function registerArrivalsTests(entry: string) {
  describe("Enter", () => {
    test("what comes in is there to be read and pressed at once, wherever it stands in a list", async () => {
      const app = await open(entry, { reducedMotion: false });
      await app.press("id:toggle");
      expect(["entered", "fourth", "thirteenth", "odd"].map((id) => app.texts(`id:${id}`)[0])).toEqual(["Something new", "row 0", "Far down", "Nowhere"]);
      expect(app.layout("id:entered")!.width).toBe(app.layout("id:made")!.width);
    });

    test("a row that shows another record is not made anew, and one that comes back is", async () => {
      const app = await open(entry);
      await app.press("id:toggle");
      expect(app.texts("id:made")[0]).toBe("made: 2");
      await app.press("id:move-rows");
      expect([app.texts("id:fourth")[0], app.texts("id:made")[0]]).toEqual(["row 1", "made: 2"]);
      await app.press("id:toggle");
      expect(app.shows("id:entered")).toBe(false);
      await app.press("id:toggle");
      expect(app.texts("id:made")[0]).toBe("made: 3");
    });

    test("a list of a thousand rows is whole", async () => {
      const app = await open(entry, { reducedMotion: false });
      await app.press("id:long");
      expect([app.texts("id:long-0")[0], app.texts("id:long-999")[0]]).toEqual(["Line 0", "Line 999"]);
    });
  });

  describe("DataState", () => {
    test("what has loaded changes in place, and comes in again only after it was gone", async () => {
      const app = await open(entry, { reducedMotion: false });
      const seen = () => [app.texts("id:data").join(" "), app.texts("id:made")[0]];
      expect(seen()).toEqual(["first", "made: 1"]);
      await app.press("id:change");
      expect(seen()).toEqual(["changed", "made: 1"]);
      await app.press("id:forget");
      expect(app.accessibility("id:data")!.children.map((part) => [part.role, part.busy])).toEqual([["status", true]]);
      await app.press("id:change");
      expect(seen()).toEqual(["changed", "made: 2"]);
    });

    test("whoever stands on the button to try again stays there while what was loaded goes and comes", async () => {
      const app = await open(entry, { platform: "macos" });
      const seen = () => [app.texts("id:retries")[0], app.shows("id:kept-notice"), app.texts("id:kept-content")[0]];
      await app.keyboard.press("tab");
      expect(seen()).toEqual(["retries: 0", true, "old"]);
      await app.keyboard.press("space");
      expect(seen()).toEqual(["retries: 1", true, undefined]);
      await app.keyboard.press("space");
      expect(seen()).toEqual(["retries: 2", true, "new"]);
      await app.keyboard.press("space");
      expect(seen()).toEqual(["retries: 3", true, undefined]);
    });

    test("what has loaded lies as the box says that it is in", async () => {
      const app = await open(entry);
      const [left, right] = [app.layout("id:left")!, app.layout("id:right")!];
      expect([left.y === right.y, right.x - left.x - left.width]).toEqual([true, 8]);
    });
  });

  describe("Media", () => {
    test("the box has its shape before anything is loaded, also where it is given none that makes sense", async () => {
      const app = await open(entry);
      expect(["picture", "plain", "clip", "clip-alone", "none"].map((id) => app.layout(`id:${id}`)!.height)).toEqual([180, 320, 180, 180, 180]);
      expect(["picture", "clip", "clip-alone", "none"].map((id) => held(app, id))).toEqual([["image"], ["image", "video"], ["video"], []]);
    });

    test("a picture says what it shows, and one that only decorates says nothing", async () => {
      const app = await open(entry);
      expect([app.accessibility("id:picture")?.role, app.accessibility("id:picture")?.label, app.accessibility("id:picture")?.children.length]).toEqual(["image", "A boat on a river", 0]);
      expect(app.accessibility("id:plain")).toBeNull();
    });

    test("a picture that cannot be loaded leaves its place, what it says and its clip, and another one is tried", async () => {
      const app = await open(entry);
      await app.failImages("https://pictures.test/one.png");
      expect([held(app, "picture"), held(app, "clip")]).toEqual([[], ["video"]]);
      expect([app.layout("id:picture")!.height, app.accessibility("id:picture")?.label, Boolean(app.viewStyle("id:picture")?.backgroundColor)]).toEqual([180, "A boat on a river", true]);
      await app.press("id:other-picture");
      expect(held(app, "picture")).toEqual(["image"]);
    });

    test("for people who asked for less motion a clip is its picture, and stays where it has none", async () => {
      const app = await open(entry, { reducedMotion: true });
      expect([held(app, "clip"), held(app, "clip-alone")]).toEqual([["image"], ["video"]]);
      await app.failImages("https://pictures.test/one.png");
      expect(held(app, "clip")).toEqual(["video"]);
    });
  });
}
