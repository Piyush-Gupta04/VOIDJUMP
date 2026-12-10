import { useCallback, useEffect, useState } from 'react';
import { PROMPT_BANK } from './data/prompts';
import {
  appendRecentPromptHistory,
  getLocalDateKey,
  selectDailyPrompts,
  selectUnlimitedPrompts,
} from './engine/daily';
import { applyFontPreference } from './engine/fonts';
import { soundEngine } from './engine/sound';
import { useMultiplayerClient } from './engine/multiplayerClient';
import {
  loadDailyRecord,
  loadFontPreference,
  loadNickname,
  loadRecentPromptOrder,
  loadSoundEnabled,
  loadStats,
  recordCompletedMission,
  saveFontPreference,
  saveNickname,
  saveRecentPromptOrder,
  saveSoundEnabled,
} from './engine/storage';
import type {
  DifficultyLevel,
  GameMode,
  MissionRecord,
  PlayerStats,
  RoundResult,
  TriviaPrompt,
} from './types/game';
import { StarfieldCanvas } from './components/StarfieldCanvas';
import { MissionLobby } from './components/MissionLobby';
import { ActiveRound } from './components/ActiveRound';
import { MissionSummary } from './components/MissionSummary';
import { MultiplayerArena } from './components/MultiplayerArena';
import { HowToPlayModal, SettingsModal, StatsModal } from './components/Modals';

type ScreenView = 'lobby' | 'playing' | 'summary' | 'multiplayer';

function getRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const code = params.get('room');
  return code ? code.trim().toUpperCase() : null;
}

