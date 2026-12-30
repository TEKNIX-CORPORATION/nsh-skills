import { test } from "nsh/test";
import { openAt, STATES } from "./open";

for (const [sample, shown] of STATES) {
  test("reports, " + shown, async () => {
    const app = await openAt("reports", sample);
    await app.waitFor("id:reports-" + shown);
  });
}
