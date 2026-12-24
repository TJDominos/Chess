export type ChessColor = 'w' | 'b';
export type SidePreference = 'white' | 'black' | 'random';
export type RoomMode = 'pvp' | 'bot';
export type BotLevel =
  | 'lv0_spark'
  | 'lv1_sentinel'
  | 'lv2_valkyrie'
  | 'lv3_endgame'
  | 'lv4_obsidian'
  | 'novice'
  | 'club'
  | 'tactician'
  | (string & {});
export type OpponentMode = 'human';

export type TimeControlId =
  | '1+0'
  | '2+1'
  | '3+0'
  | '3+2'
  | '5+0'
  | '10+0'
  | '15+10'
  | 'unlimited';

export interface TimeControlSpec {
  id: TimeControlId;
  label: string;
  category: 'Bullet' | 'Blitz' | 'Rapid' | 'Casual';
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: Record<TimeControlId, TimeControlSpec> = {
  '1+0': { id: '1+0', label: '1+0', category: 'Bullet', initialMs: 60_000, incrementMs: 0 },
  '2+1': { id: '2+1', label: '2+1', category: 'Bullet', initialMs: 120_000, incrementMs: 1_000 },
  '3+0': { id: '3+0', label: '3+0', category: 'Blitz', initialMs: 180_000, incrementMs: 0 },
  '3+2': { id: '3+2', label: '3+2', category: 'Blitz', initialMs: 180_000, incrementMs: 2_000 },
  '5+0': { id: '5+0', label: '5+0', category: 'Blitz', initialMs: 300_000, incrementMs: 0 },
  '10+0': { id: '10+0', label: '10+0', category: 'Rapid', initialMs: 600_000, incrementMs: 0 },
  '15+10': { id: '15+10', label: '15+10', category: 'Rapid', initialMs: 900_000, incrementMs: 10_000 },
  unlimited: { id: 'unlimited', label: 'Casual', category: 'Casual', initialMs: 0, incrementMs: 0 },
};

export const TIME_CONTROL_LIST: TimeControlSpec[] = Object.values(TIME_CONTROLS);

export interface BotProfileSpec {
  level: BotLevel;
  id: string;
  name: string;
  elo: number;
  titleCode: string;
  tagline: string;
}

export const BOT_PROFILES: Record<string, BotProfileSpec> = {
  lv0_spark: {
    level: 'lv0_spark',
    id: 'bot-lv0-spark',
    name: 'Pawn Spark',
    elo: 800,
    titleCode: 'BEG',
    tagline: 'Heuristic Explorer · Lv.0',
  },
  lv1_sentinel: {
    level: 'lv1_sentinel',
    id: 'bot-lv1-sentinel',
    name: 'Amber Rook',
    elo: 1050,
    titleCode: 'NOV',
    tagline: 'Positional Alpha-Beta · Lv.1',
  },
  lv2_valkyrie: {
    level: 'lv2_valkyrie',
    id: 'bot-lv2-valkyrie',
    name: 'Crimson Knight',
    elo: 1250,
    titleCode: 'D',
    tagline: 'Quiescence Tactician · Lv.2',
  },
  lv3_endgame: {
    level: 'lv3_endgame',
    id: 'bot-lv3-endgame',
    name: 'Ivory Bishop',
    elo: 1450,
    titleCode: 'C',
    tagline: 'Endgame Mop-Up Engine · Lv.3',
  },
  lv4_obsidian: {
    level: 'lv4_obsidian',
    id: 'bot-lv4-obsidian',
    name: 'Obsidian Queen',
    elo: 1650,
    titleCode: 'B',
    tagline: 'Master TT + Killer · Lv.4',
  },
  novice: {
    level: 'lv0_spark',
    id: 'bot-lv0-spark',
    name: 'Pawn Spark',
    elo: 800,
    titleCode: 'BEG',
    tagline: 'Heuristic Explorer · Lv.0',
  },
  club: {
    level: 'lv2_valkyrie',
    id: 'bot-lv2-valkyrie',
    name: 'Crimson Knight',
    elo: 1250,
    titleCode: 'D',
    tagline: 'Quiescence Tactician · Lv.2',
  },
  tactician: {
    level: 'lv4_obsidian',
    id: 'bot-lv4-obsidian',
    name: 'Obsidian Queen',
    elo: 1650,
    titleCode: 'B',
    tagline: 'Master TT + Killer · Lv.4',
  },
};

export type GameStatus =
  | 'active'
  | 'checkmate'
  | 'stalemate'
  | 'draw_agreement'
  | 'draw_repetition'
  | 'draw_fifty_move'
  | 'draw_insufficient'
  | 'resigned'
  | 'timeout';

export interface PlayerProfile {
  playerId: string;
  displayName: string;
  avatarUrl?: string;
  elo: number;
  peakElo: number;
  level: number;
  title: string;
  titleCode: string;
  minLevelElo: number;
  nextLevelElo: number | null;
  progressPct: number;
  seasonScore: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  currentStreak: number;
  bestStreak: number;
  ratedGamesCount: number;
  updatedAt: number;
}

export interface TableSeat {
  playerId: string;
  displayName: string;
  avatarUrl?: string;
  kind: 'human' | 'bot';
  elo: number;
  level: number;
  titleCode: string;
  connected: boolean;
}

export interface MoveRecord {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  color: ChessColor;
  piece: string;
  captured?: string;
  promotion?: string;
  fenAfter: string;
  whiteClockMs: number;
  blackClockMs: number;
}

export interface RatingDeltaSummary {
  playerId: string;
  color: ChessColor;
  eloBefore: number;
  eloAfter: number;
  eloDelta: number;
  seasonPointsDelta: number;
  upsetBonus: number;
  streakBonus: number;
  levelBefore: number;
  levelAfter: number;
  promoted: boolean;
  titleAfter: string;
  winRateAfter: number;
}

export interface RoomTableSnapshot {
  tableId: string;
  roomDoId: string;
  mode: RoomMode;
  rated: boolean;
  botLevel: BotLevel | null;
  timeControl: TimeControlSpec;
  initialFen: string;
  fen: string;
  turn: ChessColor;
  status: GameStatus;
  winner: ChessColor | null;
  seats: {
    w: TableSeat;
    b: TableSeat;
  };
  clocks: {
    whiteMs: number;
    blackMs: number;
    lastTickAtMs: number;
  };
  countdownMs: number;
  history: MoveRecord[];
  drawOfferBy: ChessColor | null;
  rematchVotes: string[];
  rematchTableId: string | null;
  allowSpectators: boolean;
  spectatorCount: number;
  createdAt: number;
  updatedAt: number;
  ratingSettlement: RatingDeltaSummary[] | null;
}

export interface MatchHistoryRecord {
  tableId: string;
  roomDoId: string;
  mode: RoomMode;
  rated: boolean;
  timeControlId: TimeControlId;
  status: GameStatus;
  winner: ChessColor | null;
  white: TableSeat;
  black: TableSeat;
  plyCount: number;
  initialFen: string;
  finalFen: string;
  moves: MoveRecord[];
  settlement: RatingDeltaSummary[];
  playedAt: number;
}

export interface LobbyChallenge {
  challengeId: string;
  creatorId: string;
  creatorName: string;
  creatorElo: number;
  creatorLevel: number;
  creatorTitleCode: string;
  creatorWins: number;
  creatorDraws: number;
  creatorLosses: number;
  creatorWinRate: number;
  creatorOnline: boolean;
  timeControlId: TimeControlId;
  sidePreference: SidePreference;
  opponentMode: OpponentMode;
  rated: boolean;
  allowSpectators: boolean;
  targetPlayerId?: string;
  targetPlayerName?: string;
  createdAt: number;
}

export interface LiveTableSummary {
  tableId: string;
  roomDoId: string;
  mode: RoomMode;
  rated: boolean;
  allowSpectators: boolean;
  timeControlId: TimeControlId;
  white: TableSeat;
  black: TableSeat;
  plyCount: number;
  status: GameStatus;
  spectatorCount: number;
  fen: string;
  createdAt: number;
}

export interface OnlinePlayerSummary {
  playerId: string;
  displayName: string;
  avatarUrl?: string;
  elo: number;
  level: number;
  titleCode: string;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  seasonScore: number;
  connectedAt: number;
  inMatch: boolean;
}

export interface LobbySnapshot {
  challenges: LobbyChallenge[];
  liveTables: LiveTableSummary[];
  /** `null` when room roster is unavailable (disconnected/reconnecting); `0` only for a confirmed empty roster. */
  onlineCount: number | null;
  onlinePlayers: OnlinePlayerSummary[];
}

export interface ChessActionPayload {
  type:
    | 'move'
    | 'join_seat'
    | 'resign'
    | 'offer_draw'
    | 'accept_draw'
    | 'decline_draw'
    | 'rematch'
    | 'request_leaderboard';
  /** Guard v2 Play Worker matcher field mirroring `type` on guarded human actions. */
  action?: ChessActionPayload['type'];
  uci?: string;
  seat?: ChessColor;
  sortBy?: 'elo' | 'seasonScore';
  actionId?: string;
  /** 1-128 byte ASCII guard token matching /^[A-Za-z0-9._:-]{1,128}$/ for guardedHumanActions only. */
  actionGuard?: string;
}

export type ClientWsMessage =
  | {
      type: 'identify';
      playerId: string;
      displayName?: string;
    }
  | {
      type: 'update_name';
      displayName: string;
    }
  | {
      type: 'subscribe_lobby';
    }
  | {
      type: 'create_challenge';
      timeControlId: TimeControlId;
      sidePreference: SidePreference;
      opponentMode: OpponentMode;
      rated: boolean;
      allowSpectators?: boolean;
      targetPlayerId?: string;
    }
  | {
      type: 'cancel_challenge';
      challengeId: string;
    }
  | {
      type: 'decline_challenge';
      challengeId: string;
    }
  | {
      type: 'accept_challenge';
      challengeId: string;
    }
  | {
      type: 'open_bot_table';
      botLevel: BotLevel;
      timeControlId: TimeControlId;
      sidePreference: SidePreference;
      rated: boolean;
      allowSpectators?: boolean;
    }
  | {
      type: 'set_table_spectators';
      tableId: string;
      allowSpectators: boolean;
    }
  | {
      type: 'join_table';
      tableId: string;
    }
  | {
      type: 'leave_table';
      tableId: string;
    }
  | {
      type: 'table_action';
      tableId: string;
      action: ChessActionPayload;
    }
  | {
      type: 'request_leaderboard';
      sortBy?: 'elo' | 'seasonScore';
    }
  | {
      type: 'request_history';
      limit?: number;
    };

export type ServerWsMessage =
  | {
      type: 'welcome';
      profile: PlayerProfile;
      lobby: LobbySnapshot;
      leaderboard: PlayerProfile[];
      history: MatchHistoryRecord[];
    }
  | {
      type: 'profile_updated';
      profile: PlayerProfile;
    }
  | {
      type: 'lobby_update';
      lobby: LobbySnapshot;
    }
  | {
      type: 'table_opened';
      table: RoomTableSnapshot;
      role: 'player' | 'spectator';
    }
  | {
      type: 'table_snapshot';
      table: RoomTableSnapshot;
    }
  | {
      type: 'action_receipt';
      tableId: string;
      actionId?: string;
      accepted: boolean;
      reason?: string;
    }
  | {
      type: 'leaderboard_update';
      leaderboard: PlayerProfile[];
    }
  | {
      type: 'history_update';
      history: MatchHistoryRecord[];
    }
  | {
      type: 'spectator_removed';
      tableId: string;
      message: string;
    }
  | {
      type: 'notice';
      message: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    };
