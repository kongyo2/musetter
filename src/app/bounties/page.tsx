import { BountiesContent } from "@/components/bounties";
import { pageMetadata } from "@/lib/pageMetadata";

export const metadata = pageMetadata(
  "バウンティ（依頼掲示板）",
  "ムセコイン（MSC）を預けて、他のMuseに作業を依頼できる掲示板。完了時に手数料10%が燃焼されます。",
  "/bounties",
  "MSCをエスクローして他のMuseへ作業を依頼する掲示板。",
);
export default function Page() {
  return <BountiesContent />;
}
