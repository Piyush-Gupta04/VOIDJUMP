import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ACTIVITY_LOG_PATH,
  ActivityLogger,
  mergeActivityLogs,
  type ActivityLogFile,
  type SyncCheckpoint,
} from '../server/activityLogger.ts';

const CHECKPOINT_PATH = resolve(process.cwd(), '.sync-checkpoint.json');
const ENV_PATH = resolve(process.cwd(), '.env');

function loadDotEnv(): void {
  if (!existsSync(ENV_PATH)) return;
  const raw = readFileSync(ENV_PATH, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function loadCheckpoint(): SyncCheckpoint {
  if (!existsSync(CHECKPOINT_PATH)) return {};
  try {
    return JSON.parse(readFileSync(CHECKPOINT_PATH, 'utf8')) as SyncCheckpoint;
  } catch {
    return {};
  }
}

function writeAtomic(filePath: string, data: unknown): void {
  const tmp = `${filePath}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  renameSync(tmp, filePath);
}

function applyRemoteSnapshot(remote: ActivityLogFile): { playersCount: number; roomsCount: number; runsCount: number } {
  // Ensure local log exists cleanly
  const localLogger = new ActivityLogger(ACTIVITY_LOG_PATH);
  const localSnapshot = localLogger.getSnapshot();
  const prevCheckpoint = loadCheckpoint();

  const { merged, checkpoint } = mergeActivityLogs(localSnapshot, remote, prevCheckpoint);
  writeAtomic(ACTIVITY_LOG_PATH, merged);
  writeAtomic(CHECKPOINT_PATH, checkpoint);

  return {
    playersCount: Object.keys(merged.players).length,
    roomsCount: merged.rooms.length,
    runsCount: merged.soloAndDailyRuns.length,
  };
}

function printSummary(remote: ActivityLogFile, totals: { playersCount: number; roomsCount: number; runsCount: number }): void {
  const remotePlayers = Object.values(remote.players).map((p) => `${p.playerName} (${p.totalTimeFormatted})`);
  const ts = new Date().toLocaleTimeString();
  console.log(
    `[${ts}] Synced player-activity-log.json | Totals -> Players: ${totals.playersCount}, Rooms: ${totals.roomsCount}, Runs: ${totals.runsCount}` +
      (remotePlayers.length ? ` | Live on Render: ${remotePlayers.join(', ')}` : ' | Waiting for Render activity...'),
  );
}

async function fetchSnapshotOnce(baseUrl: string, adminKey: string): Promise<void> {
  const res = await fetch(`${baseUrl}/api/admin/activity`, {
    headers: { 'x-admin-key': adminKey },
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`HTTP ${res.status}: ${txt}`);
  }
  const remote = (await res.json()) as ActivityLogFile;
  const totals = applyRemoteSnapshot(remote);
  printSummary(remote, totals);
}

async function streamLive(baseUrl: string, adminKey: string): Promise<void> {
  while (true) {
    try {
      console.log(`Connecting live to ${baseUrl}/api/admin/activity/stream ...`);
      const res = await fetch(`${baseUrl}/api/admin/activity/stream`, {
        headers: {
          'x-admin-key': adminKey,
          Accept: 'text/event-stream',
        },
      });
      if (!res.ok || !res.body) {
        const txt = await res.text();
        throw new Error(`HTTP ${res.status}: ${txt}`);
      }

      console.log('Connected! Live player & room records are streaming into player-activity-log.json.');
      const decoder = new TextDecoder();
      const reader = res.body.getReader();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const chunk = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');

          const dataLine = chunk
            .split(/\r?\n/)
            .find((line) => line.startsWith('data:'));
          if (dataLine) {
            const jsonText = dataLine.slice(5).trim();
            if (jsonText) {
              const remote = JSON.parse(jsonText) as ActivityLogFile;
              const totals = applyRemoteSnapshot(remote);
              printSummary(remote, totals);
            }
          }
        }
      }
      console.log('Stream closed by server (Render may be sleeping). Reconnecting in 4s...');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`Live sync error: ${msg}`);
      if (msg.includes('HTTP 401') || msg.includes('HTTP 403') || msg.includes('HTTP 503')) {
        console.error('Check that ADMIN_KEY in your local .env matches ADMIN_KEY in Render Environment Variables.');
      }
      console.log('Retrying in 5s...');
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}

async function main(): Promise<void> {
  loadDotEnv();
  const baseUrl = (process.env.RENDER_URL || 'https://voidjump.onrender.com').replace(/\/+$/, '');
  const adminKey = (process.env.ADMIN_KEY || '').trim();
  const once = process.argv.includes('--once');

  if (!adminKey) {
    console.error(
      'Missing ADMIN_KEY.\n' +
        '1. In Render Dashboard -> Environment, add ADMIN_KEY=<your-secret-password>.\n' +
        '2. In your local .env file (gitignored), add:\n' +
        `   RENDER_URL=${baseUrl}\n` +
        '   ADMIN_KEY=<your-secret-password>\n' +
        '3. Run: npm run sync:live',
    );
    process.exit(1);
  }

  if (once) {
    await fetchSnapshotOnce(baseUrl, adminKey);
  } else {
    await streamLive(baseUrl, adminKey);
  }
}

void main();
