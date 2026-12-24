import React from 'react';
import { QuizRoom, RoomChatMessage, RoomPlayer, RoomStatus } from '../../types';
import { avatarColorForTag } from '../../utils/constants';
import {
  encodeStickerMessage,
  hasArabicChars,
  parseStickerMessage,
  resolveTextDirection,
} from '../../utils/gameLogic';
import { StickerBubble, StickerPickerDrawer } from '../Stickers';

interface QuizRoomSidebarProps {
  room: QuizRoom;
  players: RoomPlayer[];
  roomMessages: RoomChatMessage[];
  mode: 'LOCAL' | 'CLOUD';
  isHost: boolean;
  isArabic: boolean;
  isOfflineMode: boolean;
  isSlide: boolean;
  currentUid: string;
  answeredCount: number;
  confirmKickUid: string | null;
  showRoomStickers: boolean;
  roomChatText: string;
  sendingRoomChat: boolean;
  roomChatFeedRef: React.RefObject<HTMLDivElement | null>;
  roomChatInputRef: React.RefObject<HTMLInputElement | null>;
  onSetConfirmKickUid: (uid: string | null) => void;
  onKickPlayer: (uid: string, nickname: string) => void;
  onDeleteMessage: (id: string) => void;
  onToggleStickers: () => void;
  onCloseStickers: () => void;
  onSendSticker: (encoded: string) => void;
  onChangeChatText: (val: string) => void;
  onSubmitChat: (e: React.FormEvent) => void;
}

