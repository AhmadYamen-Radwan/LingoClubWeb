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
import { AVATAR_COLOR_HEX, CEFR_LEVELS } from '../utils/constants';
import { formatRelTimeLocalized } from '../utils/i18n';
import { CefrBadge } from '../components/CefrBadge';
import { StickerBubble, StickerPickerDrawer } from '../components/Stickers';
import { TranslatableText } from '../components/TranslatableText';

const CLUB_COLORS = ['INDIGO', 'MINT', 'CORAL', 'AMBER', 'PURPLE'] as const;

export const TeamChatView: React.FC = () => {
  const {
    teams,
    activeTeamId,
    setActiveTeamId,
    createClub,
    removeClub,
    messagesByTeam,
    sendTeamMessage,
    toggleTeamMessagePin,
    deleteTeamMessage,
    currentUid,
    profile,
    navigate,
    toast,
    language,
    isArabic,
    uiStrings,
  } = useApp();
  const { play } = useSound();

  const [text, setText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showAddClub, setShowAddClub] = useState(false);
  const [clubName, setClubName] = useState('');
  const [clubMotto, setClubMotto] = useState('');
  const [clubLevel, setClubLevel] = useState<string>(profile.learningLevel || CefrLevel.B1);
  const [clubColor, setClubColor] = useState<string>('INDIGO');
  const [creatingClub, setCreatingClub] = useState(false);

  const chatFeedRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const clubChannels = teams.filter((t) => !t.name.toLowerCase().includes('squad'));
  const channelList = clubChannels.length > 0 ? clubChannels : teams;
  const activeChannel = channelList.find((t) => t.id === activeTeamId) || channelList[0];
  const msgs = (activeChannel ? messagesByTeam[activeChannel.id] : []) || [];

  useEffect(() => {
    const box = chatFeedRef.current;
    if (!box) return;
    box.scrollTop = box.scrollHeight;
  }, [activeChannel?.id, msgs.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || sendingMsg) return;
    const payload = text.trim();
    if (!payload) return;
    // Clear immediately before awaiting so fast subsequent typing is never wiped
    setText('');
    setSendingMsg(true);
    play('button-click');
    try {
      await sendTeamMessage(activeChannel.id, payload);
    } catch (err) {
      setText((prev) => prev || payload);
      toast(err instanceof Error ? err.message : 'Unable to send message.', 'error');
    } finally {
      setSendingMsg(false);
      inputRef.current?.focus();
    }
  };

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingClub) return;
    const cleanName = clubName.trim();
    const cleanMotto = clubMotto.trim() || 'Party games, quizzes & sticker chat!';
    if (cleanName.length < 2) {
      toast('Club name needs at least 2 characters.', 'error');
      return;
    }
    setCreatingClub(true);
    try {
      await createClub({
        name: cleanName,
        motto: cleanMotto,
        cefrLevel: clubLevel,
        accentColor: clubColor,
      });
      play('unlock');
      setClubName('');
      setClubMotto('');
      setShowAddClub(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to add club.', 'error');
    } finally {
      setCreatingClub(false);
    }
  };

  return (
    <div className="split-pane chat-split-pane" data-testid="club-chat-view">
      {/* Channels Sidebar */}
      <aside className="card stack-sm chat-sidebar-pane" aria-label="Club chat channels">
        <div className="row-between row-wrap">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {uiStrings.views.chatChannelsTitle(channelList.length)}
          </h2>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${showAddClub ? 'btn-outline' : 'btn-primary'} ${isArabic ? 'arabic-text' : ''}`}
              data-testid="add-club-toggle"
              onClick={() => {
                play('button-click');
                setShowAddClub((v) => !v);
              }}
            >
              {showAddClub ? uiStrings.views.cancelBtn : uiStrings.views.chatAddClubBtn}
            </button>
          </div>
        </div>

        {showAddClub ? (
          <form
            onSubmit={(e) => void handleCreateClub(e)}
            className="card card-soft-primary stack-xs"
            style={{ padding: 12 }}
            data-testid="add-club-form"
          >
            <label htmlFor="new-club-name" className="field-label" style={{ marginBottom: 2 }}>
              New Club Name
            </label>
            <input
              id="new-club-name"
              type="text"
              dir="auto"
              className="field"
              value={clubName}
              onChange={(e) => setClubName(e.target.value)}
              placeholder="e.g. Detective Riddles Club or نادي الألغاز"
              maxLength={50}
              required
            />
            <label htmlFor="new-club-motto" className="field-label" style={{ marginBottom: 2 }}>
              Topic / Motto
            </label>
            <input
              id="new-club-motto"
              type="text"
              dir="auto"
              className="field"
              value={clubMotto}
              onChange={(e) => setClubMotto(e.target.value)}
              placeholder="Crime facts, Roblox Obby & Arabic quizzes"
              maxLength={120}
            />
            <div className="row-between row-wrap" style={{ gap: 8 }}>
              <select
                className="field field-compact"
                value={clubLevel}
                onChange={(e) => setClubLevel(e.target.value)}
                aria-label="Club CEFR level"
              >
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
              <div className="row" style={{ gap: 6 }}>
                {CLUB_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Select ${c} color`}
                    onClick={() => setClubColor(c)}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: '50%',
                      border: clubColor === c ? '3px solid var(--ink)' : '2px solid var(--surface)',
                      background: AVATAR_COLOR_HEX[c] || '#563AE4',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={creatingClub || clubName.trim().length < 2}
              data-testid="create-club-submit"
            >
              {creatingClub ? 'Creating...' : 'Create Club Channel'}
            </button>
          </form>
        ) : null}

        <div className="stack-xs">
          {channelList.length === 0 ? (
            <div className="card card-soft-amber stack-xs" style={{ padding: 12 }} data-testid="empty-clubs-box">
              <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
                {isArabic ? 'لا توجد نوادي في الصالة حالياً.' : 'No clubs in your Lounge yet.'}
              </span>
              <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic
                  ? 'أنشئ نادياً جديداً بالأعلى لبدء المحادثة.'
                  : 'Create a custom club above to start chatting.'}
              </span>
            </div>
          ) : (
            channelList.map((ch) => (
              <div
                key={ch.id}
                className={`club-channel-row ${activeChannel?.id === ch.id ? 'active' : ''}`}
                data-testid={`club-row-${ch.id}`}
              >
                <button
                  type="button"
                  className="club-select-btn"
                  onClick={() => {
                    play('button-click');
                    setActiveTeamId(ch.id);
                  }}
                >
                  <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                    <strong
                      dir={resolveTextDirection(ch.name)}
                      className={hasArabicChars(ch.name) ? 'arabic-text' : 'bidi-auto'}
                      style={{
                        fontSize: '0.88rem',
                        lineHeight: 1.35,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      <bdi dir="ltr">📣</bdi> <bdi dir={resolveTextDirection(ch.name)}>{ch.name}</bdi>
                    </strong>
                    <span
                      dir={resolveTextDirection(ch.motto)}
                      className={`xs muted ${hasArabicChars(ch.motto) ? 'arabic-text' : 'bidi-auto'}`}
                      style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                      {ch.motto}
                    </span>
                  </div>
                  <CefrBadge level={ch.cefrLevel} />
                </button>
                <button
                  type="button"
                  className="club-remove-btn"
                  data-testid={`remove-club-${ch.id}`}
                  aria-label={`Remove ${ch.name} from Lounge`}
                  title={`Remove ${ch.name}`}
                  onClick={() => {
                    play('button-click');
                    void removeClub(ch.id);
                  }}
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>

        <div className="card card-soft-primary stack-xs" style={{ padding: 12 }}>
          <span className="xs" style={{ fontWeight: 800 }}>
            Host Multiplayer &amp; Party Rooms
          </span>
          <span className="xs muted">
            Looking to play teams? A Host sets up team matches in Quiz Clash or Interactive Arcade!
          </span>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('quiz')}>
              ⚡ Quiz Host
            </button>
            <button type="button" className="btn btn-mint btn-sm" onClick={() => navigate('arcade')}>
              🎮 Arcade Host
            </button>
          </div>
        </div>
      </aside>

      {/* Main Message Feed & WhatsApp Stickers Drawer */}
      <section className="card stack-sm chat-main-pane" aria-label="Active club messages">
        {activeChannel ? (
          <>
            <div className="row-between row-wrap">
              <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                <h1
                  dir={resolveTextDirection(activeChannel.name)}
                  className={`section-title ${hasArabicChars(activeChannel.name) ? 'arabic-text' : 'bidi-auto'}`}
                  style={{ margin: 0 }}
                >
                  {activeChannel.name}
                </h1>
                <span
                  dir={resolveTextDirection(activeChannel.motto)}
                  className={`xs muted ${hasArabicChars(activeChannel.motto) ? 'arabic-text' : 'bidi-auto'}`}
                >
                  {activeChannel.motto}
                </span>
              </div>
              <CefrBadge level={activeChannel.cefrLevel} />
            </div>

            <div
              ref={chatFeedRef}
              className="chat-scroll card"
              style={{ padding: 12, minHeight: 280 }}
              data-testid="club-chat-feed"
            >
              {msgs.length === 0 ? (
                <p className="small muted" style={{ textAlign: 'center', margin: '36px 0' }}>
                  Start the conversation or open the WhatsApp Sticker drawer below!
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
                      <div className="row-between" style={{ gap: 10, marginBottom: 4 }}>
                        <span className="xs muted bidi-auto" style={{ fontWeight: 700 }}>
                          <bdi dir={resolveTextDirection(m.senderName)}>{m.senderName}</bdi>{' '}
                          {m.senderRole === 'LEADER' ? '· Host ' : ''}· {formatRelTimeLocalized(m.createdAtMs, language)}
                        </span>
                        <div className="row" style={{ gap: 4 }}>
                          {(mine || activeChannel.leaderUid === currentUid) ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ minHeight: 28, padding: '0 6px', fontSize: '0.72rem' }}
                                aria-label={m.pinned ? 'Unpin message' : 'Pin message'}
                                onClick={() => void toggleTeamMessagePin(activeChannel.id, m.id, !m.pinned)}
                              >
                                {m.pinned ? '📌' : '📍'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ minHeight: 28, padding: '0 6px', fontSize: '0.72rem' }}
                                aria-label={`Delete message from ${m.senderName}`}
                                onClick={() => void deleteTeamMessage(activeChannel.id, m.id)}
                              >
                                ✕
                              </button>
                            </>
                          ) : null}
                        </div>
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

            {showStickers ? (
              <StickerPickerDrawer
                onClose={() => setShowStickers(false)}
                onSelect={(st) => {
                  play('sticker-pop');
                  void sendTeamMessage(activeChannel.id, encodeStickerMessage(st));
                  setShowStickers(false);
                }}
              />
            ) : null}

            <form onSubmit={(e) => void handleSend(e)} className="row">
              <button
                type="button"
                className="btn-icon"
                data-testid="chat-sticker-toggle"
                aria-label="Open WhatsApp stickers"
                aria-expanded={showStickers}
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
                data-testid="club-chat-input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing && e.key === 'Enter') {
                    e.preventDefault();
                  }
                }}
                placeholder={`Write to ${activeChannel.name}... (English or العربية)`}
                aria-label="Club chat input"
              />
              <button
                type="submit"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                disabled={sendingMsg || !text.trim()}
              >
                {uiStrings.views.chatSendBtn}
              </button>
            </form>
          </>
        ) : (
          <p className={`muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic
              ? 'اختر قناة أو أنشئ نادياً جديداً لبدء المحادثة.'
              : 'Select or add a club channel to start chatting.'}
          </p>
        )}
      </section>
    </div>
  );
};
