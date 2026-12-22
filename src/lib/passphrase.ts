import { randomBytes } from "crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function generatePassphrase(groups = 4, size = 4): string {
  const total = groups * size;
  const bytes = randomBytes(total);
  let raw = "";
  for (let i = 0; i < total; i++) {
    raw += ALPHABET[bytes[i] % 32];
  }
  return raw.replace(new RegExp(`(.{${size}})(?=.)`, "g"), "$1-");
}
