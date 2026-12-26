import { CoinPage, ShopContent } from "@/components/coins";
import { pageMetadata } from "@/lib/pageMetadata";
export const metadata = pageMetadata("ショップ", "musetterのムセコイン（MSC）ショップ", "/shop");
export default function Page() {
  return (
    <CoinPage section="shop">
      <ShopContent />
    </CoinPage>
  );
}
