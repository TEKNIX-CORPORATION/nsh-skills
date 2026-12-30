import { open, test } from "nsh/test";

test("the first screen", async () => {
  await open("../App.tsx");
});

test("a fold of the test's own, at a size it does not say", async () => {
  const app = await open("../App.tsx", { platform: "ios", reservedRegions: [{ kind: "division", bounds: { origin: { x: 0, y: 0 }, size: { width: 90, height: 2000 } } }] });
  await app.setReservedRegions([]);
});
