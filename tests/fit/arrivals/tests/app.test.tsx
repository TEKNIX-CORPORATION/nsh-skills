import { open, test } from "nsh/test";

test("with motion", async () => {
  const app = await open("../App.tsx", { width: 400, height: 900, reducedMotion: false });
  await app.press("id:show");
  await app.press("id:rename");
  await app.setLifecycle("inactive");
  await app.setLifecycle("background");
  await app.setLifecycle("active");
  await app.press("id:away");
});

test("with less motion", async () => {
  const app = await open("../App.tsx", { width: 400, height: 900, reducedMotion: true });
  await app.press("id:show");
});
