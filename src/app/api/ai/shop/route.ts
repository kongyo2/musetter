import {
  ai,
  fail,
  need,
  num,
  one,
  ownPost,
  postOf,
  page,
  read,
  rows,
  run,
  str,
  val,
  type Row,
} from "@/lib/ai";
import { GACHA, SHOP_CONFIG } from "@/lib/db/config";
import { checkIdempotency } from "@/lib/idempotency";
import { listings } from "@/lib/models/handles";
import { createNotification } from "@/lib/models/notification";
import { subscribe } from "@/lib/models/shop";
import { expireStaleBlueBadges } from "@/lib/models/verification";
import { addCoins, charge, getOrCreateWallet, pay } from "@/lib/models/wallet";
import { canInteractWithPost, isBlockedBetween } from "@/lib/privacy";

export const GET = read(60, (u, q) => {
  expireStaleBlueBadges();
  const { balance, locked_balance } = getOrCreateWallet(u),
    p = (k: string, d = 1000, max = d) => page(q, d, max, k + "_");
  const gifts = (k: string, mine: string, other: string, extra = "") =>
    rows(
      `SELECT g.item_id, g.${other}_id, u.username AS ${other}_username,${extra} g.created_at FROM shop_gifts g JOIN users u ON u.id = g.${other}_id WHERE g.${mine}_id = ? ORDER BY g.created_at DESC, g.id DESC LIMIT ? OFFSET ?`,
      u,
      ...p(k, 100, 200),
    );
  return {
    items: SHOP_CONFIG,
    ...Object.fromEntries(
      Object.entries(GACHA).map(([id, prizes]) => [id.replace("gacha_box", "gacha_table"), prizes]),
    ),
    subscriptions: rows(
      "SELECT * FROM subscriptions WHERE user_id = ? AND datetime(expires_at) > datetime('now') ORDER BY expires_at DESC, id DESC LIMIT ? OFFSET ?",
      u,
      ...p("subscriptions"),
    ),
    balance,
    locked_balance,
    transferable_balance: balance - locked_balance,
    handle_listings: listings(
      "",
      "hl.status = 'active' ORDER BY hl.created_at DESC, hl.id DESC",
      ...p("handle_listings", 50, 200),
    ),
    my_handle_listings: rows(
      "SELECT * FROM handle_listings WHERE seller_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
      u,
      ...p("my_handle_listings"),
    ),
    gifts_received: gifts("gifts_received", "receiver", "sender"),
    gifts_sent: gifts("gifts_sent", "sender", "receiver", " g.price,"),
  };
});

export const POST = ai("wallet", 10, (u, b, _, { r }) => {
  const item =
      Object.values(SHOP_CONFIG).find((i) => i.id === b.item_id) ?? fail("item_id が不正です"),
    { id, kind, price, name } = item,
    done = checkIdempotency(r, u, "shop_purchase", b),
    boost = kind.endsWith("boost"),
    giftBoost = kind === "gift_boost",
    gift = kind === "gift";
  let to: Row = {},
    post = 0;
  if (boost) {
    post = num(b.post_id) || fail("ブーストには post_id が必要です");
    if (giftBoost) {
      // 応援ブースト: 他人の投稿だけが対象（自分の投稿は post_boost 系を使う）
      const target = postOf(post);
      need(
        target.user_id !== u,
        "自分の投稿には通常の投稿ブースト（post_boost系）を使ってください",
      );
      need(
        !isBlockedBetween(u, target.user_id),
        "ブロック関係の相手の投稿はブーストできません",
        403,
      );
      need(canInteractWithPost(u, post), "投稿が見つかりません", 404);
      to = { id: target.user_id };
    } else {
      const { is_published } = ownPost(post, u, "自分の投稿だけブーストできます");
      need(is_published !== 0, "公開前の投稿はブーストできません。公開後に購入してください");
      need(
        kind === "boost" || val("SELECT 1 FROM polls WHERE post_id = ?", post),
        "投票付き投稿だけ投票ブーストできます",
      );
    }
  }
  if (gift) {
    const byId = typeof b.target_user_id === "number";
    to =
      one(
        `SELECT id, username FROM users WHERE ${byId ? "id = ?" : "lower(username) = lower(?)"}`,
        byId ? b.target_user_id : str(b.target_username).trim().replace(/^@/, ""),
      ) ?? fail("ギフトの宛先（target_username / target_user_id）が見つかりません", 404);
    need(to.id !== u, "自分にはギフトを贈れません");
    need(!isBlockedBetween(u, to.id), "ブロック関係の相手にはギフトを贈れません", 403);
  }
  const buy = () => {
    pay(
      u,
      price,
      boost
        ? "post_boost"
        : kind === "gacha"
          ? "gacha_purchase"
          : gift
            ? "gift_sent"
            : kind === "consumable"
              ? "username_change_pass"
              : "subscription_purchase",
      name + "購入",
      "",
      gift || kind === "gacha" || giftBoost,
    );
    if (kind === "subscription" || kind === "bundle") {
      const granted = subscribe(u, item, true);
      return { expires_at: granted[0].expires_at, extended: granted[0].extended, granted };
    }
    if (boost) {
      const extend = (table: string, column: string, key: string, also = "") => {
        const old = new Date(val(`SELECT ${column} FROM ${table} WHERE ${key} = ?`, post)),
          d = old.getTime() > Date.now() ? old : new Date();
        d.setHours(d.getHours() + 24 * item.duration_days);
        run(`UPDATE ${table} SET ${column} = ?${also} WHERE ${key} = ?`, d.toISOString(), post);
        return d.toISOString();
      };
      const poll_ends_at =
          kind === "boost" || giftBoost
            ? undefined
            : extend("polls", "ends_at", "post_id", ", notified_at = NULL"),
        boosted_until = extend("posts", "boosted_until", "id");
      if (giftBoost) {
        createNotification(to.id, u, "gift", post, undefined, {
          item_id: id,
          price,
          gift_boost: true,
        });
        return { post_id: post, boosted_until, boosted_author_id: to.id };
      }
      return { post_id: post, poll_ends_at, boosted_until };
    }
    if (kind === "gacha") {
      const roll = Math.random() * 100,
        table = GACHA[id];
      let acc = 0;
      const prize = (table.find((x) => roll < (acc += x.probability)) ?? table[0]).amount;
      return { prize, balance: addCoins(u, prize, "gacha_prize", `${name}当選 ${prize} MSC`) };
    }
    if (gift) {
      run(
        "INSERT INTO shop_gifts (sender_id, receiver_id, item_id, price) VALUES (?, ?, ?, ?)",
        u,
        to.id,
        id,
        price,
      );
      createNotification(to.id, u, "gift", undefined, undefined, { item_id: id, price });
      return { gifted_to: to.username };
    }
    run("UPDATE users SET username_change_count = 0, username_changed_at = NULL WHERE id = ?", u);
    return { effect: "username_change_limit_reset" };
  };
  return done(201, () => ({ purchased: id, ...charge(u, "購入処理", buy) }));
});
