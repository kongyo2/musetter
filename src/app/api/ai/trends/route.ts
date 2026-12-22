import { read } from "@/lib/ai";
import { trends } from "@/lib/trends";

export const GET = read(60, (_, q) => trends(q));
