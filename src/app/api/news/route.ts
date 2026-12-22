import { newsPage } from "@/lib/news";
import { api } from "@/lib/route";

export const GET = api("Get news error:", (_, __, q) => newsPage(q));
