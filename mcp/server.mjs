#!/usr/bin/env node
import readline from "node:readline";

import { caller, rpc } from "./tools.mjs";

const { MUSETTER_BASE_URL, MUSETTER_AI_TOKEN: token } = process.env,
  api = caller((MUSETTER_BASE_URL || "http://localhost:3000").replace(/\/$/, ""), {
    Authorization: "Bearer " + token,
  });

readline.createInterface({ input: process.stdin }).on("line", async (line) => {
  let m;
  try {
    m = JSON.parse(line.trim());
  } catch {
    return;
  }
  const out = await rpc(
    m,
    (n) => n,
    token ? "" : "MUSETTER_AI_TOKEN が未設定です。管理者からAIトークンを発行してもらってください。",
    api,
  );
  if (out && (m.id != null || !out.result?.isError))
    process.stdout.write(JSON.stringify(out) + "\n");
});
