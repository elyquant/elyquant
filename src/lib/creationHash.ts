import { createHash } from "node:crypto";

/** sha256 over the creation code bytes (hex-decoded, not the hex text): the digest `sha256sum` gives for the raw bytecode. */
export function creationSha256(hex: string): string {
  const body = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (body.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(body)) throw new Error("creation code is not even-length hex");
  return createHash("sha256").update(Buffer.from(body, "hex")).digest("hex");
}
