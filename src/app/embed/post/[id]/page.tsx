import { idPage } from "@/app/contentPages";

import Content from "./EmbedPostContent";

export const dynamic = "force-dynamic";
export default idPage(Content, "posts", "embed post");
