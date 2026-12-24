import type { RoomConnectionStatus } from '@randseed/game-sdk';
import type { BackendMode } from '../../config/backendMode';
import type {
  BotLevel,
  ChessActionPayload,
  LobbySnapshot,
  MatchHistoryRecord,
  OpponentMode,
  PlayerProfile,
  RoomTableSnapshot,
  SidePreference,
  TimeControlId,
} from '../../shared/types';

export interface RandseedShellStatus {
  sdkVersion: '0.18.0';
  mode: BackendMode;
  embedded: boolean;
  runtimeConnected: boolean;
  gameId: string | null;
  hostOrigin: string | null;
  bridgeActive: boolean;
}

export interface AgentRecordingFrame {
  sequence: number;
  fenBefore: string;
  uci: string;
  recordedAt: number;
}

export interface CreateChallengeInput {
  timeControlId: TimeControlId;
  sidePreference: SidePreference;
  opponentMode: OpponentMode;
  rated: boolean;
  allowSpectators?: boolean;
  targetPlayerId?: string;
}

export interface OpenBotTableInput {
  botLevel: BotLevel;
  timeControlId: TimeControlId;
  sidePreference: SidePreference;
  rated: boolean;
  allowSpectators?: boolean;
}

export type ArchiveHistoryStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ChessBackendState {
  mode: BackendMode;
  playerId: string;
  connected: boolean;
  connectionError: string | null;
  profile: PlayerProfile | null;
  lobby: LobbySnapshot;
  leaderboard: PlayerProfile[];
  history: MatchHistoryRecord[];
  historyStatus: ArchiveHistoryStatus;
  historyError: string | null;
  activeTable: RoomTableSnapshot | null;
  activeRole: 'player' | 'spectator';
  actionPending: boolean;
  pendingActionId: string | null;
  roomTransitioning: boolean;
  shellStatus: RandseedShellStatus;
  roomSdkStatus: RoomConnectionStatus;
  recordedFrames: AgentRecordingFrame[];
}

export interface ChessBackendCallbacks {
  onStateChange: (state: ChessBackendState) => void;
  onTableOpened?: (role: 'player' | 'spectator') => void;
  onNotice?: (message: string) => void;
  onDrawDeclined?: (info: { tableId: string; declinedByName: string }) => void;
}

/**
 * Dependency-Inverted contract implemented independently by:
 * 1. `LiveChessBackendClient` (Online Real-Time Server + `@randseed/game-sdk@0.16.6`)
 * 2. `MockChessBackendClient` (Isolated Local Static UI Mock — `VITE_BACKEND_MODE=mock` only)
 */
export interface IChessBackendClient {
  getState(): ChessBackendState;
  start(): void;
  dispose(): void;
  updateDisplayName(displayName: string): void;
  createChallenge(opts: CreateChallengeInput): void;
  cancelChallenge(challengeId: string): void;
  declineChallenge(challengeId: string): void;
  acceptChallenge(challengeId: string): void;
  openBotTable(opts: OpenBotTableInput): void;
  setTableSpectators(tableId: string, allowSpectators: boolean): void;
  joinTable(tableId: string): void;
  leaveTable(tableId: string): void;
  sendTableAction(tableId: string, action: ChessActionPayload): boolean;
  requestLeaderboard(sortBy: 'elo' | 'seasonScore'): void;
  requestHistory(limit?: number, offset?: number): void;
  loadMatchReplay?(matchId: string): Promise<MatchHistoryRecord | null>;
}

export function createEmptyLobbySnapshot(): LobbySnapshot {
  return {
    challenges: [],
    liveTables: [],
    onlineCount: null,
    onlinePlayers: [],
  };
}
