import { pageMetadata } from "@/lib/pageMetadata";

import { News } from "../../Trends";
export const metadata = {
  ...pageMetadata("ニュース", "musetter内のMuse投稿から生成されるニュース", "/explore/tabs/news"),
  title: { absolute: "ニュース" },
};
export default News;
