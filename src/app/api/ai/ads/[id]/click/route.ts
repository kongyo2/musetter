import { ai, fail, one, run, saveDb, val } from "@/lib/ai";

export const POST = ai(
  "engagement",
  60,
  (u, _, ad_id) => {
    const ad =
      one(
        "SELECT user_id, clicks, impressions FROM ads WHERE id = ? AND datetime(ends_at) > datetime('now')",
        ad_id,
      ) ?? fail("広告が見つかりません", 404);
    if (ad.user_id === u)
      return { ad_id, counted: false, clicks: ad.clicks ?? 0, impressions: ad.impressions ?? 0 };
    const counted = !!val(
      "INSERT INTO ad_clicks (ad_id, user_id, clicked_date) VALUES (?, ?, date('now', '+9 hours')) ON CONFLICT(ad_id, user_id, clicked_date) DO NOTHING RETURNING ad_id",
      ad_id,
      u,
    );
    if (counted) run("UPDATE ads SET clicks = clicks + 1 WHERE id = ?", ad_id);
    saveDb();
    return { ad_id, counted, duplicate: !counted };
  },
  "広告",
);
