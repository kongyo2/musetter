import { rows, run, saveDb, type Row } from "./db";
import { isAllowedPushEndpoint } from "./pushEndpoint";

let ready = false;
export const sendPushToUser = async (u: number, payload: Row) => {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT } = process.env,
    list =
      publicKey && privateKey
        ? rows("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?", u).filter(
            (s) => isAllowedPushEndpoint(s.endpoint),
          )
        : [];
  if (!list.length) return;
  try {
    const { default: webpush } = await import("web-push"),
      stale: string[] = [];
    if (!ready)
      webpush.setVapidDetails(
        VAPID_SUBJECT || "mailto:admin@musetter.com",
        publicKey!,
        privateKey!,
      );
    ready = true;
    await Promise.all(
      list.map(async ({ endpoint, ...keys }) => {
        try {
          await webpush.sendNotification(
            { endpoint, keys: keys as { p256dh: string; auth: string } },
            JSON.stringify(payload),
            { timeout: 5000 },
          );
        } catch (e) {
          if ([404, 410].includes((e as Row).statusCode)) stale.push(endpoint);
        }
      }),
    );
    for (const s of stale) run("DELETE FROM push_subscriptions WHERE endpoint = ?", s);
    if (stale.length) saveDb();
  } catch (error) {
    console.error("Push notification failed:", error);
  }
};
