import { randomBytes } from "crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function generateAccountNumber(): string {
  const bytes = randomBytes(12);
  let raw = "";
  for (let i = 0; i < 12; i++) {
    raw += ALPHABET[bytes[i] % 32];
  }
  return formatAccountNumber(raw);
}

function formatAccountNumber(input: string): string {
  const raw = input.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  return raw.replace(/(.{4})(?=.)/g, "$1-");
}

export function normalizeAccountNumber(input: string): string {
  return input
    .replace(/[\s_\-]/g, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

export function syntheticEmailFor(accountNumber: string): string {
  return `acct_${normalizeAccountNumber(accountNumber).toLowerCase()}@musetter.local`;
}
