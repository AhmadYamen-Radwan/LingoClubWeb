import React from 'react';
import { HostArcadeRoom, StickerItem } from '../../types';
import { formatRelTime } from '../../utils/constants';
import {
  encodeStickerMessage,
  hasArabicChars,
  hasLatinChars,
  parseStickerMessage,
  resolveTextDirection,
} from '../../utils/gameLogic';
import { StickerBubble, StickerPickerDrawer } from '../Stickers';

export interface ArcadeHostChatCardProps {
  room: HostArcadeRoom;
  currentUid: string;
  isHostOfRoom: boolean;
  isOfflineCloud: boolean;
  isArabic: boolean;
  chatInput: string;
  stickerOpen: boolean;
  feedRef: React.RefObject<HTMLDivElement | null>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChatInputChange: (value: string) => void;
  onToggleSticker: () => void;
  onCloseSticker: () => void;
  onSendChat: (e?: React.FormEvent, customText?: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onPlayClick: () => void;
}

export const ArcadeHostChatCard: React.FC<ArcadeHostChatCardProps> = ({
  room,
  currentUid,
  isHostOfRoom,
  isOfflineCloud,
  isArabic,
  chatInput,
  stickerOpen,
  feedRef,
  inputRef,
  onChatInputChange,
  onToggleSticker,
  onCloseSticker,
  onSendChat,
  onDeleteMessage,
  onPlayClick,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const messages = room.messages || [];

  return (
    <div
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card stack-sm ${isArabic ? 'arabic-text' : ''}`}
      data-testid="host-arcade-player-chat"
    >
      <div className="row-between row-wrap">
        <strong className="small">
          {tr(`💬 Player & Team Chat (${messages.length})`, `💬 دردشة اللاعبين والفرق (${messages.length})`)}
        </strong>
        <span className="xs muted">
          {tr(`Live across players in ${room.roomCode}`, `مباشر بين اللاعبين في ${room.roomCode}`)}
        </span>
      </div>
      <div ref={feedRef} className="chat-feed" style={{ maxHeight: 240, minHeight: 140 }}>
        {messages.length === 0 ? (
          <p className="xs muted" style={{ margin: '12px auto', textAlign: 'center' }}>
            {tr(
              'Say hi, coordinate answers, or drop a sticker for your squad!',
              'ألقِ التحية أو نسّق الإجابات أو أرسل ملصقاً لفريقك!'
            )}
          </p>
        ) : (
          messages.map((m) => {
            const mine = m.senderUid === currentUid;
            const sticker = parseStickerMessage(m.text);
            const textDir = resolveTextDirection(m.text);
            return (
              <div key={m.id} className={`chat-row ${mine ? 'mine' : ''}`}>
                <div className="row" style={{ gap: 6, marginBottom: 2 }}>
                  <bdi dir={resolveTextDirection(m.senderName)} className="xs" style={{ fontWeight: 800 }}>
                    {m.senderName}
                  </bdi>
                  <span className="xs muted">{formatRelTime(m.createdAtMs)}</span>
                  {(mine || isHostOfRoom) && !isOfflineCloud ? (
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ padding: '0 4px', fontSize: '0.72rem', minHeight: 22 }}
                      aria-label={tr(`Delete message from ${m.senderName}`, `حذف رسالة ${m.senderName}`)}
                      onClick={() => onDeleteMessage(m.id)}
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
                {sticker ? (
                  <StickerBubble stickerId={sticker.id} label={sticker.label} emoji={sticker.emoji} />
                ) : (
                  <div className={`chat-bubble ${mine ? 'mine' : 'other'}`}>
                    <span
                      dir={textDir}
                      className={`bidi-auto ${hasArabicChars(m.text) && !hasLatinChars(m.text) ? 'arabic-text' : ''}`}
                      style={{ unicodeBidi: 'plaintext', display: 'block' }}
                    >
                      {m.text}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {stickerOpen ? (
        <StickerPickerDrawer
          onSelect={(st: StickerItem) => {
            onCloseSticker();
            onSendChat(undefined, encodeStickerMessage(st));
          }}
          onClose={onCloseSticker}
        />
      ) : null}

      <form onSubmit={(e) => onSendChat(e)} className="row">
        <button
          type="button"
          className={`btn-icon ${stickerOpen ? 'btn-primary' : ''}`}
          aria-label={tr('Toggle host arcade sticker drawer', 'فتح أو إغلاق لوحة الملصقات')}
          aria-expanded={stickerOpen}
          onClick={() => {
            onPlayClick();
            onToggleSticker();
          }}
        >
          🎭
        </button>
        <input
          ref={inputRef}
          type="text"
          dir="auto"
          className="field flex-1"
          value={chatInput}
          onChange={(e) => onChatInputChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.nativeEvent as KeyboardEvent).isComposing) {
              if (e.key === 'Enter') e.preventDefault();
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSendChat();
            }
          }}
          placeholder={tr('Chat with room players (EN / العربية)...', 'دردش مع لاعبي الغرفة (عربي / EN)...')}
          aria-label={tr('Message host arcade players', 'مراسلة لاعبي الغرفة')}
          maxLength={320}
          data-testid="host-arcade-chat-input"
        />
        <button type="submit" className="btn btn-primary btn-sm" data-testid="host-arcade-chat-send">
          {tr('Send', 'إرسال')}
        </button>
      </form>
    </div>
  );
};
