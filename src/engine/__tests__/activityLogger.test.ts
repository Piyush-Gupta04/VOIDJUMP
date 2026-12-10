import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ActivityLogger, mergeActivityLogs, type ActivityLogFile } from '../../../server/activityLogger';

describe('ActivityLogger', () => {
  it('records player names, play time, solo runs, rooms created, and co-players', () => {
    const dir = mkdtempSync(join(tmpdir(), 'voidjump-log-'));
    const logPath = join(dir, 'player-activity-log.json');

    try {
      const logger = new ActivityLogger(logPath);

      // 1. Player enters & spends time
      logger.recordPlayerSeen('NovaPilot');
      logger.recordTimePing({ playerName: 'NovaPilot', deltaSeconds: 45, view: 'lobby' });
      logger.recordTimePing({ playerName: 'NovaPilot', deltaSeconds: 80, view: 'playing' });

      // 2. Solo Endless run
      logger.recordRunStarted({
        runId: 'solo-1',
        playerName: 'NovaPilot',
        mode: 'unlimited',
        difficulty: 'medium',
        startedAt: '2026-12-09T17:00:00.000Z',
      });
      logger.recordRunFinished({
        runId: 'solo-1',
        playerName: 'NovaPilot',
        mode: 'unlimited',
        difficulty: 'medium',
        startedAt: '2026-12-09T17:00:00.000Z',
        endedAt: '2026-12-09T17:01:20.000Z',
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

      // 3. Multiplayer room created & joined by another player
      logger.recordRoomCreated({
        roomInstanceId: 'XK92AB-1',
        roomCode: 'XK92AB',
        roomName: "NovaPilot's Sector",
        visibility: 'private',
        difficulty: 'hard',
        hostId: 'p_host',
        hostName: 'NovaPilot',
      });
      logger.recordRoomJoined({
        roomInstanceId: 'XK92AB-1',
        roomCode: 'XK92AB',
        playerId: 'p_guest',
        playerName: 'OrbitGuest',
      });
      logger.recordMatchStarted({
        roomInstanceId: 'XK92AB-1',
        roomCode: 'XK92AB',
        difficulty: 'hard',
        playerNames: ['NovaPilot', 'OrbitGuest'],
      });
      logger.recordMatchRound({
        roomInstanceId: 'XK92AB-1',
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
        finalPoints: 60,
        finalLightYears: 600,
        roomClosed: false,
      });
      logger.recordPlayerLeftRoom({
        roomInstanceId: 'XK92AB-1',
        roomCode: 'XK92AB',
        playerId: 'p_host',
        finalPoints: 10,
        finalLightYears: 100,
        roomClosed: true,
      });

      const saved = JSON.parse(readFileSync(logPath, 'utf8')) as ActivityLogFile;
      const host = saved.players['novapilot'];
      const guest = saved.players['orbitguest'];

      expect(host.playerName).toBe('NovaPilot');
      expect(host.totalTimeSpentSeconds).toBe(125);
      expect(host.totalTimeFormatted).toBe('2m 05s');
      expect(host.soloRunsPlayed).toBe(1);
      expect(host.multiplayerRoomsCreated).toBe(1);
      expect(host.playedWith).toContain('OrbitGuest');

      expect(guest.playerName).toBe('OrbitGuest');
      expect(guest.multiplayerRoomsJoined).toBe(1);
      expect(guest.playedWith).toContain('NovaPilot');

      expect(saved.soloAndDailyRuns).toHaveLength(1);
      expect(saved.soloAndDailyRuns[0].endReason).toBe('ship_destroyed');
      expect(saved.soloAndDailyRuns[0].rounds[0].userInput).toBe('Lion');

      expect(saved.rooms).toHaveLength(1);
      expect(saved.rooms[0].createdBy).toBe('NovaPilot');
      expect(saved.rooms[0].coPlayers).toEqual(['NovaPilot', 'OrbitGuest']);
      expect(saved.rooms[0].status).toBe('closed');
      expect(saved.rooms[0].matches).toHaveLength(1);
      expect(saved.rooms[0].matches[0].rounds[0].outcomes).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('merges live remote snapshots idempotently and notifies subscribers', () => {
    const dir = mkdtempSync(join(tmpdir(), 'voidjump-sync-'));
    const localPath = join(dir, 'local-log.json');
    const remotePath = join(dir, 'remote-log.json');

    try {
      const localLogger = new ActivityLogger(localPath);
      localLogger.recordTimePing({ playerName: 'Host', deltaSeconds: 60, view: 'lobby' });

      const remoteLogger = new ActivityLogger(remotePath);
      const snapshots: ActivityLogFile[] = [];
      const unsubscribe = remoteLogger.subscribe((snap) => snapshots.push(snap));

      remoteLogger.recordTimePing({ playerName: 'Host', deltaSeconds: 30, view: 'playing' });
      remoteLogger.recordTimePing({ playerName: 'Friend', deltaSeconds: 20, view: 'playing' });
      unsubscribe();

      expect(snapshots.length).toBeGreaterThanOrEqual(2);

      // Sync first snapshot
      const sync1 = mergeActivityLogs(localLogger.getSnapshot(), remoteLogger.getSnapshot(), {});
      expect(sync1.merged.players['host'].totalTimeSpentSeconds).toBe(90);
      expect(sync1.merged.players['friend'].totalTimeSpentSeconds).toBe(20);

      // Simulate another 15s from Friend on the same remote session: should NOT double-count 30/20
      remoteLogger.recordTimePing({ playerName: 'Friend', deltaSeconds: 15, view: 'playing' });
      const sync2 = mergeActivityLogs(sync1.merged, remoteLogger.getSnapshot(), sync1.checkpoint);
      expect(sync2.merged.players['host'].totalTimeSpentSeconds).toBe(90);
      expect(sync2.merged.players['friend'].totalTimeSpentSeconds).toBe(35);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
