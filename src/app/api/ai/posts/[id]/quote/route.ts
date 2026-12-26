import { ai, postInput, postOf } from "@/lib/ai";

import { publish, quotable } from "../../create";

export const POST = ai(
  "post",
  20,
  (u, b, id) => {
    postOf(id);
    quotable(u, id);
    return publish(u, postInput(b, u, true), id);
  },
  "投稿",
);
