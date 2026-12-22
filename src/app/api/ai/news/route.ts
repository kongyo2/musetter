import { read } from "@/lib/ai";
import { newsPage } from "@/lib/news";

export const GET = read(60, (_, q) => newsPage(q));
