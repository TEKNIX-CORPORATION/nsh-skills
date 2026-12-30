import { expect, test } from "nsh/test";
import { openAt } from "./open";

test("a trip is added", async () => {
  const app = await openAt("trips");
  await app.press("id:add");
  await app.waitFor("id:new-trip-from");
  await app.press("id:new-trip-submit");
  // The place it goes to is missing.
  await app.waitFor("text:Chưa nhập tới");
  await app.type("id:new-trip-to", "Vinh");
  await app.press("id:new-trip-submit");
  await app.waitFor("id:trips-there");
  expect(app.count("id:new-trip-to")).toBe(0);
});
