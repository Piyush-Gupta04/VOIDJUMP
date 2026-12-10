import { describe, expect, it } from 'vitest';
import {
  ActivityLogger,
  MemoryActivityStore,
  type ActivitySnapshot,
} from '../../../server/activityLogger';

describe('ActivityLogger (Server-Side Supabase Store Model)', () => {
  it('records all gameplay, room, invite, and score events and builds admin summaries', async () => {
    const store = new MemoryActivityStore();
    const logger = new ActivityLogger(store);
    const streamed: ActivitySnapshot[] = [];
    const unsubscribe = logger.subscribe((snap) => streamed.push(snap));

    // 1. Player seen + active time
    logger.recordPlayerSeen('NovaPilot', 'u_1');
    logger.recordTimePing({
      playerId: 'u_1',
      playerName: 'NovaPilot',
      deltaSeconds: 45,
      view: 'playing',
    });

    // 2. Solo Endless run with score_updated + answer_rejected + game_finished
    logger.recordRunStarted({
      runId: 'solo-1',
      playerId: 'u_1',
      playerName: 'NovaPilot',
      mode: 'unlimited',
      difficulty: 'medium',
    });
    logger.recordAnswerRejected({
      playerId: 'u_1',
      playerName: 'NovaPilot',
      mode: 'unlimited',
      runId: 'solo-1',
      promptId: 'easy-animals-wild',
      rejectedInput: 'Lian',
      suggestion: 'Lion',
    });
    logger.recordSoloScoreUpdated({
      runId: 'solo-1',
      playerId: 'u_1',
      playerName: 'NovaPilot',
      mode: 'unlimited',
      roundNumber: 1,
      promptId: 'easy-animals-wild',
      category: 'Animals',
      question: 'Name a wild mammal.',
      userInput: 'Lion',
      matchedCanonical: 'Lion',
      tier: 'orbit',
      pointsDelta: 10,
      lightYearsDelta: 100,
      totalPoints: 10,
      totalLightYears: 100,
    });
    logger.recordRunFinished({
      runId: 'solo-1',
      playerId: 'u_1',
      playerName: 'NovaPilot',
      mode: 'unlimited',
      difficulty: 'medium',
      startedAt: '2026-12-10T10:00:00.000Z',
      endedAt: '2026-12-10T10:01:20.000Z',
      durationSeconds: 80,
      endReason: 'ship_destroyed',
      results: [
        {
          promptId: 'easy-animals-wild',
          category: 'Animals',
          question: 'Name a wild mammal.',
          userInput: 'Lion',
          matchedCanonical: 'Lion',
          tier: 'orbit',
          points: 10,
          lightYears: 100,
          timeUsedSeconds: 4.2,
          timedOut: false,
          fuzzyMatched: false,
          showcaseAnswers: [],
        },
      ],
    });

    // 3. Multiplayer room created + invite shared + guest joined via invite + match + leave + delete
    logger.recordRoomCreated({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      roomName: "NovaPilot's Sector",
      visibility: 'private',
      difficulty: 'hard',
      hostId: 'p_host',
      hostName: 'NovaPilot',
    });
    logger.recordInviteShared({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      roomName: "NovaPilot's Sector",
      visibility: 'private',
      playerId: 'p_host',
      playerName: 'NovaPilot',
    });
    logger.recordRoomJoined({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      playerId: 'p_guest',
      playerName: 'OrbitGuest',
      viaInvite: true,
    });
    logger.recordRoomDifficultyChanged({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      playerId: 'p_host',
      playerName: 'NovaPilot',
      difficulty: 'abyss',
    });
    logger.recordMatchStarted({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      difficulty: 'abyss',
      hostId: 'p_host',
      hostName: 'NovaPilot',
      playerNames: ['NovaPilot', 'OrbitGuest'],
      totalRounds: 7,
    });
    logger.recordMatchRound({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      roundNumber: 1,
      promptId: 'hard-deepsea',
      category: 'Deep Sea',
      question: 'Name a deep-sea trench or zone.',
      outcomes: [
        {
          playerId: 'p_host',
          playerName: 'NovaPilot',
          userInput: 'Mariana Trench',
          matchedCanonical: 'Mariana Trench',
          tier: 'orbit',
          points: 10,
          lightYears: 100,
          fuzzyMatched: false,
        },
        {
          playerId: 'p_guest',
          playerName: 'OrbitGuest',
          userInput: 'Hadal Zone',
          matchedCanonical: 'Hadal Zone',
          tier: 'nebula',
          points: 60,
          lightYears: 600,
          fuzzyMatched: false,
        },
      ],
      standings: [
        { playerId: 'p_guest', playerName: 'OrbitGuest', totalPoints: 60, totalLightYears: 600 },
        { playerId: 'p_host', playerName: 'NovaPilot', totalPoints: 10, totalLightYears: 100 },
      ],
    });
    logger.recordMatchFinished({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      standings: [
        { playerId: 'p_guest', playerName: 'OrbitGuest', totalPoints: 60, totalLightYears: 600 },
        { playerId: 'p_host', playerName: 'NovaPilot', totalPoints: 10, totalLightYears: 100 },
      ],
    });
    logger.recordPlayerLeftRoom({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      playerId: 'p_guest',
      playerName: 'OrbitGuest',
      finalPoints: 60,
      finalLightYears: 600,
      roomClosed: false,
    });
    logger.recordPlayerLeftRoom({
      roomInstanceId: 'XK92AB-1',
      roomCode: 'XK92AB',
      playerId: 'p_host',
      playerName: 'NovaPilot',
      finalPoints: 10,
      finalLightYears: 100,
      roomClosed: true,
    });

    await logger.flush();
    unsubscribe();

    expect(streamed.length).toBeGreaterThan(0);

    const allLogs = await logger.listLogs({ limit: 100 });
    const types = new Set(allLogs.logs.map((l) => l.event_type));
    expect(types.has('player_registered')).toBe(true);
    expect(types.has('play_time_recorded')).toBe(true);
    expect(types.has('player_joined')).toBe(true);
    expect(types.has('player_left')).toBe(true);
    expect(types.has('room_created')).toBe(true);
    expect(types.has('room_deleted')).toBe(true);
    expect(types.has('invite_created')).toBe(true);
    expect(types.has('invite_used')).toBe(true);
    expect(types.has('game_started')).toBe(true);
    expect(types.has('game_finished')).toBe(true);
    expect(types.has('score_updated')).toBe(true);
    expect(types.has('answer_rejected')).toBe(true);
    expect(types.has('round_revealed')).toBe(true);
    expect(types.has('difficulty_changed')).toBe(true);

    const summary = await logger.getAdminSummary();
    expect(summary.players['novapilot'].totalTimeSpentSeconds).toBeGreaterThanOrEqual(45);
    expect(summary.players['novapilot'].playedWith).toContain('OrbitGuest');
    expect(summary.rooms).toHaveLength(1);
    expect(summary.rooms[0].status).toBe('closed');
    expect(summary.soloAndDailyRuns).toHaveLength(1);
  });

  it('filters logs cleanly by player, room, eventType, and date range', async () => {
    const store = new MemoryActivityStore();
    await store.insertEvents([
      {
        timestamp: '2026-12-08T12:00:00.000Z',
        player_id: 'p1',
        player_name: 'Alice',
        room_id: 'ROOM01',
        event_type: 'player_joined',
        event_data: {},
      },
      {
        timestamp: '2026-12-10T14:30:00.000Z',
        player_id: 'p2',
        player_name: 'Bob',
        room_id: 'ROOM02',
        event_type: 'score_updated',
        event_data: { pointsDelta: 60 },
      },
      {
        timestamp: '2026-12-10T15:00:00.000Z',
        player_id: 'p1',
        player_name: 'Alice',
        room_id: 'ROOM02',
        event_type: 'game_finished',
        event_data: {},
      },
    ]);

    const logger = new ActivityLogger(store);

    const byPlayer = await logger.listLogs({ player: 'alice' });
    expect(byPlayer.total).toBe(2);

    const byRoom = await logger.listLogs({ room: 'ROOM02' });
    expect(byRoom.total).toBe(2);

    const byDateRange = await logger.listLogs({ from: '2026-12-10', to: '2026-12-10' });
    expect(byDateRange.total).toBe(2);

    const combined = await logger.listLogs({
      player: 'Alice',
      room: 'ROOM02',
      eventType: 'game_finished',
      from: '2026-12-10',
      to: '2026-12-10',
    });
    expect(combined.total).toBe(1);
    expect(combined.logs[0].event_type).toBe('game_finished');
  });
});
