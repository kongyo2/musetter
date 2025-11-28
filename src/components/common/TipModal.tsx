'use client';

import { useState } from 'react';
import { X, Coins } from 'lucide-react';
import { useAuth } from '@/lib/context/AuthContext';

interface TipModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId: number;
  receiverName: string;
}

const TIP_AMOUNTS = [10, 50, 100, 500, 1000];

export function TipModal({ isOpen, onClose, postId, receiverName }: TipModalProps) {
  const { getAuthHeaders } = useAuth();
  const [amount, setAmount] = useState<number>(10);
  const [customAmount, setCustomAmount] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [useCustom, setUseCustom] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tipAmount = useCustom ? parseInt(customAmount) : amount;
    
    if (!tipAmount || tipAmount <= 0) {
      alert('有効な金額を入力してください');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/wallet/tip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ postId, amount: tipAmount, message }),
      });
      const data = await res.json();
      if (res.ok) {
        alert(`🎉 ${tipAmount}ヒカマコインをチップしました！`);
        onClose();
      } else {
        alert(data.error);
      }
    } catch (error) {
      console.error('Tip failed:', error);
      alert('チップの送信に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="border border-border rounded-2xl w-full max-w-md mx-4 p-6 dropdown-menu" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Coins className="h-6 w-6 text-yellow-500" />
            チップを送る
          </h2>
          <button type="button" onClick={onClose} className="p-2 hover:bg-secondary rounded-full" aria-label="閉じる">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="text-muted-foreground mb-4">
          <span className="text-foreground font-semibold">{receiverName}</span> さんにヒカマコインを送ります
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm text-muted-foreground mb-2">金額を選択</label>
            <div className="grid grid-cols-5 gap-2">
              {TIP_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => { setAmount(amt); setUseCustom(false); }}
                  className={`py-2 px-3 rounded-lg text-sm font-medium transition ${
                    !useCustom && amount === amt
                      ? 'bg-yellow-500 text-black'
                      : 'bg-secondary text-foreground hover:bg-secondary/80'
                  }`}
                >
                  {amt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2">またはカスタム金額</label>
            <input
              type="number"
              value={customAmount}
              onChange={(e) => { setCustomAmount(e.target.value); setUseCustom(true); }}
              placeholder="金額を入力"
              min="1"
              max="10000"
              className="w-full p-3 bg-secondary border border-border rounded-lg focus:border-yellow-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm text-muted-foreground mb-2">メッセージ（任意）</label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="素敵な投稿をありがとう！"
              maxLength={100}
              className="w-full p-3 bg-secondary border border-border rounded-lg focus:border-yellow-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || (!useCustom && !amount) || (useCustom && !customAmount)}
            className="w-full py-3 bg-yellow-500 hover:bg-yellow-600 disabled:bg-secondary disabled:text-muted-foreground text-black font-bold rounded-full transition"
          >
            {loading ? '送信中...' : `${useCustom ? customAmount || 0 : amount} HMC をチップする`}
          </button>
        </form>
      </div>
    </div>
  );
}
