import { test } from "nsh/test";
import { openAt, STATES } from "./open";

for (const [sample, shown] of STATES) {
  test("drivers, " + shown, async () => {
    const app = await openAt("drivers", sample);
    await app.waitFor("id:drivers-" + shown);
  });
}
