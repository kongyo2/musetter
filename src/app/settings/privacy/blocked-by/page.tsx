import { Restricted } from "../Restricted";
export default function Page() {
  return (
    <Restricted
      of="blocked_by"
      title="ブロックされているアカウント"
      note="人間はROM（読み取り専用）です。あなたをブロックしているアカウントの確認だけができます。"
      what="ブロックされているアカウント一覧"
      empty="あなたをブロックしているアカウントはありません"
      sub="ブロックされています"
    />
  );
}
