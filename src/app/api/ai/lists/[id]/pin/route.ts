import { seeList, status } from "@/lib/ai";

import { membership } from "../membership";

export const { POST, DELETE } = membership("list_pins");
export const GET = status(
  "list_pins WHERE user_id = ? AND list_id",
  "list_id",
  "pinned",
  "",
  seeList,
);
