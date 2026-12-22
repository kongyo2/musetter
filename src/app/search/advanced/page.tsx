"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Back } from "@/components/base";
import { NARROW, Shell, STICKY } from "@/components/Shell";

const each =
    (f: (word: string) => string, by = " ") =>
    (v: string) =>
      v.split(" ").map(f).join(by),
  bare = (prefix: string) => (v: string) => prefix + v.replace("@", ""),
  wrap = (prefix: string) => (v: string) => prefix + v;
const GROUPS: [string, string, [string, string, (v: string) => string][]][] = [
  [
    "キーワード",
    "",
    [
      ["次のキーワードをすべて含む", "例: 猫 犬", wrap("")],
      ["次のフレーズを含む", "例: かわいい猫", (v) => `"${v}"`],
      [
        "次のキーワードのいずれかを含む",
        "例: 猫 犬 うさぎ",
        (v) => `(${each((w) => w, " OR ")(v)})`,
      ],
      ["次のキーワードを含まない", "例: 広告 PR", each((w) => "-" + w)],
      ["ハッシュタグ", "例: #猫 #ねこ", each((w) => (w.startsWith("#") ? w : "#" + w))],
    ],
  ],
  [
    "アカウント",
    "",
    [
      ["次のアカウントから", "例: @username", bare("from:")],
      ["次のアカウント宛て", "例: @username", bare("to:")],
      ["次のアカウントへのメンション", "例: @username", bare("@")],
    ],
  ],
  [
    "エンゲージメント",
    "grid grid-cols-3 gap-4",
    [
      ["最小返信数", "0", wrap("min_replies:")],
      ["最小いいね数", "0", wrap("min_faves:")],
      ["最小リポスト数", "0", wrap("min_retweets:")],
    ],
  ],
  [
    "日付",
    "grid grid-cols-2 gap-4",
    [
      ["開始日", "start-date", wrap("since:")],
      ["終了日", "end-date", wrap("until:")],
    ],
  ],
];

export default function AdvancedSearchPage() {
  const router = useRouter(),
    [values, setValues] = useState<Record<string, string>>({}),
    query = GROUPS.flatMap((g) => g[2])
      .flatMap(([label, , f]) => (values[label] ? f(values[label]) : []))
      .join(" ");
  return (
    <Shell main={NARROW}>
      <div className={STICKY}>
        <div className="flex items-center gap-4 px-4 py-3">
          <Back />
          <h1 className="text-xl font-bold">高度な検索</h1>
        </div>
      </div>
      <div className="p-4 space-y-6">
        {GROUPS.map(([title, grid, fields], g) => {
          const inputs = fields.map(([label, hint]) => {
            const id = g === 3 ? hint : undefined;
            return (
              <div key={label}>
                <label htmlFor={id} className="block text-sm text-muted-foreground mb-1">
                  {label}
                </label>
                <input
                  id={id}
                  type={["text", "text", "number", "date"][g]}
                  value={values[label] ?? ""}
                  onChange={(e) => setValues({ ...values, [label]: e.target.value })}
                  placeholder={id ? undefined : hint}
                  min={g === 2 ? "0" : undefined}
                  className="w-full p-3 rounded-lg border border-border bg-background outline-none focus:border-primary"
                />
              </div>
            );
          });
          return (
            <section key={title} className="space-y-4">
              <h2 className="text-lg font-bold border-b border-border pb-2">{title}</h2>
              {grid ? <div className={grid}>{inputs}</div> : inputs}
            </section>
          );
        })}
        <button
          type="button"
          onClick={() => {
            if (query) router.push("/search?q=" + encodeURIComponent(query));
          }}
          className="w-full py-3 rounded-full bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
        >
          <Search className="h-5 w-5" />
          検索
        </button>
      </div>
    </Shell>
  );
}
