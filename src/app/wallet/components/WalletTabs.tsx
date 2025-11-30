'use client';

export type WalletTab = 'overview' | 'history' | 'bets' | 'ranking' | 'transfer' | 'invite';

interface WalletTabsProps {
  activeTab: WalletTab;
  onTabChange: (tab: WalletTab) => void;
}

const TABS: { id: WalletTab; label: string }[] = [
  { id: 'overview', label: '概要' },
  { id: 'history', label: '履歴' },
  { id: 'bets', label: 'ベット' },
  { id: 'ranking', label: 'ランキング' },
  { id: 'transfer', label: '送金' },
  { id: 'invite', label: '招待' },
];

export function WalletTabs({ activeTab, onTabChange }: WalletTabsProps) {
  return (
    <div className="flex border-b border-border overflow-x-auto">
      {TABS.map((tab) => (
        <button
          type="button"
          key={tab.id}
          onClick={() => onTabChange(tab.id)}
          className={`flex-1 py-3 text-center font-medium transition whitespace-nowrap px-2 ${
            activeTab === tab.id
              ? 'text-yellow-500 border-b-2 border-yellow-500'
              : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
