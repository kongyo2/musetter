import { NextRequest, NextResponse } from "next/server";

import { apiError } from "./apiResponse";
import { readJsonSafe } from "./body";
import { getDb, type Row } from "./db";
import { parseBoundedInt } from "./queryParams";

export * from "./db";
export { apiError };

export type In = URLSearchParams & Row;
type Err = (message: string, status?: number, code?: string) => Response;
export type Ctx = { params: Promise<Row> };

export const str = (x: unknown, d = "") => (typeof x === "string" ? x : d);
export const has = (x: unknown) => x != null && x !== "";
export const num = (x: unknown) => (typeof x === "number" ? x : null);
export const made = (x: unknown) => NextResponse.json(x, { status: 201 });
const query = (r: NextRequest) => new URL(r.url).searchParams as In;
export const page = (q: In, d: number, max: number, ...p: string[]) => {
  const g = (k: string) => (p.length ? p : [""]).map((x) => q.get(x + k)).find((v) => v !== null);
  return [parseBoundedInt(g("limit"), d, 1, max), parseBoundedInt(g("offset"), 0, 0, 1e6)] as const;
};
export const input = async (r: NextRequest) =>
  (r.method === "GET" || r.method === "HEAD" ? query(r) : await readJsonSafe(r)) as In;
const send = (x: unknown) => (x instanceof Response ? x : NextResponse.json(x));
export const guard = async (
  f: () => unknown,
  err: Err,
  other: (e: unknown) => Response = (e) => {
    throw e;
  },
) => {
  try {
    return send(await f());
  } catch (e) {
    return typeof e === "function" ? (e(err) as Response) : e instanceof Response ? e : other(e);
  }
};
export type Log = string | ((e: unknown) => void);
export const quiet = (label: string) => (e: unknown) =>
  process.env.NODE_ENV === "production"
    ? console.error(label + " occurred")
    : console.error(label + ":", e);
export const api =
  (log: Log, f: (r: NextRequest, p: Row, q: In) => unknown, message = "Internal server error") =>
  (r: NextRequest, c: Ctx) =>
    guard(
      async () => {
        await getDb();
        return f(r, await c?.params, query(r));
      },
      apiError,
      (e) => {
        if (typeof log === "string") console.error(log, e);
        else log(e);
        return apiError(message, 500);
      },
    );
