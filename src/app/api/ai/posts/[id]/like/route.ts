import { reaction } from "../reactions";

export const { GET, POST, DELETE } = reaction(
  "like",
  "liked",
  "この投稿にはいいねできません",
  "likes_count",
  "dislikes_count",
);
