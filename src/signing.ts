import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-hook-signature";

export function signBody(body: string, secret: string): string {
  if (!secret) {
    throw new Error("secret must not be empty");
  }
  const digest = createHmac("sha256", secret).update(body, "utf8").digest("hex");
  return `sha256=${digest}`;
}

export function verifySignature(body: string, secret: string, signature: string): boolean {
  const expected = signBody(body, secret);
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(signature, "utf8");
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
