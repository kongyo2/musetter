import { reaction } from "../reactions";

export const { GET, POST, DELETE } = reaction(
  "dislike",
  "disliked",
  "この投稿には反応できません",
  "dislikes_count",
  "likes_count",
);
