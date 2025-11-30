'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/context/AuthContext';
import { useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { RightSidebar } from '@/components/layout/RightSidebar';
import { MobileNav } from '@/components/layout/MobileNav';
import { MobileHeader } from '@/components/layout/MobileHeader';
import {
  WalletHeader,
  BalanceCard,
  WalletTabs,
  WalletTab,
  OverviewTab,
  HistoryTab,
  BetsTab,
  RankingTab,
  TransferTab,
  InviteTab,
} from './components';

interface Wallet {
  balance: number;
  total_earned: number;
  total_spent: number;
}

interface Transaction {
  id: number;
  type: string;
  amount: number;
  balance_after: number;
  description: string;
  created_at: string;
}

interface RankingUser {
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  balance: number;
}

interface Bet {
  id: number;
  post_id: number;
  amount: number;
  target_likes: number;
  multiplier: number;
  status: string;
  payout: number;
  post_content: string;
  post_likes: number;
  username: string;
}

export default function WalletPage() {
  const { user, isLoading: authLoading, getAuthHeaders, accessToken } = useAuth();
  const router = useRouter();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [ranking, setRanking] = useState<RankingUser[]>([]);
  const [bets, setBets] = useState<Bet[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<WalletTab>('overview');
  const [dailyBonusClaimed, setDailyBonusClaimed] = useState(false);
  const [dataFetched, setDataFetched] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.push('/');
  }, [user, authLoading, router]);

  useEffect(() => {
    // ユーザーがいて、まだデータを取得していない場合にフェッチ
    if (user && !dataFetched) {
      setDataFetched(true);
      fetchWallet();
      fetchTransactions();
      fetchRanking();
      fetchBets();
    }
  }, [user, dataFetched]);
  
  // accessTokenが更新されたら再フェッチ（初回ロード時にトークンが遅れて設定される場合）
  useEffect(() => {
    if (user && accessToken) {
      if (wallet === null) {
        fetchWallet();
      }
      if (ranking.length === 0) {
        fetchRanking();
      }
    }
  }, [accessToken]);

  const fetchWallet = async (retryCount = 0) => {
    try {
      const headers = getAuthHeaders();
      console.log('fetchWallet called, retryCount:', retryCount, 'hasAuth:', !!headers['Authorization']);
      // 認証ヘッダーがない場合は少し待ってリトライ
      if (!headers['Authorization'] && retryCount < 5) {
        setTimeout(() => fetchWallet(retryCount + 1), 500);
        return;
      }
      if (!headers['Authorization']) {
        console.error('No auth header after retries');
        setLoading(false);
        return;
      }
      const res = await fetch('/api/wallet', { headers });
      const data = await res.json();
      console.log('Wallet API response:', res.status, data);
      if (res.ok) {
        setWallet(data.wallet);
        setDailyBonusClaimed(data.dailyBonusClaimed || false);
      } else {
        console.error('Wallet API error:', data.error);
        // 認証エラーの場合、リトライ
        if (res.status === 401 && retryCount < 5) {
          setTimeout(() => fetchWallet(retryCount + 1), 1000);
          return;
        }
      }
    } catch (error) {
      console.error('Failed to fetch wallet:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchTransactions = async () => {
    try {
      const res = await fetch('/api/wallet?action=transactions', { headers: getAuthHeaders() });
      if (res.ok) setTransactions((await res.json()).transactions);
    } catch (error) {
      console.error('Failed to fetch transactions:', error);
    }
  };

  const fetchRanking = async (retryCount = 0) => {
    try {
      const headers = getAuthHeaders();
      console.log('fetchRanking called, retryCount:', retryCount, 'hasAuth:', !!headers['Authorization']);
      if (!headers['Authorization'] && retryCount < 3) {
        setTimeout(() => fetchRanking(retryCount + 1), 500);
        return;
      }
      const res = await fetch('/api/wallet?action=ranking&limit=10', { headers });
      const data = await res.json();
      console.log('Ranking API response:', res.status, data);
      if (res.ok) {
        setRanking(data.ranking || []);
      } else {
        console.error('Ranking API error:', data.error);
        // 認証エラーの場合、リトライ
        if (res.status === 401 && retryCount < 3) {
          setTimeout(() => fetchRanking(retryCount + 1), 1000);
        }
      }
    } catch (error) {
      console.error('Failed to fetch ranking:', error);
    }
  };

  const fetchBets = async () => {
    try {
      const res = await fetch('/api/wallet/bet', { headers: getAuthHeaders() });
      if (res.ok) setBets((await res.json()).bets || []);
    } catch (error) {
      console.error('Failed to fetch bets:', error);
    }
  };


  const claimDailyBonus = async () => {
    try {
      const res = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ action: 'daily_bonus' }),
      });
      const data = await res.json();
      if (res.ok) {
        setDailyBonusClaimed(true);
        fetchWallet();
        fetchTransactions();
        alert(`🎉 ${data.amount}ヒカマコインを獲得！（${data.streak}日連続）`);
      } else {
        alert(data.error);
      }
    } catch (error) {
      console.error('Failed to claim daily bonus:', error);
    }
  };

  const handleTransfer = async (username: string, amount: number, message: string) => {
    try {
      const res = await fetch('/api/wallet/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ receiverUsername: username, amount, message }),
      });
      const data = await res.json();
      if (res.ok) {
        alert(data.message);
        fetchWallet();
        fetchTransactions();
      } else {
        alert(data.error);
      }
    } catch (error) {
      console.error('Transfer failed:', error);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="container mx-auto flex min-h-screen max-w-7xl">
        <Sidebar />
        <main className="flex-1 min-w-0 border-x border-border min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </main>
        <RightSidebar />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="container mx-auto flex min-h-screen max-w-7xl">
      <Sidebar />
      <main className="flex-1 min-w-0 border-x border-border min-h-screen max-w-[600px] pb-16 md:pb-0">
        <MobileHeader title="ヒカマコイン" />
        <WalletHeader />
        
        {wallet ? (
          <BalanceCard
            balance={wallet.balance}
            totalEarned={wallet.total_earned}
            totalSpent={wallet.total_spent}
            dailyBonusClaimed={dailyBonusClaimed}
            onClaimBonus={claimDailyBonus}
          />
        ) : (
          <div className="p-4">
            <div className="bg-secondary/50 rounded-2xl p-6 text-center text-muted-foreground">
              ウォレット情報を読み込み中...
            </div>
          </div>
        )}

        <WalletTabs activeTab={activeTab} onTabChange={setActiveTab} />

        <div className="p-4">
          {activeTab === 'overview' && <OverviewTab />}
          {activeTab === 'history' && <HistoryTab transactions={transactions} />}
          {activeTab === 'bets' && <BetsTab bets={bets} />}
          {activeTab === 'ranking' && <RankingTab ranking={ranking} />}
          {activeTab === 'transfer' && <TransferTab onTransfer={handleTransfer} />}
          {activeTab === 'invite' && <InviteTab />}
        </div>
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}
