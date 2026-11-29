import React, { useEffect, useRef, useState } from 'react';
import { CefrLevel } from '../types';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import {
  encodeStickerMessage,
  hasArabicChars,
  parseStickerMessage,
  resolveTextDirection,
} from '../utils/gameLogic';
import { StickerBubble, StickerPickerDrawer } from './Stickers';
import { TranslatableText } from './TranslatableText';

export const InGameChatModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const {
    teams,
    activeTeamId,
    setActiveTeamId,
    createClub,
    removeClub,
    messagesByTeam,
    sendTeamMessage,
    currentUid,
    profile,
    toast,
  } = useApp();
  const { play } = useSound();

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [newClubName, setNewClubName] = useState('');
  const feedRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  const activeTeam = teams.find((t) => t.id === activeTeamId) || teams[0];
  const msgs = (activeTeam ? messagesByTeam[activeTeam.id] : []) || [];

  useEffect(() => {
    if (!open || !feedRef.current) return;
    feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [activeTeam?.id, msgs.length, open]);

  if (!open) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || sending) return;
    const payload = text.trim();
    if (!payload) return;
    setText('');
    setSending(true);
    play('button-click');
    try {
      await sendTeamMessage(activeTeam.id, payload);
    } catch (err) {
      setText((prev) => prev || payload);
      toast(err instanceof Error ? err.message : 'Could not send message.', 'error');
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleQuickCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newClubName.trim();
    if (clean.length < 2) {
      toast('Club name needs at least 2 characters.', 'error');
      return;
    }
    try {
      await createClub({
        name: clean,
        motto: 'Quick game club channel',
        cefrLevel: profile.learningLevel || CefrLevel.B1,
        accentColor: 'INDIGO',
      });
      play('unlock');
      setNewClubName('');
      setShowQuickAdd(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to add club.', 'error');
    }
  };

  return (
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-label="In-game Club Chat"
      onClick={onClose}
      data-testid="in-game-chat-modal"
    >
      <div className="modal-card stack-sm" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <div>
            <h3 className="card-title" style={{ margin: 0 }}>
              Club Lounge &amp; Stickers
            </h3>
            <span
              dir={resolveTextDirection(activeTeam?.name)}
              className={`xs muted ${hasArabicChars(activeTeam?.name) ? 'arabic-text' : 'bidi-auto'}`}
            >
              {activeTeam?.name || 'Club Channel'}
            </span>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              data-testid="modal-add-club-btn"
              onClick={() => {
                play('button-click');
                setShowQuickAdd((v) => !v);
              }}
            >
              {showQuickAdd ? 'Close' : '+ Club'}
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label="Close in-game chat"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        {showQuickAdd ? (
          <form onSubmit={(e) => void handleQuickCreateClub(e)} className="row" style={{ gap: 6 }}>
            <input
              type="text"
              dir="auto"
              className="field flex-1"
              value={newClubName}
              onChange={(e) => setNewClubName(e.target.value)}
              placeholder="New club channel name..."
              maxLength={50}
              aria-label="New club channel name"
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={newClubName.trim().length < 2}>
              Add
            </button>
          </form>
        ) : null}

        <div className="scroll-x">
          {teams.map((t) => (
            <div key={t.id} className="row" style={{ gap: 2, flexShrink: 0 }}>
              <button
                type="button"
                dir={resolveTextDirection(t.name)}
                className={`chip ${activeTeam?.id === t.id ? 'selected' : ''} ${hasArabicChars(t.name) ? 'arabic-text' : ''}`}
                onClick={() => {
                  play('button-click');
                  setActiveTeamId(t.id);
                }}
              >
                {t.name}
              </button>
              {teams.length > 1 ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ minHeight: 32, padding: '0 6px', fontSize: '0.72rem' }}
                  aria-label={`Remove ${t.name}`}
                  onClick={() => void removeClub(t.id)}
                >
                  ✕
                </button>
              ) : null}
            </div>
          ))}
        </div>

        <div ref={feedRef} className="chat-scroll card" style={{ padding: 10, minHeight: 180 }}>
          {msgs.length === 0 ? (
            <p className="small muted" style={{ textAlign: 'center', margin: '24px 0' }}>
              No messages here yet. Send a clue or sticker!
            </p>
          ) : (
            msgs.map((m) => {
              const mine = m.senderUid === currentUid;
              const sticker = parseStickerMessage(m.text);
              return (
                <div
                  key={m.id}
                  className={`chat-bubble ${mine ? 'mine' : ''} ${m.pinned ? 'pinned' : ''}`}
                >
                  <div
                    dir={resolveTextDirection(m.senderName)}
                    className="xs muted bidi-auto"
                    style={{ fontWeight: 700, marginBottom: 4 }}
                  >
                    {m.senderName}
                  </div>
                  {sticker ? (
                    <StickerBubble
                      stickerId={sticker.id}
                      label={sticker.label}
                      emoji={sticker.emoji}
                    />
                  ) : (
                    <TranslatableText text={m.text} />
                  )}
                </div>
              );
            })
          )}
        </div>

        {showStickers && activeTeam ? (
          <StickerPickerDrawer
            onClose={() => setShowStickers(false)}
            onSelect={(st) => {
              play('sticker-pop');
              void sendTeamMessage(activeTeam.id, encodeStickerMessage(st));
              setShowStickers(false);
            }}
          />
        ) : null}

        <form onSubmit={(e) => void handleSend(e)} className="row">
          <button
            type="button"
            className="btn-icon"
            aria-label="Toggle WhatsApp sticker drawer"
            onClick={() => {
              play('button-click');
              setShowStickers((v) => !v);
            }}
          >
            😊
          </button>
          <input
            ref={inputRef}
            type="text"
            dir="auto"
            className="field flex-1"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing && e.key === 'Enter') {
                e.preventDefault();
              }
            }}
            placeholder="Message Club Lounge..."
            aria-label="Club chat message"
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={sending || !text.trim()}>
            Send
          </button>
        </form>
      </div>
    </div>
  );
};
