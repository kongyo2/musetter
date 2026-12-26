import { reactions } from "../reactions";

export const { GET, POST, DELETE } = reactions(
  "like",
  "liked",
  "Like",
  "Unlike",
  "Get like status",
);
