import { Chess } from 'chess.js';
import {
  chooseBotMoveUciAsync,
  evaluateBotDrawDecision,
  evaluateGameStatus,
  INITIAL_FEN,
  moveToUci,
  parseUci,
} from '../shared/chessEngine';
import { resolveBotProfile } from '../shared/bots/botRegistry';
import { calculatePlayerSettlement } from '../shared/league';
import {
  TIME_CONTROLS,
  type BotLevel,
  type ChessActionPayload,
  type ChessColor,
  type MatchHistoryRecord,
  type PlayerProfile,
  type RoomTableSnapshot,
  type SidePreference,
  type TableSeat,
  type TimeControlId,
} from '../shared/types';

export interface MockTableCallbacks {
  onSnapshot: (table: RoomTableSnapshot) => void;
  onSettled: (nextProfile: PlayerProfile, record: MatchHistoryRecord) => void;
  onNotice?: (message: string) => void;
  onDrawDeclined?: (info: { tableId: string; declinedByName: string }) => void;
}

/**
 * Local client-side chess table simulator used ONLY by `MockChessBackendClient`
 * when `VITE_BACKEND_MODE=mock` is explicitly enabled for Static UI previewing.
 */
export class MockTableSimulator {
  private table: RoomTableSnapshot;
  private getProfile: () => PlayerProfile;
  private callbacks: MockTableCallbacks;
  private clockInterval: number | null = null;
  private botTimer: number | null = null;
  private settled = false;

  constructor(params: {
    profile: PlayerProfile;
    getProfile: () => PlayerProfile;
    botLevel: BotLevel;
    timeControlId: TimeControlId;
    sidePreference: SidePreference;
    rated: boolean;
    allowSpectators: boolean;
    callbacks: MockTableCallbacks;
  }) {
    this.getProfile = params.getProfile;
    this.callbacks = params.callbacks;

    const tc = TIME_CONTROLS[params.timeControlId];
    const botSpec = resolveBotProfile(params.botLevel);
    const humanSeat: TableSeat = {
      playerId: params.profile.playerId,
      displayName: params.profile.displayName,
      kind: 'human',
      elo: params.profile.elo,
      level: params.profile.level,
      titleCode: params.profile.titleCode,
      connected: true,
    };
    const botSeat: TableSeat = {
      playerId: `mock-bot-${botSpec.id}`,
      displayName: botSpec.displayName,
      kind: 'bot',
      elo: botSpec.elo,
      level: botSpec.level,
      titleCode: botSpec.titleCode,
      connected: true,
    };

    const humanWhite =
      params.sidePreference === 'white'
        ? true
        : params.sidePreference === 'black'
          ? false
          : Math.random() < 0.5;

    const idSuffix = Math.random().toString(36).slice(2, 8);
    const now = Date.now();
    this.table = {
      tableId: `mock-tbl-${idSuffix}`,
      roomDoId: `mock-room-${idSuffix}`,
      mode: 'bot',
      rated: params.rated,
      botLevel: params.botLevel,
      timeControl: tc,
      initialFen: INITIAL_FEN,
      fen: INITIAL_FEN,
      turn: 'w',
      status: 'active',
      winner: null,
      seats: humanWhite ? { w: humanSeat, b: botSeat } : { w: botSeat, b: humanSeat },
      clocks: {
        whiteMs: tc.initialMs,
        blackMs: tc.initialMs,
        lastTickAtMs: now,
      },
      countdownMs: 0,
      history: [],
      drawOfferBy: null,
      rematchVotes: [],
      rematchTableId: null,
      allowSpectators: params.allowSpectators,
      spectatorCount: 0,
      createdAt: now,
      updatedAt: now,
      ratingSettlement: null,
    };

    this.startLoop();
    this.maybeScheduleBotMove();
  }

  getSnapshot(): RoomTableSnapshot {
    return this.table;
  }

  setAllowSpectators(allowSpectators: boolean): void {
    this.table = { ...this.table, allowSpectators, updatedAt: Date.now() };
    this.callbacks.onSnapshot(this.table);
  }

  applyAction(playerId: string, action: ChessActionPayload): boolean {
    const color: ChessColor | null =
      this.table.seats.w.playerId === playerId
        ? 'w'
        : this.table.seats.b.playerId === playerId
          ? 'b'
          : null;
    if (!color) return false;

    if (action.type === 'resign' && this.table.status === 'active') {
      this.finishGame('resigned', color === 'w' ? 'b' : 'w');
      return true;
    }

    if (action.type === 'offer_draw' && this.table.status === 'active') {
      const oppColor: ChessColor = color === 'w' ? 'b' : 'w';
      const drawDecision = evaluateBotDrawDecision({
        fen: this.table.fen,
        botLevel: this.table.botLevel,
        botColor: oppColor,
        plyCount: this.table.history.length,
      });
      if (drawDecision.accept) {
        this.finishGame('draw_agreement', null);
        return true;
      }
      const oppSeat = color === 'w' ? this.table.seats.b : this.table.seats.w;
      this.callbacks.onDrawDeclined?.({
        tableId: this.table.tableId,
        declinedByName: oppSeat.displayName,
      });
      return false;
    }

    if (action.type === 'move' && this.table.status === 'active') {
      if (this.table.turn !== color || !action.uci) return false;
      return this.commitMove(color, action.uci);
    }

    return false;
  }

