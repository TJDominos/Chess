import { isMockBackendMode } from '../config/backendMode';
import {
  TIME_CONTROLS,
  type ChessActionPayload,
  type LobbyChallenge,
  type MatchHistoryRecord,
  type RoomTableSnapshot,
} from '../shared/types';
import { hydratePlayerProfile } from '../shared/league';
import type {
  ChessBackendCallbacks,
  ChessBackendState,
  CreateChallengeInput,
  IChessBackendClient,
  OpenBotTableInput,
} from '../services/contracts/chessBackendContract';
import { soundEngine } from '../services/sound';
import {
  buildMockChallenges,
  buildMockInitialProfile,
  buildMockLeaderboard,
  buildMockLiveTables,
  buildMockOnlinePlayers,
} from './mockSeedData';
import { MockTableSimulator } from './mockTableSimulator';

const MOCK_PLAYER_ID_KEY = 'chess_pro_mock_player_id_v1';
const MOCK_PLAYER_NAME_KEY = 'chess_pro_mock_player_name_v1';
const MOCK_HISTORY_KEY = 'chess_pro_mock_history_v1';

function getOrCreateMockPlayerId(): string {
  try {
    const existing = localStorage.getItem(MOCK_PLAYER_ID_KEY);
    if (existing && existing.startsWith('mock_')) return existing;
    const generated = `mock_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(MOCK_PLAYER_ID_KEY, generated);
    return generated;
  } catch {
    return `mock_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadMockHistory(): MatchHistoryRecord[] {
  try {
    const raw = localStorage.getItem(MOCK_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MatchHistoryRecord[]) : [];
  } catch {
    return [];
  }
}

function saveMockHistory(records: MatchHistoryRecord[]): void {
  try {
    localStorage.setItem(MOCK_HISTORY_KEY, JSON.stringify(records.slice(0, 40)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Strictly Isolated Mock Backend (`VITE_BACKEND_MODE=mock` ONLY).
 *
 * Uses `chess_pro_mock_*` storage keys and never opens WebSockets, never calls `/api/*`,
 * and throws immediately if accidentally constructed in `live` mode.
 */
export class MockChessBackendClient implements IChessBackendClient {
  private callbacks: ChessBackendCallbacks;
  private state: ChessBackendState;
  private simulator: MockTableSimulator | null = null;

  constructor(callbacks: ChessBackendCallbacks) {
    if (!isMockBackendMode()) {
      throw new Error('MockChessBackendClient is strictly forbidden in live backend mode.');
    }
    this.callbacks = callbacks;
    const playerId = getOrCreateMockPlayerId();
    const savedName = (() => {
      try {
        return localStorage.getItem(MOCK_PLAYER_NAME_KEY) ?? undefined;
      } catch {
        return undefined;
      }
    })();

    const profile = buildMockInitialProfile(playerId, savedName);
    const onlinePlayers = buildMockOnlinePlayers(profile);
    const challenges = buildMockChallenges();
    const liveTables = buildMockLiveTables();

    this.state = {
      mode: 'mock',
      playerId,
      connected: true,
      connectionError: null,
      profile,
      lobby: {
        challenges,
        liveTables,
        onlineCount: onlinePlayers.length,
        onlinePlayers,
      },
      leaderboard: buildMockLeaderboard(profile),
      history: loadMockHistory(),
      historyStatus: 'ready',
      historyError: null,
      activeTable: null,
      activeRole: 'player',
      actionPending: false,
      pendingActionId: null,
      roomTransitioning: false,
      shellStatus: {
        sdkVersion: '0.18.0',
        mode: 'mock',
        embedded: false,
        runtimeConnected: false,
        gameId: null,
        hostOrigin: null,
        bridgeActive: false,
      },
      roomSdkStatus: 'idle',
      recordedFrames: [],
    };
  }

  getState(): ChessBackendState {
    return this.state;
  }

  start(): void {
    this.callbacks.onStateChange(this.state);
  }

  dispose(): void {
    this.simulator?.dispose();
    this.simulator = null;
  }

  updateDisplayName(displayName: string): void {
    const trimmed = displayName.trim().slice(0, 24);
    if (!trimmed || !this.state.profile) return;
    try {
      localStorage.setItem(MOCK_PLAYER_NAME_KEY, trimmed);
    } catch {
      // ignore
    }
    const nextProfile = hydratePlayerProfile({
      ...this.state.profile,
      displayName: trimmed,
      updatedAt: Date.now(),
    });
    this.patchState({
      profile: nextProfile,
      leaderboard: buildMockLeaderboard(nextProfile),
      lobby: {
        ...this.state.lobby,
        onlinePlayers: buildMockOnlinePlayers(nextProfile),
      },
    });
  }

  createChallenge(opts: CreateChallengeInput): void {
    if (!this.state.profile) return;
    const p = this.state.profile;
    const created: LobbyChallenge = {
      challengeId: `mock-chal-${Date.now().toString(36)}`,
      creatorId: p.playerId,
      creatorName: p.displayName,
      creatorElo: p.elo,
      creatorLevel: p.level,
      creatorTitleCode: p.titleCode,
      creatorWins: p.wins,
      creatorDraws: p.draws,
      creatorLosses: p.losses,
      creatorWinRate: p.winRate,
      creatorOnline: true,
      targetPlayerId: opts.targetPlayerId,
      timeControlId: opts.timeControlId,
      sidePreference: opts.sidePreference,
      opponentMode: opts.opponentMode,
      rated: opts.rated,
      allowSpectators: opts.allowSpectators !== false,
      createdAt: Date.now(),
    };
    this.patchState({
      lobby: {
        ...this.state.lobby,
        challenges: [created, ...this.state.lobby.challenges],
      },
    });
    this.callbacks.onNotice?.('[Mock] Challenge added to local static lobby.');
  }

  cancelChallenge(challengeId: string): void {
    this.patchState({
      lobby: {
        ...this.state.lobby,
        challenges: this.state.lobby.challenges.filter((c) => c.challengeId !== challengeId),
      },
    });
  }

  declineChallenge(challengeId: string): void {
    this.cancelChallenge(challengeId);
  }

  acceptChallenge(challengeId: string): void {
    const found = this.state.lobby.challenges.find((c) => c.challengeId === challengeId);
    this.cancelChallenge(challengeId);
    this.openBotTable({
      botLevel: 'club',
      timeControlId: found?.timeControlId ?? '5+0',
      sidePreference: 'random',
      rated: found?.rated ?? true,
      allowSpectators: found?.allowSpectators ?? true,
    });
  }

  openBotTable(opts: OpenBotTableInput): void {
    if (!this.state.profile) return;
    this.simulator?.dispose();
    this.simulator = new MockTableSimulator({
      profile: this.state.profile,
      getProfile: () => this.state.profile!,
      botLevel: opts.botLevel,
      timeControlId: opts.timeControlId,
      sidePreference: opts.sidePreference,
      rated: opts.rated,
      allowSpectators: opts.allowSpectators !== false,
      callbacks: {
        onSnapshot: (next) => this.handleSimSnapshot(next),
        onSettled: (nextProfile, record) => {
          const nextHistory = [record, ...this.state.history].slice(0, 40);
          saveMockHistory(nextHistory);
          this.patchState({
            profile: nextProfile,
            history: nextHistory,
            leaderboard: buildMockLeaderboard(nextProfile),
          });
        },
        onNotice: (msg) => this.callbacks.onNotice?.(msg),
        onDrawDeclined: (info) => this.callbacks.onDrawDeclined?.(info),
      },
    });

    this.patchState({
      activeTable: this.simulator.getSnapshot(),
      activeRole: 'player',
    });
    this.callbacks.onTableOpened?.('player');
  }

  setTableSpectators(_tableId: string, allowSpectators: boolean): void {
    this.simulator?.setAllowSpectators(allowSpectators);
  }

  joinTable(tableId: string): void {
    const found = this.state.lobby.liveTables.find((t) => t.tableId === tableId);
    if (!found) return;
    const spectated: RoomTableSnapshot = {
      tableId: found.tableId,
      roomDoId: found.roomDoId,
      mode: found.mode,
      rated: found.rated,
      botLevel: null,
      timeControl: TIME_CONTROLS[found.timeControlId],
      initialFen: found.fen,
      fen: found.fen,
      turn: 'w',
      status: 'active',
      winner: null,
      seats: { w: found.white, b: found.black },
      clocks: { whiteMs: 165_000, blackMs: 172_000, lastTickAtMs: Date.now() },
      countdownMs: 0,
      history: [],
      drawOfferBy: null,
      rematchVotes: [],
      rematchTableId: null,
      allowSpectators: true,
      spectatorCount: found.spectatorCount + 1,
      createdAt: found.createdAt,
      updatedAt: Date.now(),
      ratingSettlement: null,
    };
    this.patchState({ activeTable: spectated, activeRole: 'spectator' });
    this.callbacks.onTableOpened?.('spectator');
  }

  leaveTable(tableId: string): void {
    if (this.state.activeTable?.tableId === tableId) {
      this.simulator?.dispose();
      this.simulator = null;
      this.patchState({ activeTable: null });
    }
  }

  sendTableAction(tableId: string, action: ChessActionPayload): boolean {
    const current = this.state.activeTable;
    if (!current || current.tableId !== tableId) return false;

    if (action.type === 'rematch' && current.status !== 'active') {
      const humanWasWhite = current.seats.w.kind === 'human';
      this.openBotTable({
        botLevel: current.botLevel ?? 'club',
        timeControlId: current.timeControl.id,
        sidePreference: humanWasWhite ? 'black' : 'white',
        rated: current.rated,
        allowSpectators: current.allowSpectators,
      });
      return true;
    }

    if (!this.simulator) return false;
    return this.simulator.applyAction(this.state.playerId, action);
  }

  requestLeaderboard(sortBy: 'elo' | 'seasonScore'): void {
    if (!this.state.profile) return;
    const list = buildMockLeaderboard(this.state.profile).sort((a, b) =>
      sortBy === 'seasonScore' ? b.seasonScore - a.seasonScore : b.elo - a.elo
    );
    this.patchState({ leaderboard: list });
  }

  requestHistory(_limit = 40, _offset = 0): void {
    this.patchState({ history: loadMockHistory(), historyStatus: 'ready', historyError: null });
  }

  private handleSimSnapshot(next: RoomTableSnapshot): void {
    const prev = this.state.activeTable;
    if (prev && prev.tableId === next.tableId && next.history.length > prev.history.length) {
      const last = next.history[next.history.length - 1];
      if (next.status !== 'active') soundEngine.playGameOver();
      else if (last.san.includes('+') || last.san.includes('#')) soundEngine.playCheck();
      else if (last.captured) soundEngine.playCapture();
      else soundEngine.playMove();
    }
    this.patchState({ activeTable: next });
  }

  private patchState(partial: Partial<ChessBackendState>): void {
    this.state = { ...this.state, ...partial };
    this.callbacks.onStateChange(this.state);
  }
}
