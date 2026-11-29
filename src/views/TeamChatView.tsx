import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { encodeStickerMessage, parseStickerMessage } from '../utils/gameLogic';
import { formatRelTime } from '../utils/constants';
import { CefrBadge } from '../components/CefrBadge';
import { StickerBubble, StickerPickerDrawer } from '../components/Stickers';
import { TranslatableText } from '../components/TranslatableText';

export const TeamChatView: React.FC = () => {
  const {
    teams,
    activeTeamId,
    setActiveTeamId,
    messagesByTeam,
    sendTeamMessage,
    toggleTeamMessagePin,
    deleteTeamMessage,
    currentUid,
    navigate,
    sfx,
  } = useApp();

  const [text, setText] = useState('');
  const [showStickers, setShowStickers] = useState(false);

  const clubChannels = teams.filter((t) => !t.name.toLowerCase().includes('squad'));
  const channelList = clubChannels.length > 0 ? clubChannels : teams;
  const activeChannel = channelList.find((t) => t.id === activeTeamId) || channelList[0];
  const msgs = (activeChannel ? messagesByTeam[activeChannel.id] : []) || [];

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || !text.trim()) return;
    sfx.playClick();
    await sendTeamMessage(activeChannel.id, text.trim());
    setText('');
  };

  return (
    <div className="split-pane chat-split-pane" data-testid="club-chat-view">
      {/* Channels Sidebar */}
      <aside className="card stack-sm chat-sidebar-pane" aria-label="Club chat channels">
        <div className="row-between">
          <h2 className="card-title" style={{ margin: 0 }}>
            Club Channels
          </h2>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('arcade')}>
            🎮 Arcade
          </button>
        </div>

        <div className="stack-xs">
          {channelList.map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={`team-hud-pill ${activeChannel?.id === ch.id ? 'active' : ''}`}
              onClick={() => {
                sfx.playClick();
                setActiveTeamId(ch.id);
              }}
            >
              <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
                <strong
                  style={{
                    fontSize: '0.88rem',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  📣 {ch.name}
                </strong>
                <span className="xs muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {ch.motto}
                </span>
              </div>
              <CefrBadge level={ch.cefrLevel} />
            </button>
          ))}
        </div>

        <div className="card card-soft-primary stack-xs" style={{ padding: 12 }}>
          <span className="xs" style={{ fontWeight: 800 }}>
            Host Multiplayer & Party Rooms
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
                <h1 className="section-title" style={{ margin: 0 }}>
                  {activeChannel.name}
                </h1>
                <span className="xs muted">{activeChannel.motto}</span>
              </div>
              <CefrBadge level={activeChannel.cefrLevel} />
            </div>

            <div className="chat-scroll card" style={{ padding: 12, minHeight: 280 }}>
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
                        <span className="xs muted" style={{ fontWeight: 700 }}>
                          {m.senderName} {m.senderRole === 'LEADER' ? '· Host' : ''} · {formatRelTime(m.createdAtMs)}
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
                  void sendTeamMessage(activeChannel.id, encodeStickerMessage(st));
                  setShowStickers(false);
                }}
              />
            ) : null}

            <form onSubmit={handleSend} className="row">
              <button
                type="button"
                className="btn-icon"
                data-testid="chat-sticker-toggle"
                aria-label="Open WhatsApp stickers"
                aria-expanded={showStickers}
                onClick={() => {
                  sfx.playClick();
                  setShowStickers((v) => !v);
                }}
              >
                😊
              </button>
              <input
                type="text"
                className="field flex-1"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={`Write to ${activeChannel.name}... (tap any English word to translate)`}
                aria-label="Club chat input"
              />
              <button type="submit" className="btn btn-primary btn-sm">
                Send
              </button>
            </form>
          </>
        ) : (
          <p className="muted">Select a club channel to chat.</p>
        )}
      </section>
    </div>
  );
};
