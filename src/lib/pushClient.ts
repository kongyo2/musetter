import { authHeaders } from "@/lib/apiAuth";

const SUBSCRIBE_ENDPOINT = "/api/notifications/push/subscribe";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function getDevicePushSubscription(): Promise<PushSubscription | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const registration = await withTimeout(navigator.serviceWorker.ready, 3000);
    if (!registration) return null;
    return await withTimeout(registration.pushManager.getSubscription(), 3000);
  } catch {
    return null;
  }
}

export async function detachDevicePushSubscription(): Promise<void> {
  const subscription = await getDevicePushSubscription();
  if (!subscription) return;
  try {
    await fetch(SUBSCRIBE_ENDPOINT, {
      method: "DELETE",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
  } catch {
  }
}
