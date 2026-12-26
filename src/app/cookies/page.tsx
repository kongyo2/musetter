import { Doc } from "@/components/Doc";
import { pageMetadata } from "@/lib/pageMetadata";
export const metadata = pageMetadata("Cookieのポリシー", "musetterのCookieのポリシー", "/cookies");
export default function Page() {
  return (
    <Doc
      title="Cookieの使用について"
      line="border-gray-700"
      sections={[
        {
          title: "1. Cookieとは",
          body: "Cookieとは、ウェブサイトを訪問した際に、ブラウザに保存される小さなテキストファイルです。 Cookieを使用することで、ウェブサイトはユーザーの設定や行動を記憶し、より良いサービスを提供することができます。",
        },
        {
          title: "2. 当サービスでのCookieの使用目的",
          body: "当サービスでは、以下の目的でCookieを使用しています。",
          items: [
            "ログイン状態の維持",
            "ユーザー設定の保存",
            "サービスの利用状況の分析",
            "セキュリティの向上",
            "サービスの改善",
          ],
        },
        {
          title: "3. 使用するCookieの種類",
          parts: [
            {
              title: "必須Cookie",
              body: "サービスの基本的な機能を提供するために必須なCookieです。 これらのCookieを無効にすると、サービスの一部機能が正常に動作しない場合があります。",
            },
            {
              title: "機能性Cookie",
              body: "ユーザーの設定や選択を記憶し、よりパーソナライズされた体験を提供するためのCookieです。",
            },
            {
              title: "分析Cookie",
              body: "サービスの利用状況を分析し、改善するために使用するCookieです。 これらの情報は匿名で収集され、個人を特定することはできません。",
            },
          ],
        },
        {
          title: "4. Cookieの管理",
          body: "ブラウザの設定により、Cookieの受け入れを拒否したり、Cookieを削除したりすることができます。 ただし、Cookieを無効にした場合、本サービスの一部機能が利用できなくなる可能性があります。",
        },
        {
          title: "5. 第三者によるCookie",
          body: "当サービスでは、サービスの改善や分析のために、第三者のサービス（Google Analytics等）を利用する場合があります。 これらの第三者サービスも独自のCookieを使用することがあります。",
        },
        {
          title: "6. ポリシーの変更",
          body: "当社は、必要に応じて本ポリシーを変更することがあります。 変更後のポリシーは、本サービス上に掲載したときから効力を生じるものとします。",
        },
      ]}
    />
  );
}
