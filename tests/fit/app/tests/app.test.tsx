import { expect, open, test } from "nsh/test";
import { start } from "./start";

test("everything that is right", async () => {
  const app = await start();
  await app.press("id:ask");
  expect(app.texts()).toContain("Are you sure?");
});

test("the mistakes", async () => {
  const app = await open("../App.tsx", { platform: "macos" });
  await app.setViewport(1400, 900);
  await app.press("id:next");
  expect(app.texts()).toContain("Unknown");
});

test("a window the test makes smaller, and what comes a while later", async () => {
  const app = await open("../App.tsx", { platform: "macos", clock: {}, network: "live" });
  await app.setViewport(440, 500);
  await app.press("id:more");
  await app.clock!.runFor(200);
});

test("for another kind of device", async () => {
  const app = await open("../App.tsx", { platform: "ios", width: 200, height: 200 });
  expect(app.texts()).toContain("Next");
});
