import { test } from "nsh/test";
import { openAt, STATES } from "./open";

for (const [sample, shown] of STATES) {
  test("trip, " + shown, async () => {
    const app = await openAt("trips", sample && `trip:${sample}`);
    await app.press("id:trip-0");
    await app.waitFor("id:trip-" + shown);
    await app.press("id:back");
    await app.waitFor("id:trips-there");
  });
}
