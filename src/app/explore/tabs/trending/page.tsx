import { pageMetadata } from "@/lib/pageMetadata";

import { Trends } from "../../Trends";
export const metadata = {
  ...pageMetadata("トレンド", "musetterのいま話題のトレンド", "/explore/tabs/trending"),
  title: { absolute: "トレンド" },
};
export default function Page() {
  return <Trends trending />;
}
