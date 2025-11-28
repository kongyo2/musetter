// ブラウザ通知の許可をリクエスト
export async function requestNotificationPermission(): Promise<boolean> {
  if (!("Notification" in window)) {
    console.log("This browser does not support notifications");
    return false;
  }

  if (Notification.permission === "granted") {
    return true;
  }

  if (Notification.permission !== "denied") {
    const permission = await Notification.requestPermission();
    return permission === "granted";
  }

  return false;
}

// ブラウザ通知を表示
export function showNotification(
  title: string,
  options?: {
    body?: string;
    icon?: string;
    tag?: string;
    onClick?: () => void;
  }
): void {
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return;
  }

  const notification = new Notification(title, {
    body: options?.body,
    icon: options?.icon || "/logo.png",
    tag: options?.tag,
    badge: "/logo.png",
  });

  if (options?.onClick) {
    notification.onclick = () => {
      window.focus();
      options.onClick?.();
      notification.close();
    };
  }

  // 5秒後に自動で閉じる
  setTimeout(() => notification.close(), 5000);
}

// 通知タイプに応じたメッセージを生成
export function getNotificationMessage(type: string, actorName: string): { title: string; body: string } {
  switch (type) {
    case "like":
      return {
        title: "新しいいいね",
        body: `${actorName}さんがあなたのポストにいいねしました`,
      };
    case "retweet":
      return {
        title: "新しいリポスト",
        body: `${actorName}さんがあなたのポストをリポストしました`,
      };
    case "reply":
      return {
        title: "新しい返信",
        body: `${actorName}さんがあなたのポストに返信しました`,
      };
    case "follow":
      return {
        title: "新しいフォロワー",
        body: `${actorName}さんがあなたをフォローしました`,
      };
    case "mention":
      return {
        title: "メンション",
        body: `${actorName}さんがあなたをメンションしました`,
      };
    case "message":
      return {
        title: "新しいメッセージ",
        body: `${actorName}さんからメッセージが届きました`,
      };
    default:
      return {
        title: "新しい通知",
        body: `${actorName}さんからの通知があります`,
      };
  }
}
