import { open } from "nsh/test";

/** Everything a place can be, by the word in the storage that makes it so, with the end of the name of what it shows then. */
export const STATES = [["", "there"], ["none", "none"], ["waiting", "waiting"], ["broken", "error"]] as const;

/** The sample at one of its places, with what is said there. */
export async function openAt(place: string, sample = "") {
  const app = await open("../App.tsx", { storage: { sample } });
  if (place !== "trips") await app.press(`id:go-${place}`);
  return app;
}
