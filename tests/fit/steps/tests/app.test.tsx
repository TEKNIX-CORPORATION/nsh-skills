import { afterEach, beforeEach, open, test, type App } from "nsh/test";

let app: App;
beforeEach(async () => {
  app = await open("../App.tsx", { width: 500, height: 900 });
});
afterEach(async () => {
  await app.press("id:reset");
});

test("two at once", async () => {
  const other = await open("../App.tsx", { width: 500, height: 900 });
  await app.press("id:late");
  await other.press("id:now");
  await app.wait(150);
});

test("one beside the other", async () => {
  const never = app.waitFor("text:never", { timeout: 200 }).catch(() => {});
  await app.press("id:now");
  app.count("text:never");
  await never;
});

test("signs", async () => {
  await app.press("id:signs");
});

test("a dialog that is sent away", async () => {
  await app.press("id:ask");
  await app.keyboard.press("escape");
  await app.waitFor("text:Really?", { state: "gone" });
  await app.press("id:signs");
});

test("many alike", async () => {
  const others = [await open("../App.tsx", { width: 500, height: 900 }), await open("../App.tsx", { width: 500, height: 900 })];
  for (const one of others) {
    await one.press("id:late");
    await one.wait(150);
  }
});