export const QuizRoomSidebar: React.FC<QuizRoomSidebarProps> = ({
  room,
  players,
  roomMessages,
  mode,
  isHost,
  isArabic,
  isOfflineMode,
  isSlide,
  currentUid,
  answeredCount,
  confirmKickUid,
  showRoomStickers,
  roomChatText,
  sendingRoomChat,
  roomChatFeedRef,
  roomChatInputRef,
  onSetConfirmKickUid,
  onKickPlayer,
  onDeleteMessage,
  onToggleStickers,
  onCloseStickers,
  onSendSticker,
  onChangeChatText,
  onSubmitChat,
}) => {
  return (
    <aside dir={isArabic ? 'rtl' : 'ltr'} className="stack-md stage-enter">
      <section className="card stack-xs" aria-label={isArabic ? 'حالة اللاعبين المتصلين' : 'Connected players status'}>
        <div className="row-between">
          <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {isArabic ? `اللاعبون (${players.length})` : `Players (${players.length})`}
          </h3>
          {room.status === RoomStatus.QUESTION ? (
            <span className="badge-pill card-soft-mint mono">
              {answeredCount}/{players.length}{' '}
              {isSlide
                ? isArabic ? 'قرأوا' : 'read'
                : isArabic ? 'أجابوا' : 'in'}
            </span>
          ) : null}
        </div>
        {players.length === 0 ? (
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic
              ? `اللاعبون المنضمون برمز ${room.roomCode} سيظهرون هنا.`
              : `Players joining with PIN ${room.roomCode} appear here.`}
          </span>
        ) : (
          <div className="stack-xs chat-feed-scroll" style={{ maxHeight: 240, overflowY: 'auto' }}>
            {players.map((p) => {
              const pUid = p.playerUid || p.uid;
              const answeredNow = Number(p.lastAnsweredQuestion ?? -1) === room.currentQuestionIndex;
              const canKick = isHost && pUid !== room.hostUid && pUid !== currentUid;
              const isConfirming = confirmKickUid === pUid;
              return (
                <div key={pUid} className="row-between" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8, minWidth: 0 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: avatarColorForTag(p.avatarColor),
                        flexShrink: 0,
                      }}
                    />
                    <span
                      dir={resolveTextDirection(p.nickname)}
                      className="small bidi-auto"
                      style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {p.nickname}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 6, flexShrink: 0, alignItems: 'center' }}>
                    {room.status === RoomStatus.QUESTION ? (
                      <span className="xs">
                        {isSlide
                          ? answeredNow
                            ? isArabic ? '✅ قرأ' : '✅ Read'
                            : isArabic ? '⏳ يقرأ' : '⏳ Reading'
                          : answeredNow ? '✅' : '⏳'}
                      </span>
                    ) : null}
                    <span className="xs mono tabular-nums" style={{ fontWeight: 800 }}>
                      {p.score}
                    </span>
                    {canKick ? (
                      <button
                        type="button"
                        className={`btn btn-sm lb-kick-btn ${isConfirming ? 'btn-danger-soft' : 'btn-ghost'}`}
                        data-testid={`roster-kick-${pUid}`}
                        aria-label={isConfirming ? `Confirm removing ${p.nickname}` : `Remove ${p.nickname}`}
                        onClick={() => {
                          if (isConfirming) {
                            onSetConfirmKickUid(null);
                            onKickPlayer(pUid, p.nickname);
                          } else {
                            onSetConfirmKickUid(pUid);
                          }
                        }}
                      >
                        {isConfirming ? (isArabic ? 'إزالة؟' : 'Kick?') : '✕'}
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card stack-sm" aria-label={isArabic ? 'دردشة الغرفة والملصقات' : 'Room chat and stickers'}>
        <div className="row-between">
          <h3 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {isArabic ? 'دردشة الغرفة' : 'Room Chat'}
          </h3>
          <span className="xs muted mono">{roomMessages.length}</span>
        </div>

        <div
          ref={roomChatFeedRef}
          className="chat-scroll card"
          style={{ padding: 10, minHeight: 180, maxHeight: 260 }}
          data-testid="quiz-room-chat-feed"
        >
          {roomMessages.length === 0 ? (
            <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ textAlign: 'center', margin: '18px 0' }}>
              {isArabic ? 'ابدأ الدردشة أو أرسل ملصقاً.' : 'Say hi or drop a sticker.'}
            </p>
          ) : (
            roomMessages.map((m) => {
              const mine = m.senderUid === currentUid;
              const st = parseStickerMessage(m.text);
              return (
                <div key={m.id} className={`chat-bubble ${mine ? 'mine' : ''}`}>
                  <div className="row-between" style={{ gap: 8, marginBottom: 4 }}>
                    <span dir={resolveTextDirection(m.senderName)} className="xs muted bidi-auto" style={{ fontWeight: 700 }}>
                      {m.senderName} {m.hostSender ? (isArabic ? '· المضيف' : '· Host') : ''}
                    </span>
                    {(mine || isHost) && !(mode === 'CLOUD' && isOfflineMode) ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ minHeight: 24, padding: '0 6px', fontSize: '0.72rem' }}
                        aria-label={`Delete message from ${m.senderName}`}
                        onClick={() => onDeleteMessage(m.id)}
                      >
                        ✕
                      </button>
                    ) : null}
                  </div>
                  {st ? (
                    <StickerBubble stickerId={st.id} label={st.label} emoji={st.emoji} />
                  ) : (
                    <span
                      dir={resolveTextDirection(m.text)}
                      className={`bidi-auto ${hasArabicChars(m.text) ? 'arabic-text' : ''}`}
                      style={{ display: 'block' }}
                    >
                      {m.text}
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        {showRoomStickers ? (
          <StickerPickerDrawer
            onClose={onCloseStickers}
            onSelect={(st) => {
              onSendSticker(encodeStickerMessage(st));
            }}
          />
        ) : null}

        <form onSubmit={onSubmitChat} className="row">
          <button
            type="button"
            className="btn-icon"
            aria-label={isArabic ? 'فتح الملصقات' : 'Open room stickers'}
            onClick={onToggleStickers}
          >
            😊
          </button>
          <input
            ref={roomChatInputRef}
            type="text"
            dir="auto"
            className="field flex-1"
            data-testid="quiz-room-chat-input"
            value={roomChatText}
            onChange={(e) => onChangeChatText(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing && e.key === 'Enter') {
                e.preventDefault();
              }
            }}
            placeholder={isArabic ? 'اكتب رسالة…' : 'Chat with players…'}
            aria-label={isArabic ? 'رسالة الدردشة' : 'Room chat message'}
          />
          <button
            type="submit"
            className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
            disabled={sendingRoomChat || !roomChatText.trim()}
          >
            {isArabic ? 'إرسال' : 'Send'}
          </button>
        </form>
      </section>
    </aside>
  );
};
