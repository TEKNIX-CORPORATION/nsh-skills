/** What the owner's tools do on this machine and must not leave half done. */
import { randomUUID } from "node:crypto";
import { closeSync, fsyncSync, openSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { Stop } from "./core.mjs";

/** The file is the old one or the new one, whenever the power goes off. What is not finished yet lies beside it, on the same disk, where `.gitignore` knows it. */
export function writeWhole(file, text) {
  const draft = `${file}.${randomUUID()}.tmp`;
  const handle = openSync(draft, "wx", 0o600);
  try {
    writeFileSync(handle, text);
    fsyncSync(handle);
  } finally {
    closeSync(handle);
  }
  renameSync(draft, file);
}

/** Only one of these tools at a time: two would make two drafts, or write over what the other has written. A port is held by one program and is free once that has ended, however it ended. Gives what ends it. */
export function alone({ port = 28_461 } = {}) {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy());
    server.on("error", (error) => reject(error.code === "EADDRINUSE" ? new Stop(`another one is at it, or some program holds port ${port}`) : error));
    server.listen({ port, host: "127.0.0.1", exclusive: true }, () => resolve(() => new Promise((ended) => server.close(ended))));
  });
}
