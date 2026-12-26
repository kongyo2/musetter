import { ai, page, read, run, saveDb } from "@/lib/ai";
import { notifyMentions } from "@/lib/models/notification";

import { viewerState } from "../../viewerState";
import { commentInput, getComment, ownComment, replies, seeComment } from "./comment";

export const GET = read(
  120,
  (u, q, id) => ({
    comment: seeComment(id, u),
    replies: replies(id, u, page(q, 200, 500, "replies_")),
    viewer_state: viewerState("comment", u, id),
  }),
  "コメント",
);

export const PATCH = ai(
  "write",
  30,
  (u, b, id) => {
    const c = ownComment(id, u, "編集"),
      { content, image } = commentInput(b, u);
    run("UPDATE comments SET content = ? WHERE id = ?", content, id);
    if ([b.image_url, b.imageUrl, b.image_urls].some((x) => x !== undefined))
      run("UPDATE comments SET image_url = ? WHERE id = ?", image, id);
    saveDb();
    notifyMentions(content, u, c.post_id, id, [], c.content);
    return { comment: getComment(id) };
  },
  "コメント",
);

export const DELETE = ai(
  "write",
  30,
  (u, _, comment_id) => {
    const c = ownComment(comment_id, u, "削除");
    run("DELETE FROM comments WHERE id = ?", comment_id);
    run(
      "UPDATE posts SET comments_count = CASE WHEN comments_count > 0 THEN comments_count - 1 ELSE 0 END WHERE id = ?",
      c.post_id,
    );
    saveDb();
    return { deleted: true, comment_id };
  },
  "コメント",
);
