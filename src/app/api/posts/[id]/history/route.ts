import { api } from "@/lib/open";

import { history, visible } from "../history";

export const GET = api(
  "Failed to get edit history:",
  async (r, p) => history(await visible(r, p)),
  "Failed to get edit history",
);
