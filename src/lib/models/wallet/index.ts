export {
  getOrCreateWallet,
  addCoins,
  spendCoins,
  refundSpentCoins,
  reverseEarnedCoins,
  getTransactions,
  getWalletRanking,
  hasReceivedReward,
  getTodayRewardCount,
} from './core';

export { transferCoins, sendTip } from './transfer';

export { claimDailyBonus, hasDailyBonusClaimed } from './bonus';

export { placeBet, settleBets, getUserBets } from './betting';
