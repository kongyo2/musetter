"use client";

interface SchedulerSectionProps {
  date: string;
  setDate: (date: string) => void;
  time: string;
  setTime: (time: string) => void;
  onClose: () => void;
}

export function SchedulerSection({ date, setDate, time, setTime, onClose }: SchedulerSectionProps) {
  const getMaxScheduleDate = () => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 3);
    return d.toISOString().split("T")[0];
  };

  const getMinScheduleDate = () => new Date().toISOString().split("T")[0];

  return (
    <div className="mt-3 rounded-xl border border-border p-4">
      <p className="text-sm font-bold mb-2">予約投稿（最大3年先まで）</p>
      <div className="flex gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          min={getMinScheduleDate()}
          max={getMaxScheduleDate()}
          className="rounded border px-3 py-2"
          aria-label="予約日"
        />
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="rounded border px-3 py-2"
          aria-label="予約時間"
        />
      </div>
      <button type="button" onClick={onClose} className="mt-2 text-red-500 text-sm hover:underline">
        予約を解除
      </button>
    </div>
  );
}