  dispose(): void {
    if (this.clockInterval !== null) {
      window.clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
  }

  private commitMove(color: ChessColor, uci: string): boolean {
    const parsed = parseUci(uci);
    if (!parsed) return false;
    const chess = new Chess(this.table.fen);
    try {
      const move = chess.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion ?? 'q',
      });
      if (!move) return false;

      const now = Date.now();
      const elapsed = Math.max(0, now - this.table.clocks.lastTickAtMs);
      let whiteMs = this.table.clocks.whiteMs;
      let blackMs = this.table.clocks.blackMs;
      if (this.table.timeControl.initialMs > 0) {
        if (color === 'w') {
          whiteMs = Math.max(0, whiteMs - elapsed) + this.table.timeControl.incrementMs;
        } else {
          blackMs = Math.max(0, blackMs - elapsed) + this.table.timeControl.incrementMs;
        }
      }

      const nextFen = chess.fen();
      const evalRes = evaluateGameStatus(chess);
      const nextHistory = [
        ...this.table.history,
        {
          ply: this.table.history.length + 1,
          san: move.san,
          uci: moveToUci(move),
          from: move.from,
          to: move.to,
          color,
          piece: move.piece,
          captured: move.captured,
          promotion: move.promotion,
          fenAfter: nextFen,
          whiteClockMs: whiteMs,
          blackClockMs: blackMs,
        },
      ];

      this.table = {
        ...this.table,
        fen: nextFen,
        turn: chess.turn() as ChessColor,
        status: evalRes.status,
        winner: evalRes.winner,
        clocks: { whiteMs, blackMs, lastTickAtMs: now },
        history: nextHistory,
        updatedAt: now,
      };

      if (evalRes.status !== 'active') {
        this.settleIfNeeded();
      } else {
        this.maybeScheduleBotMove();
      }

      this.callbacks.onSnapshot(this.table);
      return true;
    } catch {
      return false;
    }
  }

  private maybeScheduleBotMove(): void {
    if (this.table.status !== 'active') return;
    const activeSeat = this.table.seats[this.table.turn];
    if (activeSeat.kind !== 'bot') return;
    const fenSnapshot = this.table.fen;
    const turnSnapshot = this.table.turn;
    const botLevel = this.table.botLevel ?? 'club';

    this.botTimer = window.setTimeout(() => {
      void chooseBotMoveUciAsync(fenSnapshot, botLevel).then((uci) => {
        if (!uci || this.table.status !== 'active' || this.table.fen !== fenSnapshot) return;
        this.commitMove(turnSnapshot, uci);
      });
    }, 220);
  }

  private startLoop(): void {
    if (this.table.timeControl.initialMs <= 0) return;
    this.clockInterval = window.setInterval(() => {
      if (this.table.status !== 'active') return;
      const now = Date.now();
      const elapsed = Math.max(0, now - this.table.clocks.lastTickAtMs);
      const whiteMs =
        this.table.turn === 'w' ? Math.max(0, this.table.clocks.whiteMs - elapsed) : this.table.clocks.whiteMs;
      const blackMs =
        this.table.turn === 'b' ? Math.max(0, this.table.clocks.blackMs - elapsed) : this.table.clocks.blackMs;
      this.table = {
        ...this.table,
        clocks: { whiteMs, blackMs, lastTickAtMs: now },
        updatedAt: now,
      };
      if (whiteMs === 0) this.finishGame('timeout', 'b');
      else if (blackMs === 0) this.finishGame('timeout', 'w');
      else this.callbacks.onSnapshot(this.table);
    }, 1000);
  }

  private finishGame(status: RoomTableSnapshot['status'], winner: ChessColor | null): void {
    this.table = { ...this.table, status, winner, updatedAt: Date.now() };
    this.settleIfNeeded();
    this.callbacks.onSnapshot(this.table);
  }

  private settleIfNeeded(): void {
    if (this.settled || this.table.status === 'active') return;
    this.settled = true;
    this.dispose();

    const currentProfile = this.getProfile();
    const humanColor: ChessColor = this.table.seats.w.kind === 'human' ? 'w' : 'b';
    const oppSeat = humanColor === 'w' ? this.table.seats.b : this.table.seats.w;
    const score: 1 | 0.5 | 0 =
      this.table.winner === null ? 0.5 : this.table.winner === humanColor ? 1 : 0;

    const { nextProfile, summary } = calculatePlayerSettlement({
      profile: currentProfile,
      color: humanColor,
      opponentElo: oppSeat.elo,
      score,
      isBotOpponent: true,
      rated: this.table.rated,
    });

    this.table = { ...this.table, ratingSettlement: [summary] };
    this.callbacks.onSettled(nextProfile, {
      tableId: this.table.tableId,
      roomDoId: this.table.roomDoId,
      mode: this.table.mode,
      rated: this.table.rated,
      timeControlId: this.table.timeControl.id,
      status: this.table.status,
      winner: this.table.winner,
      white: this.table.seats.w,
      black: this.table.seats.b,
      plyCount: this.table.history.length,
      initialFen: this.table.initialFen,
      finalFen: this.table.fen,
      moves: this.table.history,
      settlement: [summary],
      playedAt: Date.now(),
    });
  }
}
