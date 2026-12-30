import { open, test } from "nsh/test";

for (const name of ["timing", "spring", "loop", "reset", "panel", "card", "bounds", "bounce", "update", "late"]) {
  test(name, async () => {
    const app = await open("../App.tsx");
    await app.press(`id:${name}`);
  });
}

test("carried", async () => {
  const app = await open("../App.tsx");
  await app.press("id:soon");
  // It has begun to move, and this does not wait until that is over.
  await app.waitFor("text:begun");
  await app.press("id:carried");
});

const calm = (name: string) => `${name}, as it hangs in the hall`;
// nsh-app: allow arrives_still because the person wants a still board
test(calm("board"), async () => {
  const app = await open("../App.tsx");
  await app.press("id:quiet");
});
