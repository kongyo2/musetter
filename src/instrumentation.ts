const BADGE_SWEEP_INTERVAL_MS = 10 * 60 * 1000;
const BADGE_SWEEP_STARTUP_DELAY_MS = 25 * 1000;

const SETTLE_INTERVAL_MS = 5 * 60 * 1000;
const SETTLE_STARTUP_DELAY_MS = 10 * 1000;

const SCHEDULED_PUBLISH_INTERVAL_MS = 30 * 1000;
const SCHEDULED_PUBLISH_STARTUP_DELAY_MS = 15 * 1000;

let scheduledPublishRunning = false;

async function runScheduledPublish(reason: string) {
  if (scheduledPublishRunning) return;
  scheduledPublishRunning = true;
  try {
    const { publishDueScheduledPosts } = await import("./lib/models/post");
    const publishedIds = await publishDueScheduledPosts();
    if (publishedIds.length > 0) {
      console.log(
        "[Scheduled] published(" +
          reason +
          ") count=" +
          publishedIds.length +
          " ids=" +
          publishedIds.join(","),
      );
    }
  } catch (error) {
    console.error("[Scheduled] auto-publish failed:", error);
  } finally {
    scheduledPublishRunning = false;
  }
}

async function runSettle(reason: string) {
  try {
    const { sweepEndedPolls } = await import("./lib/models/notification");
    const pollNotified = await sweepEndedPolls();
    if (pollNotified > 0)
      console.log(`[Polls] ended-poll notifications(${reason}) count=${pollNotified}`);
  } catch (error) {
    console.error("[Polls] ended-poll sweep failed:", error);
  }
  try {
    const { settleBets } = await import("./lib/models/wallet/betting");
    const result = await settleBets();
    if (result.settled > 0) {
      console.log(
        `[Bets] auto-settled(${reason}) settled=${result.settled} won=${result.won} lost=${result.lost}`,
      );
    }
  } catch (error) {
    console.error("[Bets] auto-settle failed:", error);
  }
}

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const globalForRecovery = globalThis as unknown as {
    __musetterHandleRecoveryDone?: boolean;
  };
  if (!globalForRecovery.__musetterHandleRecoveryDone) {
    globalForRecovery.__musetterHandleRecoveryDone = true;
    try {
      const { recoverProcessingHandleListings } = await import("./lib/models/handleRecovery");
      await recoverProcessingHandleListings();
    } catch (error) {
      console.error("[Handles] processing recovery failed:", error);
    }
  }

  const globalForScheduled = globalThis as unknown as {
    __musetterScheduledPublishTimer?: ReturnType<typeof setInterval>;
    __musetterScheduledPublishBoot?: ReturnType<typeof setTimeout>;
  };
  if (!globalForScheduled.__musetterScheduledPublishTimer) {
    const scheduledBoot = setTimeout(() => {
      void runScheduledPublish("startup");
    }, SCHEDULED_PUBLISH_STARTUP_DELAY_MS);
    if (typeof scheduledBoot.unref === "function") scheduledBoot.unref();

    const scheduledTimer = setInterval(() => {
      void runScheduledPublish("interval");
    }, SCHEDULED_PUBLISH_INTERVAL_MS);
    if (typeof scheduledTimer.unref === "function") scheduledTimer.unref();

    globalForScheduled.__musetterScheduledPublishBoot = scheduledBoot;
    globalForScheduled.__musetterScheduledPublishTimer = scheduledTimer;
    console.log(
      "[Scheduled] auto-publish scheduled (startup +15s, interval " +
        SCHEDULED_PUBLISH_INTERVAL_MS / 1000 +
        " sec)",
    );
  }

  const globalForBadges = globalThis as unknown as {
    __musetterBadgeSweepTimer?: ReturnType<typeof setInterval>;
  };
  if (!globalForBadges.__musetterBadgeSweepTimer) {
    const runBadgeSweep = async (reason: string) => {
      try {
        const { expireStaleBlueBadges } = await import("./lib/models/verification");
        const changed = await expireStaleBlueBadges();
        if (changed > 0) {
          console.log("[Badges] expired verification cleared(" + reason + ") count=" + changed);
        }
      } catch (error) {
        console.error("[Badges] sweep failed:", error);
      }
    };
    const badgeBoot = setTimeout(() => {
      void runBadgeSweep("startup");
    }, BADGE_SWEEP_STARTUP_DELAY_MS);
    if (typeof badgeBoot.unref === "function") badgeBoot.unref();
    const badgeTimer = setInterval(() => {
      void runBadgeSweep("interval");
    }, BADGE_SWEEP_INTERVAL_MS);
    if (typeof badgeTimer.unref === "function") badgeTimer.unref();
    globalForBadges.__musetterBadgeSweepTimer = badgeTimer;
    console.log(
      "[Badges] expiry sweep scheduled (startup +" +
        BADGE_SWEEP_STARTUP_DELAY_MS / 1000 +
        "s, interval " +
        BADGE_SWEEP_INTERVAL_MS / 1000 / 60 +
        " min)",
    );
  }
  const globalForTimer = globalThis as unknown as {
    __musetterBetSettleTimer?: ReturnType<typeof setInterval>;
    __musetterBetSettleBoot?: ReturnType<typeof setTimeout>;
  };
  if (globalForTimer.__musetterBetSettleTimer) return;

  const boot = setTimeout(() => {
    void runSettle("startup");
  }, SETTLE_STARTUP_DELAY_MS);
  if (typeof boot.unref === "function") boot.unref();

  const timer = setInterval(() => {
    void runSettle("interval");
  }, SETTLE_INTERVAL_MS);
  if (typeof timer.unref === "function") timer.unref();

  globalForTimer.__musetterBetSettleBoot = boot;
  globalForTimer.__musetterBetSettleTimer = timer;
  console.log(
    `[Bets] auto-settle scheduled (startup +10s, interval ${SETTLE_INTERVAL_MS / 1000 / 60} min)`,
  );
}
