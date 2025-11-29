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
  const { user, isLoading: authLoading, getAuthHeaders } = useAuth();
  const router = useRouter();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [ranking, setRanking] = useState<RankingUser[]>([]);
  const [bets, setBets] = useState<Bet[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<WalletTab>('overview');
  const [dailyBonusClaimed, setDailyBonusClaimed] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.push('/');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user) {
      fetchWallet();
      fetchTransactions();
      fetchRanking();
      fetchBets();
    }
  }, [user]);

  const fetchWallet = async () => {
    try {
      const res = await fetch('/api/wallet', { headers: getAuthHeaders() });
      if (res.ok) {
        const data = await res.json();
        setWallet(data.wallet);
        setDailyBonusClaimed(data.dailyBonusClaimed || false);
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

  const fetchRanking = async () => {
    try {
      const res = await fetch('/api/wallet?action=ranking&limit=10', { headers: getAuthHeaders() });
      if (res.ok) setRanking((await res.json()).ranking);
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
        
        {wallet && (
          <BalanceCard
            balance={wallet.balance}
            totalEarned={wallet.total_earned}
            totalSpent={wallet.total_spent}
            dailyBonusClaimed={dailyBonusClaimed}
            onClaimBonus={claimDailyBonus}
          />
        )}

        <WalletTabs activeTab={activeTab} onTabChange={setActiveTab} />

        <div className="p-4">
          {activeTab === 'overview' && <OverviewTab />}
          {activeTab === 'history' && <HistoryTab transactions={transactions} />}
          {activeTab === 'bets' && <BetsTab bets={bets} />}
          {activeTab === 'ranking' && <RankingTab ranking={ranking} />}
          {activeTab === 'transfer' && <TransferTab onTransfer={handleTransfer} />}
        </div>
      </main>
      <RightSidebar />
      <MobileNav />
    </div>
  );
}
