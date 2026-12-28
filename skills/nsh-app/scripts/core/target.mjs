/**
 * The app that is meant by a folder: the one the folder lies in, or else the
 * only one below it, as people work from the top of their repository. Where
 * there are several below, they are named and none is taken.
 */
export async function appAt(apps, target) {
  const app = await apps.inspect(target);
  if (app.kind !== "none") return { app, several: [] };
  const below = await apps.below(target);
  return below.length === 1 ? { app: await apps.inspect(below[0]), several: [] } : { app, several: below };
}
