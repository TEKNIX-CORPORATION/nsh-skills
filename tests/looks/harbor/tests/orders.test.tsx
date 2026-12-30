import { test } from "nsh/test";
import { openAt, STATES } from "./open";

for (const [sample, shown] of STATES) {
  test("orders, " + shown, async () => {
    const app = await openAt("orders", sample);
    await app.waitFor("id:orders-" + shown);
  });
}
