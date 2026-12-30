import { test } from "nsh/test";
import { openAt } from "./open";

test("settings, there", async () => {
  const app = await openAt("settings");
  await app.waitFor("id:settings-there");
  await app.press("id:tell-daily");
});
