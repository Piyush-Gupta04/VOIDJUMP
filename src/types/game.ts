export type RarityTier =
  | 'singularity'
  | 'pulsar'
  | 'nebula'
  | 'lunar'
  | 'orbit'
  | 'misfire';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'abyss';

export type PromptCategory =
  | 'General Knowledge'
  | 'Scary & Weird'
  | 'Deep Sea'
  | 'Animals'
  | 'Countries'
  | 'Food & Drink'
  | 'History'
  | 'Science'
  | 'Pop Culture'
  | 'Myth & Lore'
  | 'Tech & Gaming'
  | 'Cosmos';

export interface TieredAnswer {
  canonical: string;
  aliases?: string[];
  tier: Exclude<RarityTier, 'misfire'>;
  fact?: string;
}

export interface TriviaPrompt {
  id: string;
  category: PromptCategory;
  difficulty: DifficultyLevel;
  question: string;
  hint?: string;
  answers: TieredAnswer[];
}

export type GameMode = 'daily' | 'unlimited' | 'multiplayer';

export interface RoundResult {
  promptId: string;
  category: PromptCategory;
  question: string;
  userInput: string;
  matchedCanonical: string | null;
  tier: RarityTier;
  points: number;
  lightYears: number;
  timeUsedSeconds: number;
  timedOut: boolean;
  fuzzyMatched: boolean;
  fact?: string;
  showcaseAnswers: {
    tier: Exclude<RarityTier, 'misfire'>;
    canonical: string;
  }[];
}

export interface MissionRecord {
  dateKey: string;
  mode: GameMode;
  difficulty: DifficultyLevel;
  results: RoundResult[];
  totalPoints: number;
  totalLightYears: number;
  completedAt: string;
}

export interface PlayerStats {
  dailyPlayed: number;
  currentStreak: number;
  bestStreak: number;
  lastDailyDate: string | null;
  bestScore: number;
  totalLightYearsAllTime: number;
  singularityCount: number;
  unlimitedPlayed: number;
}

export interface TierMeta {
  tier: RarityTier;
  label: string;
  subtitle: string;
  points: number;
  lightYears: number;
  color: string;
  glow: string;
  badgeBg: string;
  emoji: string;
}

export interface DifficultyMeta {
  level: DifficultyLevel;
  label: string;
  tagline: string;
  description: string;
  color: string;
  badgeBg: string;
}

/* Multiplayer Room Types */
export type RoomVisibility = 'public' | 'private';

export type RoomPhase = 'waiting' | 'playing' | 'reveal' | 'finished';

export interface RoomPlayer {
  id: string;
  name: string;
  isHost: boolean;
  totalPoints: number;
  totalLightYears: number;
  hasSubmitted: boolean;
  connected: boolean;
}

export interface RoomPlayerRoundOutcome {
  playerId: string;
  playerName: string;
  userInput: string;
  matchedCanonical: string | null;
  tier: RarityTier;
  points: number;
  lightYears: number;
  timeUsedSeconds: number;
  timedOut: boolean;
  fuzzyMatched: boolean;
  fact?: string;
}

export interface RoomMatchRoundReport {
  roundNumber: number;
  promptId: string;
  category: PromptCategory;
  question: string;
  showcaseAnswers: {
    tier: Exclude<RarityTier, 'misfire'>;
    canonical: string;
  }[];
  outcomes: RoomPlayerRoundOutcome[];
}

export interface PublicRoomListing {
  code: string;
  name: string;
  hostName: string;
  difficulty: DifficultyLevel;
  playerCount: number;
  maxPlayers: number;
  phase: RoomPhase;
}

export interface RoomChatReplyRef {
  id: string;
  playerName: string;
  text: string;
}

export interface RoomChatReactionUser {
  playerId: string;
  playerName: string;
}

export interface RoomChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  isHost: boolean;
  text: string;
  timestamp: string;
  phase: 'waiting' | 'finished';
  replyTo?: RoomChatReplyRef | null;
  reactions?: Record<string, RoomChatReactionUser[]>;
}

export interface RoomSnapshot {
  code: string;
  name: string;
  visibility: RoomVisibility;
  difficulty: DifficultyLevel;
  maxPlayers: number;
  phase: RoomPhase;
  hostId: string;
  players: RoomPlayer[];
  roundIndex: number;
  totalRounds: number;
  roundEndsAt: number | null;
  currentPrompt: {
    id: string;
    category: PromptCategory;
    difficulty: DifficultyLevel;
    question: string;
    hint?: string;
  } | null;
  revealOutcomes: RoomPlayerRoundOutcome[];
  showcaseAnswers: {
    tier: Exclude<RarityTier, 'misfire'>;
    canonical: string;
  }[];
  matchReport: RoomMatchRoundReport[];
  rematchRequesters: string[];
  chatMessages: RoomChatMessage[];
}
