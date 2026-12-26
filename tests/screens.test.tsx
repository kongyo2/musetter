// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { Feed } from "@/components/Feed";

vi.mock("next/navigation", () => {
  const router = { push: () => {}, replace: () => {}, back: () => {} };
  return { useRouter: () => router };
});
vi.mock("@/components/layout/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/layout/RightSidebar", () => ({ RightSidebar: () => null }));
vi.mock("@/components/layout/MobileNav", () => ({ MobileNav: () => null }));
vi.mock("@/components/layout/MobileHeader", () => ({ MobileHeader: () => null }));
vi.mock("@/components/PostCard", () => ({
  card: (p: { id: number; content: string }, extra?: { onDelete?: () => void }) => (
    <article key={p.id} onClick={extra?.onDelete}>
      {p.content}
    </article>
  ),
}));

type Pending = { url: string; resolve: (r: unknown) => void };
let pending: Pending[] = [];
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;

const show = (node: ReactNode) => act(async () => root.render(node));
const asked = (part: string) => pending.some((p) => p.url.includes(part));
const answer = (part: string, body: unknown, status = 200) => {
  const i = pending.findIndex((p) => p.url.includes(part));
  if (i < 0) throw new Error(`${part} は待っていません: ${pending.map((p) => p.url)}`);
  const [{ resolve }] = pending.splice(i, 1);
  return act(async () =>
    resolve({ ok: status < 400, status, json: async () => structuredClone(body) }),
  );
};
const click = (text: string, tag = "button") =>
  act(async () => {
    const found = [...page.querySelectorAll<HTMLElement>(tag)].find((e) =>
      e.textContent?.includes(text),
    );
    if (!found) throw new Error(`「${text}」がありません: ${page.textContent}`);
    found.click();
  });
const posts = (name: string, from = 1, to = 20) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ id: from + i, content: name + (from + i) }));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", (url: string) => new Promise((resolve) => pending.push({ url, resolve })));
  localStorage.clear();
  pending = [];
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
});

describe("タイムライン", () => {
  const scroll = () => act(async () => void window.dispatchEvent(new Event("scroll")));
  test("投稿を消して読み直したら、続きは 2 ページ目から読む", async () => {
    await show(<Feed />);
    await answer("page=1", posts("投稿"));
    for (const n of [2, 3]) {
      await scroll();
      await answer("page=" + n, posts("投稿", n * 20 - 19, n * 20));
    }
    await click("投稿5", "article");
    await answer("page=1", posts("投稿"));
    await scroll();
    expect(asked("page=2")).toBe(true);
  });
});
