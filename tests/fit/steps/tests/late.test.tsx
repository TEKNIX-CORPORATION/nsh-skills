import { beforeAll, open, test } from "nsh/test";

let app: Awaited<ReturnType<typeof open>>;
beforeAll(async () => {
  app = await open("../App.tsx", { width: 400, height: 600 });
});

test("comes to its end", async () => {
  await app.press("id:late");
});

// Its time is over long before it is, and it goes on: what it does may come at any time after that.
test("takes too long", async () => {
  await new Promise((done) => setTimeout(done, 5000));
}, 200);
