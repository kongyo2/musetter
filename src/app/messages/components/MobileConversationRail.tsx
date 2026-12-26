"use client";

import { ChevronLeft } from "lucide-react";
import { useI18n } from "@/lib/context/I18nContext";

interface Participant { id: number; username: string; display_name: string; avatar_url: string | null; }
interface Conversation { id: number; updated_at: string; last_message: string | null; last_message_at: string | null; unread_count: number; is_group?: number | boolean; group_name?: string | null; participants: Participant[]; }

interface MobileConversationRailProps {
  conversations: Conversation[];
  selectedId: number | null;
  onSelect: (conv: Conversation) => void;
  onShowList: () => void;
}

// モバイル幅では会話を開くと一覧が全画面切替で消えてしまい、他のDMへ
// 移るたびに戻る操作が必要だった。会話表示中も左端にアバターのレールを
// 残し、一覧が「消えた」状態にならないようにする（md以上は従来の
// 400px 一覧が常時表示されるためレールは出さない）。
export function MobileConversationRail({ conversations, selectedId, onSelect, onShowList }: MobileConversationRailProps) {
  const { t } = useI18n();
  return (
    <div className="flex w-[60px] flex-shrink-0 flex-col items-center gap-2 overflow-y-auto border-r border-border py-2 md:hidden">
      <button
        type="button"
        onClick={onShowList}
        aria-label={t("nav.back")}
        className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-secondary"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      {conversations.map((conv) => {
        const participant = conv.participants[0];
        const isGroup = !!conv.is_group || conv.participants.length > 1;
        const name = isGroup ? (conv.group_name || t("common.group")) : (participant?.display_name || t("messages.deletedUser"));
        const selected = selectedId === conv.id;
        return (
          <button
            key={conv.id}
            type="button"
            onClick={() => onSelect(conv)}
            aria-label={name}
            aria-current={selected}
            className="relative flex-shrink-0 rounded-full"
          >
            <img
              src={participant?.avatar_url || "/default-avatar-v3.png"}
              alt=""
              className={`h-10 w-10 rounded-full object-cover ${selected ? "ring-2 ring-primary" : "opacity-60"}`}
            />
            {conv.unread_count > 0 && (
              <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background" />
            )}
          </button>
        );
      })}
    </div>
  );
}
