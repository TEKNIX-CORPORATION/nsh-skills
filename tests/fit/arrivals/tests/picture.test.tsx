import { open, test } from "nsh/test";

test("the same address, imported, and then the same once more", async () => {
  const app = await open("../Picture.tsx", { width: 400, height: 900 });
  await app.press("id:import");
  await app.press("id:import");
});
