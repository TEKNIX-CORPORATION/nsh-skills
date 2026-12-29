/** Ed25519 signatures and checksums, with keys written as the 32 bytes they are, in base64. */
import { createHash, createPrivateKey, createPublicKey, sign as signWith, verify } from "node:crypto";

/** What stands before those bytes where a key is kept in a file. */
const PUBLIC = Buffer.from("302a300506032b6570032100", "hex");
const PRIVATE = Buffer.from("302e020100300506032b657004220420", "hex");
const raw = (key) => {
  const bytes = Buffer.from(key, "base64");
  // Of each key there is one way to write it: what is read as the same bytes and looks different is none.
  if (bytes.length !== 32 || bytes.toString("base64") !== key) throw new Error("no key");
  return bytes;
};
const secretKey = (key) => createPrivateKey({ key: Buffer.concat([PRIVATE, raw(key)]), format: "der", type: "pkcs8" });

export const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Whether whoever has the other half of `key` has signed exactly this text. Whatever is not even a key or a signature is no. */
export function verifies(key, text, signature) {
  try {
    return verify(null, Buffer.from(text, "utf8"), createPublicKey({ key: Buffer.concat([PUBLIC, raw(key)]), format: "der", type: "spki" }), Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

export const signed = (secret, text) => signWith(null, Buffer.from(text, "utf8"), secretKey(secret)).toString("base64");
export const publicOf = (secret) => createPublicKey(secretKey(secret)).export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
