import { open, test } from "nsh/test";

test("what comes, goes and comes again", async () => {
  const app = await open("../Loaded.tsx", { width: 400, height: 900, reducedMotion: false });
  await app.press("id:come");
  await app.press("id:forget");
  await app.press("id:flash");
  await app.press("id:come");
});
