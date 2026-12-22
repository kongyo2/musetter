import { ai, uid } from "@/lib/ai";

import { viewed } from "../viewed";

export const POST = ai("engagement", 60, (u, _, id) => viewed(u, id), uid);
