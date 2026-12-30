import { open, test } from "nsh/test";

test("the only screen", async () => {
  await open("../App.tsx");
});
