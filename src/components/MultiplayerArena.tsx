import { useEffect, useRef, useState } from 'react';
import type { DifficultyLevel, RoomChatMessage, RoomVisibility } from '../types/game';
import {
  DIFFICULTY_META,
  getCosmicZone,
  ROUND_DURATION_SECONDS,
  TIER_META,
} from '../engine/matcher';
import { soundEngine } from '../engine/sound';
import { saveNickname } from '../engine/storage';
import type { useMultiplayerClient } from '../engine/multiplayerClient';
import { PauseMenuModal } from './Modals';
import { SpaceFlightOverlay, useAnimatedFlightTelemetry } from './SpaceFlightOverlay';

const CHAT_COMPOSER_EMOJIS = [
  '🚀', '🔥', '😂', '😮', '❤️', '👏', '👍', '🤯',
  '👽', '🛸', '🌌', '⭐', '💀', '😭', '😎', '💯',
] as const;

const CHAT_QUICK_REACTS = ['👍', '❤️', '😂', '🔥', '😮', '🚀', '👏', '🤯'] as const;

interface RoomChatBoxProps {
  messages: RoomChatMessage[];
  yourPlayerId: string | null;
  title: string;
  placeholder: string;
  onSend: (text: string, replyToId?: string) => void;
  onReact: (messageId: string, emoji: string) => void;
}

function formatChatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function RoomChatBox({
  messages,
  yourPlayerId,
  title,
  placeholder,
  onSend,
  onReact,
}: RoomChatBoxProps) {
  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<RoomChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const scrollToMessage = (messageId: string) => {
    const target = msgRefs.current[messageId];
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === messageId ? null : prev));
    }, 1400);
  };

  const handleInsertEmoji = (emoji: string) => {
    setDraft((prev) => {
      if (prev.length + emoji.length > 240) return prev;
      return `${prev}${emoji}`;
    });
    inputRef.current?.focus();
  };

  const handleStartReply = (msg: RoomChatMessage) => {
    setReplyingTo(msg);
    setReactPickerMsgId(null);
    inputRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSend(cleaned, replyingTo?.id);
    setDraft('');
    setReplyingTo(null);
    setShowEmojiPicker(false);
  };

  return (
    <section
      className="vj-panel-low"
      style={{
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        borderColor: 'var(--outline-variant)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span className="font-label" style={{ fontSize: 11, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">forum</span>
          <span>{title}</span>
        </span>
        <span className="font-label tabular-nums" style={{ fontSize: 10, color: 'var(--outline)' }}>
          {messages.length} {messages.length === 1 ? 'MSG' : 'MSGS'}
        </span>
      </div>

      <div
        ref={listRef}
        style={{
          height: 220,
          overflowY: 'auto',
          padding: '10px 12px',
          borderRadius: 2,
          background: 'var(--surface-lowest)',
          border: '1px solid var(--outline-variant)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {messages.length === 0 ? (
          <div style={{ color: 'var(--outline)', fontSize: 12, margin: 'auto 0', textAlign: 'center' }}>
            No crew messages yet. Say hello or talk about the questions!
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.playerId === yourPlayerId;
            const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
              ([, users]) => Array.isArray(users) && users.length > 0,
            );
            const isReactOpen = reactPickerMsgId === msg.id;
            const isHighlighted = highlightedMsgId === msg.id;
            return (
              <div
                key={msg.id}
                ref={(el) => {
                  msgRefs.current[msg.id] = el;
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isMe ? 'flex-end' : 'flex-start',
                  gap: 4,
                  padding: isHighlighted ? '4px 6px' : undefined,
                  borderRadius: 2,
                  background: isHighlighted ? 'rgba(255, 185, 95, 0.12)' : undefined,
                  transition: 'background 180ms ease-out',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 10,
                    flexWrap: 'wrap',
                    justifyContent: isMe ? 'flex-end' : 'flex-start',
                  }}
                >
                  <span
                    className="font-label"
                    style={{
                      color: isMe ? 'var(--primary)' : msg.isHost ? 'var(--secondary)' : 'var(--on-surface-variant)',
                      fontWeight: 700,
                    }}
                  >
                    {msg.playerName}
                    {msg.isHost ? ' ★' : ''}
                    {isMe ? ' (YOU)' : ''}
                  </span>
                  <span className="tabular-nums" style={{ color: 'var(--outline)' }}>
                    {formatChatTime(msg.timestamp)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStartReply(msg)}
                    title={`Reply to ${msg.playerName}`}
                    aria-label={`Reply to ${msg.playerName}`}
                    className="font-label"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 2,
                      padding: '1px 5px',
                      fontSize: 9,
                      borderRadius: 2,
                      border: '1px solid var(--outline-variant)',
                      background: 'var(--surface-container-low)',
                      color: 'var(--on-surface-variant)',
                      cursor: 'pointer',
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 11 }} aria-hidden="true">reply</span>
                    <span>REPLY</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReactPickerMsgId((prev) => (prev === msg.id ? null : msg.id))}
                    title="Add emoji reaction"
                    aria-label="Add emoji reaction"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 2,
                      padding: '1px 5px',
                      fontSize: 10,
                      borderRadius: 2,
                      border: `1px solid ${isReactOpen ? 'var(--secondary)' : 'var(--outline-variant)'}`,
                      background: isReactOpen ? 'rgba(255, 185, 95, 0.14)' : 'var(--surface-container-low)',
                      color: isReactOpen ? 'var(--secondary)' : 'var(--on-surface-variant)',
                      cursor: 'pointer',
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 12 }} aria-hidden="true">add_reaction</span>
                  </button>
                </div>

                <div
                  style={{
                    maxWidth: '88%',
                    padding: '6px 10px',
                    borderRadius: 2,
                    fontSize: 13,
                    lineHeight: 1.4,
                    wordBreak: 'break-word',
                    background: isMe ? 'rgba(138, 235, 255, 0.14)' : 'var(--surface-container)',
                    border: `1px solid ${isMe ? 'var(--primary)' : 'var(--outline-variant)'}`,
                    color: 'var(--on-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                  }}
                >
                  {msg.replyTo && (
                    <button
                      type="button"
                      onClick={() => scrollToMessage(msg.replyTo!.id)}
                      style={{
                        textAlign: 'left',
                        padding: '4px 8px',
                        borderRadius: 2,
                        border: 'none',
                        borderLeft: '2px solid var(--secondary)',
                        background: 'rgba(8, 13, 29, 0.55)',
                        color: 'var(--on-surface-variant)',
                        fontSize: 11,
                        lineHeight: 1.3,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1,
                      }}
                    >
                      <span className="font-label" style={{ fontSize: 9, color: 'var(--secondary)' }}>
                        ↩ {msg.replyTo.playerName}
                      </span>
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                        }}
                      >
                        {msg.replyTo.text}
                      </span>
                    </button>
                  )}
                  <span>{msg.text}</span>
                </div>

                {isReactOpen && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 4,
                      padding: '4px 6px',
                      borderRadius: 2,
                      background: 'var(--surface-container-high)',
                      border: '1px solid var(--secondary)',
                    }}
                  >
                    {CHAT_QUICK_REACTS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          onReact(msg.id, emoji);
                          setReactPickerMsgId(null);
                        }}
                        style={{
                          background: 'transparent',
                          border: '1px solid transparent',
                          borderRadius: 2,
                          padding: '2px 5px',
                          fontSize: 14,
                          lineHeight: 1,
                          cursor: 'pointer',
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                {reactionEntries.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 4,
                      justifyContent: isMe ? 'flex-end' : 'flex-start',
                    }}
                  >
                    {reactionEntries.map(([emoji, users]) => {
                      const reactedByMe = Boolean(yourPlayerId && users.some((u) => u.playerId === yourPlayerId));
                      const reactorNames = users.map((u) => u.playerName).join(', ');
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => onReact(msg.id, emoji)}
                          title={`${emoji} ${reactorNames}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 6px',
                            borderRadius: 2,
                            fontSize: 11,
                            cursor: 'pointer',
                            background: reactedByMe ? 'rgba(138, 235, 255, 0.18)' : 'var(--surface-container)',
                            border: `1px solid ${reactedByMe ? 'var(--primary)' : 'var(--outline-variant)'}`,
                            color: reactedByMe ? 'var(--primary)' : 'var(--on-surface-variant)',
                          }}
                        >
                          <span>{emoji}</span>
                          <span className="font-label tabular-nums" style={{ fontSize: 10 }}>
                            {users.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {replyingTo && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '6px 10px',
            borderRadius: 2,
            background: 'var(--surface-container)',
            border: '1px solid var(--secondary)',
            borderLeft: '3px solid var(--secondary)',
          }}
        >
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span className="font-label" style={{ fontSize: 9, color: 'var(--secondary)' }}>
              REPLYING TO {replyingTo.playerName}
            </span>
            <span
              style={{
                fontSize: 12,
                color: 'var(--on-surface-variant)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {replyingTo.text}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            aria-label="Cancel reply"
            style={{
              background: 'transparent',
              border: '1px solid var(--outline-variant)',
              borderRadius: 2,
              color: 'var(--on-surface-variant)',
              cursor: 'pointer',
              padding: '2px 6px',
              fontSize: 12,
              flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>
      )}

      {showEmojiPicker && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            padding: '8px 10px',
            borderRadius: 2,
            background: 'var(--surface-container)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          {CHAT_COMPOSER_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleInsertEmoji(emoji)}
              style={{
                padding: '4px 6px',
                borderRadius: 2,
                background: 'var(--surface-lowest)',
                border: '1px solid var(--outline-variant)',
                fontSize: 15,
                lineHeight: 1,
                cursor: 'pointer',
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
        <button
          type="button"
          onClick={() => setShowEmojiPicker((prev) => !prev)}
          aria-label="Toggle emoji picker"
          title="Insert emoji"
          className="vj-secondary-btn"
          style={{
            padding: '8px 10px',
            borderColor: showEmojiPicker ? 'var(--secondary)' : undefined,
            color: showEmojiPicker ? 'var(--secondary)' : undefined,
          }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">mood</span>
        </button>
        <input
          ref={inputRef}
          type="text"
          className="vj-input"
          value={draft}
          maxLength={240}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={replyingTo ? `Reply to ${replyingTo.playerName}...` : placeholder}
          aria-label={title}
        />
        <button
          type="submit"
          className="vj-secondary-btn"
          disabled={!draft.trim()}
          style={{
            padding: '8px 16px',
            borderColor: draft.trim() ? 'var(--primary)' : undefined,
            color: draft.trim() ? 'var(--primary)' : undefined,
            opacity: draft.trim() ? 1 : 0.6,
          }}
        >
          SEND
        </button>
      </form>
    </section>
  );
}

interface InviteRoomPreview {
  code: string;
  name: string;
  hostName: string;
  visibility: RoomVisibility;
  difficulty: DifficultyLevel;
  playerCount: number;
  maxPlayers: number;
  phase: string;
}

interface MultiplayerArenaProps {
  client: ReturnType<typeof useMultiplayerClient>;
  initialRoomCode: string | null;
  onClearInviteCode?: () => void;
  callsign: string;
  onChangeCallsign: (val: string) => void;
  defaultDifficulty: DifficultyLevel;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenSettings?: () => void;
  onOpenDiscoveryLog: () => void;
  onExitToLobby: () => void;
}

const DIFFICULTIES: DifficultyLevel[] = ['easy', 'medium', 'hard', 'abyss'];

export function MultiplayerArena({
  client,
  initialRoomCode,
  onClearInviteCode,
  callsign,
  onChangeCallsign,
  defaultDifficulty,
  soundOn,
  onToggleSound,
  onOpenSettings,
  onOpenDiscoveryLog,
  onExitToLobby,
}: MultiplayerArenaProps) {
  const [roomName, setRoomName] = useState('');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(defaultDifficulty);
  const [joinCode, setJoinCode] = useState(() => initialRoomCode ?? '');
  const [copiedLink, setCopiedLink] = useState(false);

  const [answerInput, setAnswerInput] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [timeLeft, setTimeLeft] = useState(ROUND_DURATION_SECONDS);
  const [rejectionMessage, setRejectionMessage] = useState<string | null>(null);
  const [spellingSuggestion, setSpellingSuggestion] = useState<{ input: string; suggestion: string } | null>(null);
  const [rejectedAttempts, setRejectedAttempts] = useState<string[]>([]);
  const [shakeCount, setShakeCount] = useState(0);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [reportPlayerFilter, setReportPlayerFilter] = useState<string>('all');
  const [invitePreview, setInvitePreview] = useState<{
    loading: boolean;
    found: boolean | null;
    room: InviteRoomPreview | null;
  }>({ loading: false, found: null, room: null });
  const [pendingInviteJoin, setPendingInviteJoin] = useState(false);
  const [editingInviteName, setEditingInviteName] = useState(() => !callsign.trim());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const trimmedName = callsign.trim();
  const hasName = trimmedName.length > 0;
  const autoJoinedRoomRef = useRef<string | null>(null);
  const lastRoundKeyRef = useRef<string>('');
  const lastWholeSecondRef = useRef<number>(ROUND_DURATION_SECONDS);
  const lastRejectedIdRef = useRef<number>(0);

  const room = client.room;
  const me = room?.players.find((p) => p.id === client.yourPlayerId) ?? null;
  const isHost = Boolean(room && client.yourPlayerId === room.hostId);
  const myLy = me?.totalLightYears ?? 0;
  const myPoints = me?.totalPoints ?? 0;
  const { displayLy, displayPoints, warping, lastGainLy } = useAnimatedFlightTelemetry(
    myLy,
    myPoints,
  );

  useEffect(() => {
    saveNickname(callsign);
  }, [callsign]);

  // Fetch room metadata when arriving via an invite link (?room=CODE)
  useEffect(() => {
    if (!initialRoomCode || room) return;
    let cancelled = false;
    setInvitePreview((prev) => ({ ...prev, loading: true }));
    fetch(`/api/room-info?code=${encodeURIComponent(initialRoomCode)}`)
      .then((res) => res.json())
      .then((data: { found?: boolean; room?: InviteRoomPreview }) => {
        if (cancelled) return;
        setInvitePreview({
          loading: false,
          found: Boolean(data.found && data.room),
          room: data.found && data.room ? data.room : null,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setInvitePreview({ loading: false, found: null, room: null });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialRoomCode, room]);

  // Auto-join invited room automatically whenever player already has a saved name,
  // or flush a queued join once WebSocket finishes connecting
  useEffect(() => {
    if (!initialRoomCode || room || !client.connected || client.error) return;
    if (invitePreview.found === false) return;
    if (pendingInviteJoin && trimmedName) {
      setPendingInviteJoin(false);
      autoJoinedRoomRef.current = initialRoomCode;
      client.joinRoom(initialRoomCode, trimmedName);
      return;
    }
    if (!editingInviteName && trimmedName && autoJoinedRoomRef.current !== initialRoomCode) {
      autoJoinedRoomRef.current = initialRoomCode;
      client.joinRoom(initialRoomCode, trimmedName);
    }
  }, [
    initialRoomCode,
    room,
    client.connected,
    client.error,
    invitePreview.found,
    pendingInviteJoin,
    editingInviteName,
    trimmedName,
    client,
  ]);

  // Auto-focus name input only when the player has not entered a name yet
  useEffect(() => {
    if (initialRoomCode && !room && (editingInviteName || !hasName)) {
      const t = window.setTimeout(() => nameInputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [initialRoomCode, room, editingInviteName, hasName]);

  useEffect(() => {
    if (!room) return;
    const key = `${room.code}-${room.phase}-${room.roundIndex}`;
    if (lastRoundKeyRef.current !== key) {
      lastRoundKeyRef.current = key;
      if (room.phase === 'playing') {
        setAnswerInput('');
        setShowHint(false);
        setRejectionMessage(null);
        setSpellingSuggestion(null);
        setRejectedAttempts([]);
        setShakeCount(0);
        lastWholeSecondRef.current = ROUND_DURATION_SECONDS;
        soundEngine.playLaunch();
        window.setTimeout(() => inputRef.current?.focus(), 40);
      } else if (room.phase === 'reveal' && me) {
        const myOutcome = room.revealOutcomes.find((o) => o.playerId === me.id);
        if (myOutcome) {
          soundEngine.playTierReveal(myOutcome.tier);
        }
      }
    }
  }, [room, me]);

  useEffect(() => {
    const rej = client.answerRejected;
    if (!rej || rej.id === lastRejectedIdRef.current) return;
    lastRejectedIdRef.current = rej.id;
    soundEngine.playTierReveal('misfire');
    setRejectionMessage(rej.message);
    setSpellingSuggestion(
      rej.suggestion ? { input: rej.rejected, suggestion: rej.suggestion } : null,
    );
    if (rej.rejected) {
      setRejectedAttempts((prev) => (prev.includes(rej.rejected) ? prev : [...prev, rej.rejected]));
    }
    setShakeCount((c) => c + 1);
    setAnswerInput('');
    window.setTimeout(() => inputRef.current?.focus(), 10);
  }, [client.answerRejected]);

  useEffect(() => {
    if (!room || room.phase !== 'playing' || !room.roundEndsAt) return;
    const endsAt = room.roundEndsAt;

    const tick = () => {
      const remaining = Math.max(0, (endsAt - Date.now()) / 1000);
      setTimeLeft(remaining);
      const whole = Math.ceil(remaining);
      if (whole < lastWholeSecondRef.current && whole > 0 && whole <= 5 && !me?.hasSubmitted) {
        lastWholeSecondRef.current = whole;
        soundEngine.playTick(whole <= 3);
      }
    };

    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [room?.phase, room?.roundEndsAt, me?.hasSubmitted, room]);

  const handleCopyInviteLink = async (code: string) => {
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  /* 1. INVITE LINK JOIN GATE (?room=CODE) OR ROOM HUB */
  if (!room) {
    if (initialRoomCode) {
      const preview = invitePreview.room;
      const previewDiff = preview ? DIFFICULTY_META[preview.difficulty] : null;
      const roomClosedOrMissing = invitePreview.found === false;

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 560, margin: '0 auto', width: '100%' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="vj-secondary-btn"
              onClick={() => {
                setPendingInviteJoin(false);
                onClearInviteCode?.();
              }}
            >
              ← ALL ROOMS
            </button>
            <span
              className="vj-status-badge"
              style={{
                borderColor: client.connected ? 'var(--success)' : 'var(--secondary)',
                color: client.connected ? 'var(--success)' : 'var(--secondary)',
              }}
            >
              <span
                className="vj-status-dot"
                style={{ background: client.connected ? 'var(--success)' : 'var(--secondary)' }}
              />
              <span>{client.connected ? 'WARP RELAY ONLINE' : 'CONNECTING TO RELAY...'}</span>
            </span>
          </div>

          {client.error && (
            <div
              className="vj-panel"
              style={{
                padding: '12px 16px',
                borderColor: 'var(--error)',
                background: 'rgba(147, 0, 10, 0.35)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <span style={{ color: 'var(--error)', fontSize: 13 }}>{client.error}</span>
              <button
                type="button"
                onClick={client.clearError}
                className="font-label"
                style={{ background: 'none', border: 'none', color: 'var(--error)', cursor: 'pointer', fontSize: 11 }}
              >
                DISMISS
              </button>
            </div>
          )}

          <div className="vj-panel" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span className="vj-season-badge">
                {preview?.visibility === 'private' ? 'PRIVATE ROOM INVITE' : 'ROOM INVITE'} • {initialRoomCode}
              </span>
              {preview && previewDiff && (
                <span
                  className="font-label"
                  style={{
                    padding: '4px 8px',
                    borderRadius: 2,
                    fontSize: 10,
                    background: previewDiff.badgeBg,
                    border: `1px solid ${previewDiff.color}`,
                    color: previewDiff.color,
                  }}
                >
                  {previewDiff.label.toUpperCase()} • {preview.playerCount}/{preview.maxPlayers} PILOTS
                </span>
              )}
            </div>

            {roomClosedOrMissing ? (
              <>
                <h1 className="font-display" style={{ margin: 0, fontSize: 28, color: 'var(--error)' }}>
                  ROOM {initialRoomCode} NOT FOUND
                </h1>
                <p style={{ margin: 0, color: 'var(--on-surface-variant)', fontSize: 14, lineHeight: 1.5 }}>
                  This room may have closed, or the host left before you joined. Ask your friend for a fresh invite link or create your own room.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="vj-primary-btn"
                    onClick={() => onClearInviteCode?.()}
                  >
                    CREATE OR BROWSE ROOMS
                  </button>
                  <button type="button" className="vj-secondary-btn" onClick={onExitToLobby}>
                    MAIN MENU
                  </button>
                </div>
              </>
            ) : hasName && !editingInviteName && !client.error ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <h1 className="font-display" style={{ margin: 0, fontSize: 28, color: 'var(--primary)' }}>
                    {preview ? `BOARDING "${preview.name.toUpperCase()}"` : `JOINING ROOM ${initialRoomCode}`}
                  </h1>
                  <p style={{ margin: '6px 0 0', color: 'var(--on-surface-variant)', fontSize: 13 }}>
                    Entering as <strong style={{ color: 'var(--on-surface)' }}>{trimmedName}</strong>
                    {preview ? ` (Host: ${preview.hostName})` : ''}...
                  </p>
                </div>

                <button
                  type="button"
                  className="vj-primary-btn"
                  style={{ justifyContent: 'center' }}
                  disabled={!client.connected}
                  onClick={() => {
                    autoJoinedRoomRef.current = initialRoomCode;
                    client.joinRoom(initialRoomCode, trimmedName);
                  }}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">rocket_launch</span>
                  <span>
                    {client.connected ? `ENTER ROOM ${initialRoomCode}` : `CONNECTING TO ${initialRoomCode}...`}
                  </span>
                </button>

                <div style={{ display: 'flex', justifyContent: 'center', gap: 18, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setEditingInviteName(true)}
                    className="font-label"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--primary)',
                      fontSize: 11,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                  >
                    Switch name ({trimmedName})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingInviteJoin(false);
                      onClearInviteCode?.();
                    }}
                    className="font-label"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--outline)',
                      fontSize: 11,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                  >
                    Browse other rooms
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <h1 className="font-display" style={{ margin: 0, fontSize: 30, color: 'var(--primary)' }}>
                    {preview ? `JOIN "${preview.name.toUpperCase()}"` : `JOIN ROOM ${initialRoomCode}`}
                  </h1>
                  <p style={{ margin: '6px 0 0', color: 'var(--on-surface-variant)', fontSize: 13 }}>
                    {preview
                      ? `Hosted by ${preview.hostName}. Enter your name once — we'll remember it next time.`
                      : "Enter your name once to join this room directly — we'll remember it next time."}
                  </p>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!trimmedName) {
                      setNameError('Please enter your name before joining this room.');
                      nameInputRef.current?.focus();
                      return;
                    }
                    setEditingInviteName(false);
                    if (!client.connected) {
                      setPendingInviteJoin(true);
                      return;
                    }
                    autoJoinedRoomRef.current = initialRoomCode;
                    client.joinRoom(initialRoomCode, trimmedName);
                  }}
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label htmlFor="invite-player-name" className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
                        YOUR NAME
                      </label>
                      <span
                        className="font-label"
                        style={{
                          fontSize: 10,
                          color: nameError ? 'var(--error)' : hasName ? 'var(--success)' : 'var(--secondary)',
                        }}
                      >
                        {nameError ? 'REQUIRED' : hasName ? 'READY' : '* REQUIRED'}
                      </span>
                    </div>
                    <input
                      ref={nameInputRef}
                      id="invite-player-name"
                      type="text"
                      required
                      className="vj-input font-label"
                      style={{
                        borderColor: nameError ? 'var(--error)' : !hasName ? 'var(--secondary)' : undefined,
                      }}
                      maxLength={16}
                      value={callsign}
                      onChange={(e) => {
                        onChangeCallsign(e.target.value);
                        if (nameError && e.target.value.trim()) {
                          setNameError(null);
                        }
                      }}
                      placeholder="Enter your name..."
                    />
                    {nameError && (
                      <div role="alert" style={{ fontSize: 12, color: 'var(--error)', marginTop: 6 }}>
                        {nameError}
                      </div>
                    )}
                  </div>

                  <button type="submit" className="vj-primary-btn" style={{ justifyContent: 'center' }}>
                    <span className="material-symbols-outlined" aria-hidden="true">login</span>
                    <span>
                      {pendingInviteJoin && !client.connected
                        ? `CONNECTING TO ${initialRoomCode}...`
                        : preview
                          ? `JOIN ${preview.hostName.toUpperCase()}'S ROOM (${initialRoomCode})`
                          : `JOIN ROOM ${initialRoomCode}`}
                    </span>
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setPendingInviteJoin(false);
                    onClearInviteCode?.();
                  }}
                  className="font-label"
                  style={{
                    alignSelf: 'center',
                    background: 'none',
                    border: 'none',
                    color: 'var(--outline)',
                    fontSize: 11,
                    cursor: 'pointer',
                    textDecoration: 'underline',
                  }}
                >
                  Create or browse other rooms instead
                </button>
              </>
            )}
          </div>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="vj-secondary-btn" onClick={onExitToLobby}>
            ← LAUNCH DECK
          </button>
          <span
            className="vj-status-badge"
            style={{
              borderColor: client.connected ? 'var(--success)' : 'var(--error)',
              color: client.connected ? 'var(--success)' : 'var(--error)',
            }}
          >
            <span
              className="vj-status-dot"
              style={{ background: client.connected ? 'var(--success)' : 'var(--error)' }}
            />
            <span>{client.connected ? 'WARP RELAY ONLINE' : 'CONNECTING TO RELAY...'}</span>
          </span>
        </div>

        {client.error && (
          <div
            className="vj-panel"
            style={{
              padding: '12px 16px',
              borderColor: 'var(--error)',
              background: 'rgba(147, 0, 10, 0.35)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <span style={{ color: 'var(--error)', fontSize: 13 }}>{client.error}</span>
            <button
              type="button"
              onClick={client.clearError}
              className="font-label"
              style={{ background: 'none', border: 'none', color: 'var(--error)', cursor: 'pointer', fontSize: 11 }}
            >
              DISMISS
            </button>
          </div>
        )}

        <div className="vj-panel" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', maxWidth: 320, marginBottom: 6 }}>
            <label htmlFor="mp-player-name" className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
              YOUR NAME
            </label>
            <span
              className="font-label"
              style={{
                fontSize: 10,
                color: nameError ? 'var(--error)' : hasName ? 'var(--success)' : 'var(--secondary)',
              }}
            >
              {nameError ? 'REQUIRED' : hasName ? 'READY' : '* REQUIRED'}
            </span>
          </div>
          <input
            ref={nameInputRef}
            id="mp-player-name"
            type="text"
            required
            className="vj-input font-label"
            style={{
              maxWidth: 320,
              borderColor: nameError ? 'var(--error)' : !hasName ? 'var(--secondary)' : undefined,
            }}
            maxLength={16}
            value={callsign}
            onChange={(e) => {
              onChangeCallsign(e.target.value);
              if (nameError && e.target.value.trim()) {
                setNameError(null);
              }
            }}
            placeholder="Enter your name..."
          />
          {nameError ? (
            <div role="alert" style={{ fontSize: 12, color: 'var(--error)', marginTop: 6 }}>
              {nameError}
            </div>
          ) : !hasName ? (
            <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 6 }}>
              Enter your name before creating or joining a room.
            </div>
          ) : null}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 18 }}>
          {/* Create Room */}
          <div className="vj-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <span className="vj-season-badge">HOST UP TO 4 PILOTS</span>
              <h2 className="font-display" style={{ margin: 0, fontSize: 26, color: 'var(--primary)' }}>
                CREATE ROOM
              </h2>
              <p style={{ margin: 0, color: 'var(--on-surface-variant)', fontSize: 13, lineHeight: 1.5 }}>
                Open a public room for anyone online, or create a private room with an invite link only for your friends.
              </p>

              <input
                type="text"
                className="vj-input"
                maxLength={20}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Room title (optional)"
              />

              <div>
                <div className="font-label" style={{ fontSize: 10, color: 'var(--on-surface-variant)', marginBottom: 6 }}>
                  ROOM PRIVACY
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={visibility === 'public' ? 'vj-panel-high font-label' : 'vj-panel-low font-label'}
                    style={{
                      padding: '10px',
                      cursor: 'pointer',
                      fontSize: 11,
                      color: visibility === 'public' ? 'var(--primary)' : 'var(--on-surface-variant)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">public</span>
                    PUBLIC
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    className={visibility === 'private' ? 'vj-panel-high font-label' : 'vj-panel-low font-label'}
                    style={{
                      padding: '10px',
                      cursor: 'pointer',
                      fontSize: 11,
                      borderColor: visibility === 'private' ? '#FF5DF0' : undefined,
                      color: visibility === 'private' ? '#FF5DF0' : 'var(--on-surface-variant)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">lock</span>
                    PRIVATE LINK
                  </button>
                </div>
              </div>

              <div>
                <div className="font-label" style={{ fontSize: 10, color: 'var(--on-surface-variant)', marginBottom: 6 }}>
                  QUESTION LEVEL
                </div>
                <div className="vj-diff-grid">
                  {DIFFICULTIES.map((lvl) => {
                    const m = DIFFICULTY_META[lvl];
                    const active = difficulty === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setDifficulty(lvl)}
                        className="font-label"
                        style={{
                          padding: '8px 6px',
                          borderRadius: 2,
                          cursor: 'pointer',
                          fontSize: 11,
                          fontWeight: 700,
                          border: active ? `2px solid ${m.color}` : '2px solid var(--outline-variant)',
                          background: active ? m.badgeBg : 'var(--surface-low)',
                          color: active ? m.color : 'var(--on-surface-variant)',
                        }}
                      >
                        {m.label.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="vj-primary-btn"
              disabled={!client.connected}
              style={{ opacity: client.connected && hasName ? 1 : 0.72 }}
              onClick={() => {
                if (!trimmedName) {
                  setNameError('Please enter your name before creating a room.');
                  nameInputRef.current?.focus();
                  return;
                }
                client.createRoom({
                  playerName: trimmedName,
                  roomName: roomName.trim() || `${trimmedName}'s Sector`,
                  visibility,
                  difficulty,
                });
              }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">rocket_launch</span>
              <span>CREATE {visibility === 'private' ? 'PRIVATE' : 'PUBLIC'} ROOM</span>
            </button>
          </div>

          {/* Join Room & Public Browser */}
          <div className="vj-panel" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span className="vj-status-badge" style={{ alignSelf: 'flex-start' }}>
              JOIN BY CODE OR PUBLIC BROWSER
            </span>
            <h2 className="font-display" style={{ margin: 0, fontSize: 26, color: 'var(--primary)' }}>
              JOIN A ROOM
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!trimmedName) {
                  setNameError('Please enter your name before joining a room.');
                  nameInputRef.current?.focus();
                  return;
                }
                if (!joinCode.trim()) return;
                client.joinRoom(joinCode.trim().toUpperCase(), trimmedName);
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <input
                type="text"
                className="vj-input font-label"
                style={{ textTransform: 'uppercase', letterSpacing: '0.12em' }}
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ROOM CODE"
              />
              <button
                type="submit"
                className="vj-primary-btn"
                disabled={!client.connected || !joinCode.trim()}
              >
                JOIN
              </button>
            </form>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
              <span className="font-label" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                PUBLIC ROOMS ({client.publicRooms.length})
              </span>
              <button
                type="button"
                onClick={client.refreshRooms}
                className="font-label"
                style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: 11, cursor: 'pointer' }}
              >
                REFRESH
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 230, overflowY: 'auto' }}>
              {client.publicRooms.length === 0 ? (
                <div className="vj-panel-low" style={{ padding: 14, fontSize: 13, color: 'var(--outline)' }}>
                  No public rooms open right now. Create one to launch with others!
                </div>
              ) : (
                client.publicRooms.map((r) => {
                  const diff = DIFFICULTY_META[r.difficulty];
                  const full = r.playerCount >= r.maxPlayers;
                  return (
                    <div
                      key={r.code}
                      className="vj-panel-low"
                      style={{
                        padding: '10px 12px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{r.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                          Host: {r.hostName} •{' '}
                          <span className="font-label" style={{ fontSize: 10, color: diff.color }}>
                            {diff.label.toUpperCase()}
                          </span>{' '}
                          • <span className="tabular-nums">{r.playerCount}/{r.maxPlayers}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="vj-secondary-btn"
                        style={{ padding: '7px 12px', opacity: hasName && !full && client.connected ? 1 : 0.72 }}
                        disabled={full || !client.connected}
                        onClick={() => {
                          if (!trimmedName) {
                            setNameError('Please enter your name before joining a room.');
                            nameInputRef.current?.focus();
                            return;
                          }
                          client.joinRoom(r.code, trimmedName);
                        }}
                      >
                        {full ? 'FULL' : 'JOIN'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* 2. WAITING LOBBY */
  const roomDiffMeta = DIFFICULTY_META[room.difficulty];

  if (room.phase === 'waiting') {
    const emptySlots = Math.max(0, room.maxPlayers - room.players.length);

    return (
      <div className="vj-panel" style={{ padding: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="vj-status-badge">
              <span>{room.visibility === 'private' ? 'PRIVATE LINK ROOM' : 'PUBLIC ROOM'}</span>
            </span>
            <span
              className="font-label"
              style={{
                padding: '4px 8px',
                borderRadius: 2,
                fontSize: 11,
                background: roomDiffMeta.badgeBg,
                border: `1px solid ${roomDiffMeta.color}`,
                color: roomDiffMeta.color,
              }}
            >
              {roomDiffMeta.label.toUpperCase()} LEVEL
            </span>
          </div>

          <button
            type="button"
            className="vj-secondary-btn"
            onClick={() => {
              onClearInviteCode?.();
              client.leaveRoom();
            }}
          >
            LEAVE ROOM
          </button>
        </div>

        <h1 className="font-display" style={{ margin: '14px 0 4px', fontSize: 32 }}>
          {room.name}
        </h1>
        <p style={{ margin: '0 0 18px', color: 'var(--on-surface-variant)', fontSize: 13 }}>
          ROOM CODE: <strong className="font-label" style={{ color: 'var(--primary)', letterSpacing: '0.1em' }}>{room.code}</strong> •{' '}
          {room.players.length}/{room.maxPlayers} PILOTS ABOARD
        </p>

        <div
          className="vj-panel-high"
          style={{
            padding: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 20,
          }}
        >
          <div style={{ fontSize: 13 }}>
            {room.visibility === 'private'
              ? 'Send this private invite link to your friends:'
              : 'Direct room invite link:'}
            <div style={{ fontSize: 12, color: 'var(--primary)', marginTop: 4, wordBreak: 'break-all' }}>
              {`${window.location.origin}${window.location.pathname}?room=${room.code}`}
            </div>
          </div>
          <button
            type="button"
            className="vj-primary-btn"
            style={{ padding: '9px 14px', fontSize: 12 }}
            onClick={() => void handleCopyInviteLink(room.code)}
          >
            <span>{copiedLink ? 'LINK COPIED!' : 'COPY INVITE LINK'}</span>
          </button>
        </div>

        <div className="font-label" style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 10 }}>
          CREW MANIFEST (MAX 4 PLAYERS)
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, marginBottom: 22 }}>
          {room.players.map((p) => (
            <div
              key={p.id}
              className={p.id === client.yourPlayerId ? 'vj-panel-high' : 'vj-panel-low'}
              style={{ padding: 14 }}
            >
              <div className="font-label" style={{ fontWeight: 700, fontSize: 13, color: p.isHost ? 'var(--secondary)' : 'var(--on-surface)' }}>
                {p.name} {p.isHost ? '★' : ''}
              </div>
              <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 4 }}>
                {p.id === client.yourPlayerId ? 'YOU' : p.isHost ? 'HOST' : 'READY'}
              </div>
            </div>
          ))}

          {Array.from({ length: emptySlots }).map((_, idx) => (
            <div
              key={`empty-${idx}`}
              style={{
                padding: 14,
                borderRadius: 2,
                border: '2px dashed var(--outline-variant)',
                color: 'var(--outline)',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              OPEN CREW SEAT...
            </div>
          ))}
        </div>

        {isHost ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span className="font-label" style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginRight: 4 }}>
                LEVEL:
              </span>
              {DIFFICULTIES.map((lvl) => {
                const m = DIFFICULTY_META[lvl];
                const active = room.difficulty === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => client.setDifficulty(lvl)}
                    className="font-label"
                    style={{
                      padding: '6px 10px',
                      borderRadius: 2,
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: 11,
                      border: active ? `2px solid ${m.color}` : '2px solid var(--outline-variant)',
                      background: active ? m.badgeBg : 'var(--surface-low)',
                      color: active ? m.color : 'var(--on-surface-variant)',
                    }}
                  >
                    {m.label.toUpperCase()}
                  </button>
                );
              })}
            </div>

            <button type="button" className="vj-primary-btn" onClick={client.startMission}>
              <span className="material-symbols-outlined" aria-hidden="true">rocket_launch</span>
              <span>LAUNCH 7-PROMPT MISSION</span>
            </button>
          </div>
        ) : (
          <div className="font-label" style={{ color: 'var(--primary)', fontSize: 12 }}>
            WAITING FOR HOST TO LAUNCH MISSION...
          </div>
        )}

        <div style={{ marginTop: 22 }}>
          <RoomChatBox
            messages={room.chatMessages ?? []}
            yourPlayerId={client.yourPlayerId}
            title="CREW COMMS • PRE-GAME CHAT"
            placeholder="Chat with your crew before launch..."
            onSend={client.sendChat}
            onReact={client.reactChat}
          />
        </div>
      </div>
    );
  }

  /* 3. PLAYING & REVEAL PHASES — Krillion-Style Active Gameplay HUD */
  if (room.phase === 'playing' || room.phase === 'reveal') {
    const prompt = room.currentPrompt;
    const timerScale = Math.max(0, Math.min(1, timeLeft / ROUND_DURATION_SECONDS));
    const timerColor = timeLeft <= 5 ? 'var(--error)' : timeLeft <= 10 ? 'var(--secondary)' : 'var(--primary)';
    const sortedPlayers = [...room.players].sort((a, b) => b.totalLightYears - a.totalLightYears);
    const myOutcome = room.phase === 'reveal'
      ? room.revealOutcomes.find((o) => o.playerId === client.yourPlayerId)
      : null;

    return (
      <div className="hud-shell">
        <div className="scanlines" aria-hidden="true" />

        <SpaceFlightOverlay
          displayLy={displayLy}
          warping={warping}
          lastGainLy={lastGainLy}
          damaged={myOutcome?.tier === 'misfire'}
          pilotLabel={me?.name ?? 'YOU'}
          originLabel={`ROOM ${room.code} • 0 LY`}
        />

        {/* Top Floating HUD Bar */}
        <header className="hud-topbar">
          <button
            type="button"
            onClick={() => setPauseOpen(true)}
            aria-label="Open Mission Menu"
            title="Mission Menu"
            className="vj-icon-btn"
            style={{ width: 40, height: 40 }}
          >
            <span className="material-symbols-outlined" aria-hidden="true">menu</span>
          </button>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
            <div className="hud-capsule">
              <span className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>YOUR DISTANCE</span>
              <span className="font-display tabular-nums" style={{ fontSize: 24, fontWeight: 700, color: warping ? 'var(--secondary)' : 'var(--primary)' }}>
                {displayLy.toLocaleString()} LY
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                {Array.from({ length: room.totalRounds }).map((_, i) => {
                  const isPast = i < room.roundIndex || (i === room.roundIndex && room.phase === 'reveal');
                  const isActive = i === room.roundIndex && room.phase === 'playing';
                  return (
                    <span
                      key={i}
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 2,
                        background: isActive ? 'var(--primary)' : isPast ? 'var(--secondary)' : 'var(--surface-high)',
                        border: `1px solid ${isActive ? 'var(--primary-container)' : isPast ? 'var(--tertiary)' : 'var(--outline-variant)'}`,
                        display: 'inline-block',
                      }}
                    />
                  );
                })}
              </div>
              <span className="font-label tabular-nums" style={{ fontSize: 10, color: 'var(--on-surface-variant)' }}>
                PROMPT {room.roundIndex + 1} OF {room.totalRounds} • ROOM {room.code}
              </span>
            </div>

            <div className="hud-capsule">
              <span className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>YOUR SCORE</span>
              <span className="font-display tabular-nums" style={{ fontSize: 24, fontWeight: 700, color: 'var(--secondary)' }}>
                {displayPoints}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              onClick={onOpenDiscoveryLog}
              aria-label="Open Discovery Log"
              className="vj-icon-btn"
              style={{ width: 40, height: 40 }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">menu_book</span>
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-label="Toggle sound"
              className="vj-icon-btn"
              style={{ width: 40, height: 40 }}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {soundOn ? 'volume_up' : 'volume_off'}
              </span>
            </button>
          </div>
        </header>

        {/* Center Stage */}
        <main className="hud-center-stage">
          {/* Compact Crew Telemetry Strip */}
          <div style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginBottom: 14 }}>
            {sortedPlayers.map((p, idx) => (
              <div
                key={p.id}
                className={p.id === client.yourPlayerId ? 'vj-panel-high' : 'vj-panel-low'}
                style={{ padding: '7px 10px' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                  <span className="font-label" style={{ fontSize: 10, color: p.id === client.yourPlayerId ? 'var(--primary)' : 'var(--on-surface)' }}>
                    #{idx + 1} {p.name}
                  </span>
                  {room.phase === 'playing' && (
                    <span className="font-label" style={{ fontSize: 9, color: p.hasSubmitted ? 'var(--success)' : 'var(--secondary)' }}>
                      {p.hasSubmitted ? 'LOCKED' : '...'}
                    </span>
                  )}
                </div>
                <div className="font-label tabular-nums" style={{ fontSize: 11, color: 'var(--secondary)', marginTop: 2 }}>
                  {p.totalLightYears.toLocaleString()} LY
                </div>
              </div>
            ))}
          </div>

          {room.phase === 'playing' ? (
            <section className="vj-panel" style={{ width: '100%', padding: '26px 28px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <span className="font-label" style={{ fontSize: 11, color: 'var(--secondary)' }}>
                  PROMPT {room.roundIndex + 1} OF {room.totalRounds} • {prompt?.category.toUpperCase()}
                </span>
                <span className="font-label" style={{ fontSize: 11, color: roomDiffMeta.color }}>
                  {roomDiffMeta.label.toUpperCase()} LEVEL • MAX +1,000 LY
                </span>
              </div>

              <h1 className="font-display" style={{ margin: 0, fontSize: 'clamp(26px, 3.6vw, 36px)', lineHeight: 1.18 }}>
                {prompt?.question}
              </h1>

              {me?.hasSubmitted ? (
                <div className="vj-panel-high" style={{ padding: 14, marginTop: 4 }}>
                  <div className="font-label" style={{ fontSize: 12, color: 'var(--primary)' }}>
                    ANSWER LOCKED IN — WAITING FOR CREW...
                  </div>
                </div>
              ) : (
                <>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--on-surface-variant)', textAlign: 'center' }}>
                    ▲ rarer answers fly higher into space ▲
                  </p>
                  {prompt?.hint && (
                    <div style={{ textAlign: 'center' }}>
                      {showHint ? (
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--primary)' }}>{prompt.hint}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowHint(true)}
                          className="font-label"
                          style={{ background: 'none', border: 'none', color: 'var(--outline)', fontSize: 10, cursor: 'pointer' }}
                        >
                          [ NEED A SIGNAL HINT? ]
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
          ) : (
            <section className="vj-panel" style={{ width: '100%', padding: 22 }}>
              <div className="font-label" style={{ fontSize: 11, color: 'var(--primary)', marginBottom: 10 }}>
                CREW ANSWERS REVEALED
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {room.revealOutcomes.map((o) => {
                  const m = TIER_META[o.tier];
                  return (
                    <div
                      key={o.playerId}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 2,
                        background: m.badgeBg,
                        border: `1px solid ${m.color}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div className="font-label" style={{ fontSize: 10, color: 'var(--on-surface-variant)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span>{o.playerName} {o.playerId === client.yourPlayerId ? '(YOU)' : ''}</span>
                          <span
                            className="tabular-nums"
                            style={{
                              padding: '1px 6px',
                              borderRadius: 2,
                              background: 'var(--surface-lowest)',
                              border: '1px solid var(--outline-variant)',
                              color: 'var(--primary)',
                            }}
                          >
                            {o.timedOut ? `TIMEOUT (${o.timeUsedSeconds.toFixed(1)}S)` : `${o.timeUsedSeconds.toFixed(1)}S`}
                          </span>
                        </div>
                        <div className="font-display" style={{ fontWeight: 700, fontSize: 20, marginTop: 2 }}>
                          {o.matchedCanonical ? (
                            <>
                              {o.matchedCanonical}
                              {o.fuzzyMatched && (
                                <span className="font-body" style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginLeft: 6 }}>
                                  (close spelling)
                                </span>
                              )}
                            </>
                          ) : o.userInput ? (
                            `“${o.userInput}” — NO MATCH`
                          ) : (
                            'NO ANSWER'
                          )}
                        </div>
                        {o.fact && (
                          <div style={{ fontSize: 12, color: 'var(--on-surface)', marginTop: 3 }}>{o.fact}</div>
                        )}
                      </div>
                      <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="font-label tabular-nums" style={{ fontWeight: 700, color: m.color, fontSize: 13 }}>
                          +{o.lightYears} LY
                        </div>
                        <div className="font-label" style={{ fontSize: 10, color: m.color }}>
                          {m.label.toUpperCase()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: 14 }}>
                <div className="font-label" style={{ fontSize: 10, color: 'var(--on-surface-variant)' }}>
                  RARITY SPECTRUM EXAMPLES
                </div>
                <div className="showcase-grid">
                  {room.showcaseAnswers.map((item) => {
                    const m = TIER_META[item.tier];
                    return (
                      <div key={item.tier} className="showcase-item">
                        <div className="font-label" style={{ fontSize: 10, color: m.color, fontWeight: 700 }}>
                          {m.label.toUpperCase()} (+{m.lightYears} LY)
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                          {item.canonical}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}
        </main>

        {/* Bottom Action Dock */}
        <footer className="hud-bottom-dock">
          <div style={{ maxWidth: 680, margin: '0 auto' }}>
            {room.phase === 'playing' ? (
              me?.hasSubmitted ? (
                <div style={{ textAlign: 'center' }} className="font-label">
                  <span style={{ fontSize: 12, color: 'var(--primary)' }}>
                    LOCKED IN • TIME LEFT: {Math.ceil(timeLeft)}S
                  </span>
                </div>
              ) : (
                <div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!answerInput.trim()) return;
                      client.submitAnswer(answerInput, false);
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 14 }}
                  >
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: '9999px',
                        background: 'var(--surface-container)',
                        border: `2px solid ${timerColor}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <span className="font-label tabular-nums" style={{ fontSize: 16, fontWeight: 700, color: timerColor }}>
                        {Math.ceil(timeLeft)}
                      </span>
                    </div>

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <input
                        key={shakeCount > 0 ? `mp-shake-${shakeCount}` : 'mp-steady'}
                        ref={inputRef}
                        type="text"
                        placeholder="type one cosmic or rare answer..."
                        value={answerInput}
                        onChange={(e) => {
                          setAnswerInput(e.target.value);
                          if (rejectionMessage) setRejectionMessage(null);
                          if (spellingSuggestion) setSpellingSuggestion(null);
                        }}
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                        className={`vj-input ${shakeCount > 0 ? 'shake' : ''}`}
                        style={{
                          background: 'var(--surface-low)',
                          borderColor: shakeCount > 0 && rejectionMessage ? 'var(--error)' : 'var(--primary)',
                          fontSize: 16,
                          padding: '10px 14px',
                        }}
                      />
                      <div style={{ width: '100%', height: 4, borderRadius: 2, background: 'var(--surface-high)', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: '100%',
                            background: timerColor,
                            transformOrigin: 'left',
                            transform: `scaleX(${timerScale})`,
                            transition: 'transform 80ms linear',
                          }}
                        />
                      </div>
                    </div>

                    <button type="submit" className="hud-warp-btn" disabled={!answerInput.trim()}>
                      WARP
                    </button>
                  </form>

                  {spellingSuggestion && (
                    <div
                      className="vj-panel-high"
                      style={{
                        marginTop: 10,
                        padding: '8px 12px',
                        borderColor: 'var(--secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span className="font-label" style={{ fontSize: 12, color: 'var(--secondary)' }}>
                        DO YOU MEAN: {spellingSuggestion.input} → {spellingSuggestion.suggestion.toUpperCase()}?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAnswerInput(spellingSuggestion.suggestion);
                          setSpellingSuggestion(null);
                          setRejectionMessage(null);
                          window.setTimeout(() => inputRef.current?.focus(), 10);
                        }}
                        className="vj-secondary-btn"
                        style={{ padding: '5px 12px', fontSize: 11, borderColor: 'var(--secondary)', color: 'var(--secondary)' }}
                      >
                        FILL &ldquo;{spellingSuggestion.suggestion.toUpperCase()}&rdquo;
                      </button>
                    </div>
                  )}

                  <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {rejectionMessage ? (
                        <span className="font-label" style={{ fontSize: 11, color: 'var(--error)' }}>
                          {rejectionMessage}
                        </span>
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--outline)' }}>
                          Keep guessing while time remains
                        </span>
                      )}
                      {rejectedAttempts.map((attempt) => (
                        <span
                          key={attempt}
                          style={{
                            padding: '2px 7px',
                            borderRadius: 2,
                            fontSize: 11,
                            background: 'rgba(147, 0, 10, 0.35)',
                            border: '1px solid var(--error)',
                            color: 'var(--error)',
                            textDecoration: 'line-through',
                          }}
                        >
                          {attempt}
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => client.submitAnswer('', true)}
                      className="font-label"
                      style={{ background: 'none', border: 'none', color: 'var(--on-surface-variant)', fontSize: 11, cursor: 'pointer' }}
                    >
                      PASS →
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                {isHost ? (
                  <button type="button" className="hud-next-btn" onClick={client.nextRound}>
                    <span>{room.roundIndex + 1 >= room.totalRounds ? 'FINAL PODIUM' : 'WARP HIGHER'}</span>
                    <span className="material-symbols-outlined" aria-hidden="true">arrow_upward</span>
                  </button>
                ) : (
                  <span className="font-label" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                    WAITING FOR HOST TO ADVANCE...
                  </span>
                )}
              </div>
            )}
          </div>
        </footer>

        {pauseOpen && (
          <PauseMenuModal
            title={`ROOM ${room.code}`}
            soundOn={soundOn}
            onResume={() => setPauseOpen(false)}
            onOpenDiscoveryLog={() => {
              setPauseOpen(false);
              onOpenDiscoveryLog();
            }}
            onToggleSound={onToggleSound}
            onOpenSettings={
              onOpenSettings
                ? () => {
                    setPauseOpen(false);
                    onOpenSettings();
                  }
                : undefined
            }
            onBackToMainMenu={() => {
              setPauseOpen(false);
              onExitToLobby();
            }}
          />
        )}
      </div>
    );
  }

  /* 4. FINISHED PODIUM & FULL MUTUAL CREW REPORT */
  const podium = [...room.players].sort(
    (a, b) => b.totalLightYears - a.totalLightYears || b.totalPoints - a.totalPoints,
  );
  const medals = ['🥇', '🥈', '🥉', '🚀'];
  const reportRounds = room.matchReport ?? [];
  const requesterIds = room.rematchRequesters ?? [];
  const requesterNames = room.players
    .filter((p) => requesterIds.includes(p.id) && p.id !== room.hostId)
    .map((p) => p.name);
  const didIRequestRematch = client.yourPlayerId ? requesterIds.includes(client.yourPlayerId) : false;

  const playerStatsMap = new Map<
    string,
    { hits: number; totalTime: number; avgTime: number }
  >();
  for (const p of room.players) {
    let hits = 0;
    let totalTime = 0;
    let count = 0;
    for (const rnd of reportRounds) {
      const outcome = rnd.outcomes.find((o) => o.playerId === p.id);
      if (outcome) {
        count += 1;
        totalTime += outcome.timeUsedSeconds;
        if (outcome.tier !== 'misfire') hits += 1;
      }
    }
    playerStatsMap.set(p.id, {
      hits,
      totalTime,
      avgTime: count > 0 ? totalTime / count : 0,
    });
  }

  const activeFilterValid =
    reportPlayerFilter === 'all' || room.players.some((p) => p.id === reportPlayerFilter);
  const effectivePlayerFilter = activeFilterValid ? reportPlayerFilter : 'all';

  return (
    <div className="vj-panel" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <span className="vj-season-badge">
          MISSION COMPLETE • ROOM {room.code} • {roomDiffMeta.label.toUpperCase()} LEVEL
        </span>
        <h1 className="font-display" style={{ margin: '12px 0 4px', fontSize: 34 }}>
          FINAL CREW PODIUM &amp; MATCH REPORT
        </h1>
        <p style={{ margin: 0, color: 'var(--on-surface-variant)', fontSize: 13 }}>
          Review every pilot&apos;s answers, response speed, and distance across all {room.totalRounds} prompts, then rematch or exit.
        </p>
      </div>

      {/* Live Rematch Request Banner */}
      {requesterNames.length > 0 && (
        <div
          className="vj-panel-high"
          style={{
            padding: '12px 16px',
            borderColor: 'var(--secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="material-symbols-outlined" style={{ color: 'var(--secondary)', fontSize: 20 }} aria-hidden="true">
              notifications_active
            </span>
            <span className="font-label" style={{ fontSize: 12, color: 'var(--secondary)' }}>
              {requesterNames.join(', ').toUpperCase()} REQUESTED A REMATCH!
            </span>
          </div>
          <span className="font-label tabular-nums" style={{ fontSize: 11, color: 'var(--primary)' }}>
            {requesterIds.length}/{room.players.length} READY
          </span>
        </div>
      )}

      {/* Podium Summary Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {podium.map((p, idx) => {
          const pStats = playerStatsMap.get(p.id) ?? { hits: 0, totalTime: 0, avgTime: 0 };
          const wantedRematch = requesterIds.includes(p.id);
          return (
            <div
              key={p.id}
              className={idx === 0 ? 'vj-panel-high' : 'vj-panel-low'}
              style={{
                padding: '14px 18px',
                borderColor: idx === 0 ? 'var(--secondary)' : undefined,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 24 }}>{medals[idx] ?? '🚀'}</span>
                <div>
                  <div className="font-label" style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>
                      {p.name} {p.isHost ? '★' : ''} {p.id === client.yourPlayerId ? '(YOU)' : ''}
                    </span>
                    {wantedRematch && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 2,
                          fontSize: 10,
                          background: 'rgba(52, 211, 153, 0.16)',
                          border: '1px solid var(--success)',
                          color: 'var(--success)',
                        }}
                      >
                        REMATCH READY ✓
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 4 }}>
                    {getCosmicZone(p.totalLightYears).name} •{' '}
                    <strong style={{ color: 'var(--on-surface)' }}>{p.totalPoints} pts</strong> •{' '}
                    Hits: <strong style={{ color: 'var(--primary)' }}>{pStats.hits}/{reportRounds.length || room.totalRounds}</strong> •{' '}
                    Avg: <strong className="tabular-nums" style={{ color: 'var(--secondary)' }}>{pStats.avgTime.toFixed(1)}s</strong>{' '}
                    (Total {pStats.totalTime.toFixed(1)}s)
                  </div>
                </div>
              </div>

              <div className="font-display tabular-nums" style={{ fontSize: 28, fontWeight: 700, color: 'var(--primary)' }}>
                {p.totalLightYears.toLocaleString()} LY
              </div>
            </div>
          );
        })}
      </div>

      {/* Rematch / Request Rematch / Exit Actions */}
      <div className="vj-panel-low" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {isHost && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="font-label" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
              NEXT MATCH LEVEL:
            </span>
            {DIFFICULTIES.map((lvl) => {
              const m = DIFFICULTY_META[lvl];
              const active = room.difficulty === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => client.setDifficulty(lvl)}
                  className="font-label"
                  style={{
                    padding: '5px 9px',
                    borderRadius: 2,
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: 10,
                    border: active ? `2px solid ${m.color}` : '2px solid var(--outline-variant)',
                    background: active ? m.badgeBg : 'var(--surface-lowest)',
                    color: active ? m.color : 'var(--on-surface-variant)',
                  }}
                >
                  {m.label.toUpperCase()}
                </button>
              );
            })}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          {isHost ? (
            <button type="button" className="vj-primary-btn" onClick={client.startMission}>
              <span className="material-symbols-outlined" aria-hidden="true">replay</span>
              <span>
                {requesterNames.length > 0
                  ? `ACCEPT & START REMATCH (${requesterNames.length} REQUESTED)`
                  : 'REMATCH (NEW QUESTIONS)'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              className={didIRequestRematch ? 'vj-secondary-btn' : 'vj-primary-btn'}
              style={
                didIRequestRematch
                  ? { borderColor: 'var(--success)', color: 'var(--success)' }
                  : undefined
              }
              onClick={client.requestRematch}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {didIRequestRematch ? 'check_circle' : 'replay'}
              </span>
              <span>
                {didIRequestRematch ? 'REMATCH REQUESTED ✓ (CANCEL)' : 'REQUEST REMATCH'}
              </span>
            </button>
          )}

          <button
            type="button"
            className="vj-secondary-btn"
            onClick={() => {
              onClearInviteCode?.();
              client.leaveRoom();
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">logout</span>
            <span>EXIT ROOM</span>
          </button>

          <button type="button" className="vj-secondary-btn" onClick={onExitToLobby}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">home</span>
            <span>MAIN MENU</span>
          </button>

          {!isHost && (
            <span className="font-label" style={{ color: 'var(--on-surface-variant)', fontSize: 11 }}>
              {didIRequestRematch
                ? 'HOST NOTIFIED — WAITING FOR REMATCH LAUNCH...'
                : 'REVIEW REPORT ABOVE, REQUEST REMATCH, OR EXIT'}
            </span>
          )}
        </div>
      </div>

      {/* Post-Game Crew Chat to discuss questions & answers */}
      <RoomChatBox
        messages={room.chatMessages ?? []}
        yourPlayerId={client.yourPlayerId}
        title="CREW COMMS • DISCUSS QUESTIONS & ANSWERS"
        placeholder="Discuss the questions, answers, or ask for a rematch..."
        onSend={client.sendChat}
        onReact={client.reactChat}
      />

      {/* Detailed Side-by-Side Crew Round Report */}
      {reportRounds.length > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <span className="font-label" style={{ fontSize: 11, color: 'var(--primary)' }}>
              FULL CREW QUESTION-BY-QUESTION REPORT ({reportRounds.length} ROUNDS)
            </span>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                type="button"
                onClick={() => setReportPlayerFilter('all')}
                className="font-label"
                style={{
                  padding: '4px 10px',
                  borderRadius: 2,
                  fontSize: 10,
                  cursor: 'pointer',
                  border: effectivePlayerFilter === 'all' ? '1px solid var(--primary)' : '1px solid var(--outline-variant)',
                  background: effectivePlayerFilter === 'all' ? 'rgba(138, 235, 255, 0.14)' : 'var(--surface-low)',
                  color: effectivePlayerFilter === 'all' ? 'var(--primary)' : 'var(--on-surface-variant)',
                }}
              >
                ALL PLAYERS ({room.players.length})
              </button>
              {room.players.map((p) => {
                const active = effectivePlayerFilter === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setReportPlayerFilter(p.id)}
                    className="font-label"
                    style={{
                      padding: '4px 10px',
                      borderRadius: 2,
                      fontSize: 10,
                      cursor: 'pointer',
                      border: active ? '1px solid var(--secondary)' : '1px solid var(--outline-variant)',
                      background: active ? 'rgba(255, 185, 95, 0.14)' : 'var(--surface-low)',
                      color: active ? 'var(--secondary)' : 'var(--on-surface-variant)',
                    }}
                  >
                    {p.name.toUpperCase()} {p.id === client.yourPlayerId ? '(YOU)' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {reportRounds.map((rnd) => {
              const singularityPick = rnd.showcaseAnswers.find((s) => s.tier === 'singularity');
              const visibleOutcomes =
                effectivePlayerFilter === 'all'
                  ? rnd.outcomes
                  : rnd.outcomes.filter((o) => o.playerId === effectivePlayerFilter);

              return (
                <div key={`${rnd.promptId}-${rnd.roundNumber}`} className="vj-panel-low" style={{ padding: '14px 16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <span className="font-label" style={{ fontSize: 10, color: 'var(--outline)' }}>
                      PROMPT #{rnd.roundNumber} • {rnd.category.toUpperCase()}
                    </span>
                    {singularityPick && (
                      <span style={{ fontSize: 11, color: 'var(--outline)' }}>
                        Singularity pick: <em style={{ color: 'var(--primary)' }}>{singularityPick.canonical}</em>
                      </span>
                    )}
                  </div>

                  <div style={{ fontWeight: 700, fontSize: 15, marginTop: 4, marginBottom: 10 }}>
                    {rnd.question}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {visibleOutcomes.map((o) => {
                      const m = TIER_META[o.tier];
                      const isMe = o.playerId === client.yourPlayerId;
                      return (
                        <div
                          key={`${rnd.roundNumber}-${o.playerId}`}
                          style={{
                            padding: '9px 12px',
                            borderRadius: 2,
                            background: 'var(--surface-lowest)',
                            border: `1px solid ${isMe ? 'var(--primary)' : 'var(--outline-variant)'}`,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 10,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span className="font-label" style={{ fontSize: 11, fontWeight: 700, color: isMe ? 'var(--primary)' : 'var(--on-surface)' }}>
                                {o.playerName} {isMe ? '(YOU)' : ''}
                              </span>
                              <span
                                className="font-label tabular-nums"
                                style={{
                                  fontSize: 10,
                                  color: o.timedOut ? 'var(--error)' : 'var(--primary)',
                                  padding: '1px 6px',
                                  borderRadius: 2,
                                  background: 'var(--surface-low)',
                                  border: '1px solid var(--outline-variant)',
                                }}
                              >
                                {o.timedOut ? `TIMED OUT (${o.timeUsedSeconds.toFixed(1)}S)` : `TIME: ${o.timeUsedSeconds.toFixed(1)}S`}
                              </span>
                            </div>

                            <div style={{ fontSize: 13, marginTop: 4, color: m.color, fontWeight: 700 }}>
                              {o.matchedCanonical
                                ? o.matchedCanonical
                                : o.userInput
                                  ? `“${o.userInput}” (No match)`
                                  : o.timedOut
                                    ? 'No answer (Time expired)'
                                    : 'Passed'}
                            </div>
                          </div>

                          <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div className="font-label tabular-nums" style={{ fontSize: 13, fontWeight: 700, color: m.color }}>
                              +{o.lightYears.toLocaleString()} LY ({o.points} PTS)
                            </div>
                            <div className="font-label" style={{ fontSize: 10, color: m.color, marginTop: 2 }}>
                              {m.label.toUpperCase()}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
