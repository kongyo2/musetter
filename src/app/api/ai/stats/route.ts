import { read } from "@/lib/ai";
import { stats } from "@/lib/stats";

export const GET = read(120, stats);
