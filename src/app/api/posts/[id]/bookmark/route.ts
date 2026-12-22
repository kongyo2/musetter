import { reactions } from "../reactions";

export const { GET, POST, DELETE } = reactions(
  "bookmark",
  "bookmarked",
  "Bookmark",
  "Remove bookmark",
  "Check bookmark",
);
