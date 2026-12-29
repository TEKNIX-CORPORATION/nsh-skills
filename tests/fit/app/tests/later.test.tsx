import { expect, open, test } from "nsh/test";

test("a list with a long name in it, and a module that is only loaded here", async () => {
  const { WIDEST } = await import("./widest");
  const app = await open("../App.tsx", { platform: "macos" });
  await app.press("id:branches");
  expect(app.texts().some((text) => text.length > WIDEST)).toBe(true);
});

test("a button that has another name in a narrow window", async () => {
  const app = await open("../App.tsx", { platform: "macos" });
  await app.press("id:nav-ask");
});
