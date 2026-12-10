import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DifficultyLevel,
  PublicRoomListing,
  RoomSnapshot,
  RoomVisibility,
} from '../types/game';

export interface MultiplayerState {
  connected: boolean;
  publicRooms: PublicRoomListing[];
  room: RoomSnapshot | null;
  yourPlayerId: string | null;
  error: string | null;
  answerRejected: {
    rejected: string;
    suggestion: string | null;
    message: string;
    id: number;
  } | null;
}

export function useMultiplayerClient() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const [state, setState] = useState<MultiplayerState>({
    connected: false,
    publicRooms: [],
    room: null,
    yourPlayerId: null,
    error: null,
    answerRejected: null,
  });

  const connect = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setState((prev) => ({ ...prev, connected: true, error: null }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        if (msg.type === 'public_rooms') {
          setState((prev) => ({
            ...prev,
            publicRooms: (msg.rooms as PublicRoomListing[]) ?? [],
          }));
        } else if (msg.type === 'room_state') {
          setState((prev) => ({
            ...prev,
            room: msg.room as RoomSnapshot,
            yourPlayerId: (msg.yourPlayerId as string) ?? prev.yourPlayerId,
            error: null,
          }));
        } else if (msg.type === 'answer_rejected') {
          setState((prev) => ({
            ...prev,
            answerRejected: {
              rejected: typeof msg.rejected === 'string' ? msg.rejected : '',
              suggestion: typeof msg.suggestion === 'string' ? msg.suggestion : null,
              message: typeof msg.message === 'string' ? msg.message : 'Not recognized — try again!',
              id: Date.now() + Math.random(),
            },
          }));
        } else if (msg.type === 'left_room') {
          setState((prev) => ({
            ...prev,
            room: null,
            yourPlayerId: null,
            error: null,
          }));
        } else if (msg.type === 'error') {
          setState((prev) => ({
            ...prev,
            error: typeof msg.message === 'string' ? msg.message : 'Room error',
          }));
        }
      } catch {
        // Ignore malformed server payload
      }
    };

    ws.onclose = () => {
      setState((prev) => ({ ...prev, connected: false }));
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, 2500);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [connect]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setState((prev) => ({
        ...prev,
        error: 'Multiplayer server is offline. Run `npm run dev` to launch the room server.',
      }));
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  const createRoom = useCallback(
    (opts: {
      playerName: string;
      roomName: string;
      visibility: RoomVisibility;
      difficulty: DifficultyLevel;
    }) => {
      send({ type: 'create_room', ...opts });
    },
    [send],
  );

  const joinRoom = useCallback(
    (code: string, playerName: string) => {
      send({ type: 'join_room', code, playerName });
    },
    [send],
  );

  const leaveRoom = useCallback(() => {
    send({ type: 'leave_room' });
    setState((prev) => ({ ...prev, room: null, yourPlayerId: null }));
  }, [send]);

  const setDifficulty = useCallback(
    (difficulty: DifficultyLevel) => {
      send({ type: 'set_difficulty', difficulty });
    },
    [send],
  );

  const startMission = useCallback(() => {
    send({ type: 'start_mission' });
  }, [send]);

  const submitAnswer = useCallback(
    (answer: string, pass = false) => {
      send({ type: 'submit_answer', answer, pass });
    },
    [send],
  );

  const nextRound = useCallback(() => {
    send({ type: 'next_round' });
  }, [send]);

  const requestRematch = useCallback(() => {
    send({ type: 'request_rematch' });
  }, [send]);

  const sendChat = useCallback(
    (text: string, replyToId?: string) => {
      send({ type: 'send_chat', text, replyToId });
    },
    [send],
  );

  const reactChat = useCallback(
    (messageId: string, emoji: string) => {
      send({ type: 'react_chat', messageId, emoji });
    },
    [send],
  );

  const refreshRooms = useCallback(() => {
    send({ type: 'list_rooms' });
  }, [send]);

  return {
    ...state,
    clearError,
    createRoom,
    joinRoom,
    leaveRoom,
    setDifficulty,
    startMission,
    submitAnswer,
    nextRound,
    requestRematch,
    sendChat,
    reactChat,
    refreshRooms,
  };
}
