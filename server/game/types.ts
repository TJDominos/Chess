import type {
  GameActionResult,
  GameManifest,
  GameResult,
  GameResultEvent,
  MatchConfig,
  MatchOptions,
  TickContext,
  TickInput,
} from '@randseed/server-sdk';
import type {
  BotLevel,
  ChessActionPayload,
  ChessColor,
  GameStatus,
  MoveRecord,
  RoomMode,
  SidePreference,
  TableSeat,
  TimeControlId,
} from '../../src/shared/types.ts';
import type { PersistenceOutcome } from './chessDataStore.ts';

/**
 * Chess Pro match options extending `@randseed/server-sdk` `MatchOptions`
 * (`randomSeed` 64-char hex ChaCha20 root seed or legacy `seed`).
 */
export interface ChessMatchOptions extends MatchOptions {
  mode?: RoomMode;
  timeControlId?: TimeControlId;
  botLevel?: BotLevel;
  sidePreference?: SidePreference;
  rated?: boolean;
  skipCountdown?: boolean;
  seatProfiles?: Record<string, { displayName: string; elo: number }>;
}

export interface RandseedMatchConfig extends Omit<MatchConfig, 'gameId' | 'matchSeq' | 'options'> {
  gameId?: string;
  matchSeq?: number;
  options?: ChessMatchOptions;
}

export type RandseedTickInput = TickInput<ChessActionPayload>;

export interface RandseedTickContext extends TickContext<ChessActionPayload> {
  /** When true, RoomManager runs bot moves asynchronously so the event loop never stalls. */
  skipInlineBotMove?: boolean;
}

export type RandseedGameManifest = GameManifest & {
  guardedHumanActions?: string[];
};
export type RandseedActionResult = GameActionResult;
export type RandseedResultUnit = GameResultEvent;
export type RandseedGameResult = GameResult;

export interface AuthoritativeChessState {
  version: number;
  matchId: string;
  mode: RoomMode;
  rated: boolean;
  botLevel: BotLevel | null;
  timeControlId: TimeControlId;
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
    lastElapsedSeconds: number;
  };
  history: MoveRecord[];
  drawOfferBy: ChessColor | null;
  rematchVotes: string[];
  rngSeed: number;
  processedActionIds: string[];
  countdownRemainingSec: number;
  botThinkRemainingSec: number;
  resultEmitted: boolean;
  persistence: PersistenceOutcome;
}
