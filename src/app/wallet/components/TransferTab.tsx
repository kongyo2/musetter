'use client';

import { useState } from 'react';

interface TransferTabProps {
  onTransfer: (username: string, amount: number, message: string) => Promise<void>;
}

export function TransferTab({ onTransfer }: TransferTabProps) {
  const [username, setUsername] = useState('');
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !amount) return;

    setLoading(true);
    try {
      await onTransfer(username, parseInt(amount), message);
      setUsername('');
      setAmount('');
      setMessage('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-sm text-muted-foreground mb-1">送金先ユーザー名</label>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="@username"
          className="w-full p-3 bg-secondary border border-border rounded-lg focus:border-yellow-500 focus:outline-none"
        />
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1">金額 (HMC)</label>
        <input
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="100"
          min="1"
          className="w-full p-3 bg-secondary border border-border rounded-lg focus:border-yellow-500 focus:outline-none"
        />
      </div>
      <div>
        <label className="block text-sm text-muted-foreground mb-1">メッセージ（任意）</label>
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="ありがとう！"
          className="w-full p-3 bg-secondary border border-border rounded-lg focus:border-yellow-500 focus:outline-none"
        />
      </div>
      <button
        type="submit"
        disabled={loading || !username || !amount}
        className="w-full py-3 bg-yellow-500 hover:bg-yellow-600 disabled:bg-secondary disabled:text-muted-foreground text-black font-bold rounded-full transition"
      >
        {loading ? '送金中...' : '送金する'}
      </button>
    </form>
  );
}