export function App() {
  const [dateKey] = useState(() => getLocalDateKey());
  const [inviteRoomCode, setInviteRoomCode] = useState<string | null>(() => getRoomCodeFromUrl());
  const [view, setView] = useState<ScreenView>(() => (getRoomCodeFromUrl() ? 'multiplayer' : 'lobby'));
  const [callsign, setCallsign] = useState<string>(() => {
    const saved = loadNickname().trim();
    return saved.toUpperCase() === 'NOVA-09' ? '' : saved;
  });
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyLevel>('medium');
  const [mode, setMode] = useState<GameMode>('daily');
  const [activeDifficulty, setActiveDifficulty] = useState<DifficultyLevel>('medium');
  const [activePrompts, setActivePrompts] = useState<TriviaPrompt[]>([]);
  const [activeRecord, setActiveRecord] = useState<MissionRecord | null>(null);
  const [dailyRecord, setDailyRecord] = useState<MissionRecord | null>(() =>
    loadDailyRecord(getLocalDateKey(), 'medium'),
  );
  const [stats, setStats] = useState<PlayerStats>(() => loadStats());
  const [soundOn, setSoundOn] = useState<boolean>(() => loadSoundEnabled());
  const [fontId, setFontId] = useState<string>(() => loadFontPreference());
  const [showHelp, setShowHelp] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [recentPromptOrder, setRecentPromptOrder] = useState<string[]>(() => loadRecentPromptOrder());
  const [missionInstanceKey, setMissionInstanceKey] = useState(0);

  const mpClient = useMultiplayerClient();

  useEffect(() => {
    soundEngine.setEnabled(soundOn);
  }, [soundOn]);

  useEffect(() => {
    applyFontPreference(fontId);
    saveFontPreference(fontId);
  }, [fontId]);

  // Sync player name across multiple open browser tabs automatically
  useEffect(() => {
    const syncFromBrowser = () => {
      const stored = loadNickname().trim();
      const cleaned = stored.toUpperCase() === 'NOVA-09' ? '' : stored;
      if (cleaned) {
        setCallsign((prev) => (prev.trim() === cleaned ? prev : cleaned));
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'parsec.nickname.v1') {
        syncFromBrowser();
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', syncFromBrowser);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', syncFromBrowser);
    };
  }, []);

  useEffect(() => {
    saveNickname(callsign);
  }, [callsign]);

  useEffect(() => {
    setDailyRecord(loadDailyRecord(dateKey, selectedDifficulty));
  }, [dateKey, selectedDifficulty]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    saveSoundEnabled(next);
  };

  const launchDaily = (difficulty: DifficultyLevel) => {
    const trimmedName = callsign.trim();
    if (!trimmedName) return;
    setSelectedDifficulty(difficulty);
    const existing = loadDailyRecord(dateKey, difficulty);
    if (existing) {
      setDailyRecord(existing);
      setActiveRecord(existing);
      setView('summary');
      return;
    }

    const prompts = selectDailyPrompts(PROMPT_BANK, dateKey, difficulty);
    soundEngine.playLaunch();
    setMode('daily');
    setActiveDifficulty(difficulty);
    setActivePrompts(prompts);
    setMissionInstanceKey((k) => k + 1);
    setView('playing');
  };

  const recordPromptIds = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setRecentPromptOrder((prev) => {
      const updated = appendRecentPromptHistory(prev, ids);
      saveRecentPromptOrder(updated);
      return updated;
    });
  }, []);

  const launchUnlimited = (difficulty: DifficultyLevel) => {
    const trimmedName = callsign.trim();
    if (!trimmedName) return;
    setSelectedDifficulty(difficulty);
    const prompts = selectUnlimitedPrompts(PROMPT_BANK, difficulty, recentPromptOrder);
    // For Endless Solo only prompts[0] starts immediately; remaining prompts are picked one-by-one as you advance
    recordPromptIds([prompts[0].id]);

    soundEngine.playLaunch();
    setMode('unlimited');
    setActiveDifficulty(difficulty);
    setActivePrompts(prompts);
    setMissionInstanceKey((k) => k + 1);
    setView('playing');
  };

  const handleMissionComplete = (results: RoundResult[]) => {
    const totalPoints = results.reduce((sum, r) => sum + r.points, 0);
    const totalLightYears = results.reduce((sum, r) => sum + r.lightYears, 0);
    const record: MissionRecord = {
      dateKey,
      mode,
      difficulty: activeDifficulty,
      results,
      totalPoints,
      totalLightYears,
      completedAt: new Date().toISOString(),
    };

    const nextStats = recordCompletedMission(record);
    setStats(nextStats);
    if (mode === 'daily') {
      setDailyRecord(record);
    }
    setActiveRecord(record);
    setView('summary');
  };

  const handleViewDailySummary = () => {
    if (!dailyRecord) return;
    setActiveRecord(dailyRecord);
    setView('summary');
  };

  const clearInviteRoom = () => {
    setInviteRoomCode(null);
    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const handleBrandClick = () => {
    if (mpClient.room) {
      mpClient.leaveRoom();
    }
    clearInviteRoom();
    setView('lobby');
  };

  const isFullHudPlaying =
    (view === 'playing' && activePrompts.length > 0) ||
    (view === 'multiplayer' &&
      mpClient.room !== null &&
      (mpClient.room.phase === 'playing' || mpClient.room.phase === 'reveal'));

  return (
    <div className="app-shell">
      <img
        src="/space-backdrop.jpg"
        alt="Deep space pixel starfield"
        className="backdrop-img"
      />
      <div className="backdrop-scrim" aria-hidden="true" />
      <StarfieldCanvas warpFactor={isFullHudPlaying ? 2.1 : 1} />

      {view === 'playing' && activePrompts.length > 0 ? (
        <ActiveRound
          key={missionInstanceKey}
          mode={mode}
          difficulty={activeDifficulty}
          callsign={callsign}
          prompts={activePrompts}
          recentPromptOrder={recentPromptOrder}
          onPromptAsked={(promptId) => recordPromptIds([promptId])}
          soundOn={soundOn}
          isExternalPause={showHelp || showStats || showSettings}
          onToggleSound={toggleSound}
          onOpenMenu={handleBrandClick}
          onOpenDiscoveryLog={() => setShowStats(true)}
          onOpenSettings={() => setShowSettings(true)}
          onRelaunch={() => launchUnlimited(activeDifficulty)}
          onComplete={handleMissionComplete}
        />
      ) : isFullHudPlaying && view === 'multiplayer' ? (
        <MultiplayerArena
          client={mpClient}
          initialRoomCode={inviteRoomCode}
          onClearInviteCode={clearInviteRoom}
          callsign={callsign}
          onChangeCallsign={setCallsign}
          defaultDifficulty={selectedDifficulty}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onOpenDiscoveryLog={() => setShowStats(true)}
          onOpenSettings={() => setShowSettings(true)}
          onExitToLobby={handleBrandClick}
        />
      ) : (
        <div className="app-container">
          {!isFullHudPlaying && (
            <header className="vj-header">
              <div className="vj-brand-group">
                <button
                  type="button"
                  className="vj-brand-btn"
                  onClick={handleBrandClick}
                  aria-label="Return to VOIDJUMP.IO Launch Deck"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 26, color: 'var(--primary)' }} aria-hidden="true">
                    rocket_launch
                  </span>
                  <span className="vj-brand-title">VOIDJUMP.IO</span>
                </button>

                <span className="vj-status-badge" role="status">
                  <span
                    className="vj-status-dot"
                    style={{ background: mpClient.connected ? 'var(--success)' : 'var(--secondary)' }}
                  />
                  <span className="tabular-nums">
                    {mpClient.connected
                      ? `${mpClient.publicRooms.length} PUBLIC ROOMS`
                      : 'OFFLINE READY'}
                  </span>
                </span>
              </div>

              <nav className="vj-nav" aria-label="Main navigation">
                <button
                  type="button"
                  className={`vj-nav-btn ${view === 'lobby' ? 'active' : ''}`}
                  onClick={handleBrandClick}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">play_arrow</span>
                  <span>LAUNCH DECK</span>
                </button>
                <button
                  type="button"
                  className={`vj-nav-btn ${view === 'multiplayer' ? 'active' : ''}`}
                  onClick={() => setView('multiplayer')}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">groups</span>
                  <span>ROOMS</span>
                </button>
                <button
                  type="button"
                  className="vj-nav-btn"
                  onClick={() => setShowStats(true)}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }} aria-hidden="true">menu_book</span>
                  <span>DISCOVERY LOG ({stats.singularityCount})</span>
                </button>
                <button
                  type="button"
                  className="vj-icon-btn"
                  onClick={toggleSound}
                  aria-label={soundOn ? 'Mute sound effects' : 'Enable sound effects'}
                  title={soundOn ? 'Sound On' : 'Sound Off'}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                    {soundOn ? 'volume_up' : 'volume_off'}
                  </span>
                </button>
                <button
                  type="button"
                  className="vj-icon-btn"
                  onClick={() => setShowSettings(true)}
                  aria-label="Settings and Fonts"
                  title="Settings & Fonts"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">settings</span>
                </button>
                <button
                  type="button"
                  className="vj-icon-btn"
                  onClick={() => setShowHelp(true)}
                  aria-label="Flight Manual"
                  title="Flight Manual"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">help</span>
                </button>
              </nav>
            </header>
          )}

          {view === 'lobby' && (
            <MissionLobby
              dateKey={dateKey}
              callsign={callsign}
              onChangeCallsign={setCallsign}
              selectedDifficulty={selectedDifficulty}
              onChangeDifficulty={setSelectedDifficulty}
              dailyRecord={dailyRecord}
              stats={stats}
              publicRoomCount={mpClient.publicRooms.length}
              onStartDaily={() => launchDaily(selectedDifficulty)}
              onViewDailySummary={handleViewDailySummary}
              onStartUnlimited={() => launchUnlimited(selectedDifficulty)}
              onOpenMultiplayer={() => setView('multiplayer')}
            />
          )}

          {view === 'summary' && activeRecord && (
            <MissionSummary
              record={activeRecord}
              onPlayUnlimited={() => launchUnlimited(activeRecord.difficulty)}
              onBackToLobby={handleBrandClick}
            />
          )}

          {view === 'multiplayer' && (
            <MultiplayerArena
              client={mpClient}
              initialRoomCode={inviteRoomCode}
              onClearInviteCode={clearInviteRoom}
              callsign={callsign}
              onChangeCallsign={setCallsign}
              defaultDifficulty={selectedDifficulty}
              soundOn={soundOn}
              onToggleSound={toggleSound}
              onOpenDiscoveryLog={() => setShowStats(true)}
              onExitToLobby={handleBrandClick}
            />
          )}

          {!isFullHudPlaying && (
            <footer className="vj-footer">
              <span className="font-label">VOIDJUMP.IO • SEASON 04 • {PROMPT_BANK.length} PROMPTS LOADED</span>
              <span className="font-label">ORBIT +100 LY → SINGULARITY +1,000 LY</span>
            </footer>
          )}
        </div>
      )}

      {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}
      {showStats && <StatsModal stats={stats} onClose={() => setShowStats(false)} />}
      {showSettings && (
        <SettingsModal
          selectedFontId={fontId}
          onSelectFont={setFontId}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

export default App;
