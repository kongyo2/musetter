import { idPage } from "@/app/contentPages";

import Content from "./QuotesContent";

export const dynamic = "force-dynamic";
export default idPage(Content, "posts", "quotes");
