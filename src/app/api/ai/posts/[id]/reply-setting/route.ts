import { ai, need, ownPost, postOf, read, REPLY, run, saveDb, seePost } from "@/lib/ai";

export const PATCH = ai(
  "write",
  30,
  (u, b, post_id) => {
    const { reply_setting } = b;
    ownPost(post_id, u, "自分の投稿だけ変更できます");
    need(REPLY.includes(reply_setting), "reply_setting は everyone|following|mentioned|none です");
    run("UPDATE posts SET reply_setting = ? WHERE id = ?", reply_setting, post_id);
    saveDb();
    return { post_id, reply_setting };
  },
  "投稿",
);

export const GET = read(
  120,
  (u, _, post_id) => {
    seePost(post_id, u);
    return { post_id, reply_setting: postOf(post_id).reply_setting ?? "everyone" };
  },
  "投稿",
);
