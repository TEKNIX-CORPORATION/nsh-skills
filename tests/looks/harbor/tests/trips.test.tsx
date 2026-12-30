import { test } from "nsh/test";
import { openAt, STATES } from "./open";

for (const [sample, shown] of STATES) {
  test("trips, " + shown, async () => {
    const app = await openAt("trips", sample);
    await app.waitFor("id:trips-" + shown);
  });
}
