import { Chess } from 'chess.js';
import {
  ChaCha20Rng,
  isValidSeedHex,
  matchesGameplayAction,
  mulberry32U32,
} from '@randseed/server-sdk';
import gameplayProfile from '../../randseed.gameplay.json' with { type: 'json' };
import {
  buildJoinSeatActionGuard,
  buildMatchControlActionGuard,
  buildMoveActionGuard,
  type MatchControlActionType,
} from '../../src/shared/actionGuard.ts';
import {
  TIME_CONTROLS,
  type BotLevel,
  type ChessActionPayload,
  type ChessColor,
  type MoveRecord,
  type TableSeat,
} from '../../src/shared/types.ts';
import {
  evaluateBotDrawDecision,
  evaluateGameStatus,
  moveToUci,
  parseUci,
} from '../../src/shared/chessEngine.ts';
import { resolveBotProfile } from '../../src/shared/bots/botRegistry.ts';
import { DEFAULT_STARTING_ELO, getLeagueTierInfo } from '../../src/shared/league.ts';
import { applyMoveClockTransition, isValidServerTimeMs } from './clockController.ts';
import type { AuthoritativeChessState } from './types.ts';

export interface ApplyActionOptions {
  serverTimeMs?: number;
  requireServerTimeMs?: boolean;
  /** Defaults to true: guarded human actions (`move`, `join_seat`) must supply a valid `actionGuard`. Set false only for internal server-driven bot moves. */
  requireActionGuard?: boolean;
}

/**
 * Derives deterministic match seed + coin flip using official `@randseed/server-sdk`
 * `ChaCha20Rng` (when 64-char hex `randomSeed` is supplied) or `mulberry32U32` (`seed`).
 */
export function deriveRootUint32Seed(randomSeed?: string, legacySeed?: number): {
  rngSeed: number;
  firstCoinFlip: boolean;
} {
  if (isValidSeedHex(randomSeed)) {
    const chacha = new ChaCha20Rng(randomSeed);
    const rngSeed = chacha.nextU32();
    const firstCoinFlip = chacha.nextBool();
    return { rngSeed, firstCoinFlip };
  }
  if (typeof legacySeed === 'number' && Number.isFinite(legacySeed)) {
    const nextU32 = mulberry32U32(legacySeed >>> 0);
    const rngSeed = nextU32();
    const firstCoinFlip = (nextU32() & 1) === 1;
    return { rngSeed, firstCoinFlip };
  }
  let h = 2166136261 >>> 0;
  const fallback = randomSeed ?? 'chess-pro-default-seed';
  for (let i = 0; i < fallback.length; i++) {
    h ^= fallback.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const nextU32 = mulberry32U32(h);
  return { rngSeed: nextU32(), firstCoinFlip: (nextU32() & 1) === 1 };
}

export function makeHumanSeat(
  playerId: string,
  profile?: { displayName: string; elo: number }
): TableSeat {
  const elo = profile?.elo ?? DEFAULT_STARTING_ELO;
  const tier = getLeagueTierInfo(elo);
  return {
    playerId,
    displayName: profile?.displayName ?? `Player ${playerId.slice(-4).toUpperCase()}`,
    kind: 'human',
    elo,
    level: tier.level,
    titleCode: tier.titleCode,
    connected: true,
  };
}

export function makeBotSeat(botLevel: BotLevel): TableSeat {
  const spec = resolveBotProfile(botLevel);
  return {
    playerId: `bot-${spec.id}`,
    displayName: spec.displayName,
    kind: 'bot',
    elo: spec.elo,
    level: spec.level,
    titleCode: spec.titleCode,
    connected: true,
  };
}

function verifyControlActionGuard(
  state: AuthoritativeChessState,
  playerId: string,
  actionType: MatchControlActionType,
  action: ChessActionPayload,
  options?: ApplyActionOptions
): boolean {
  if (options?.requireActionGuard !== false || action.actionGuard !== undefined) {
    const expectedGuard = buildMatchControlActionGuard({
      matchId: state.matchId,
      action: actionType,
      ply: state.history.length,
      status: state.status,
      drawOfferBy: state.drawOfferBy,
      seatPlayerId: playerId,
    });
    return matchesGameplayAction(gameplayProfile, actionType, action, expectedGuard);
  }
  return action.action === undefined || action.action === actionType;
}

/**
 * Pure authoritative chess action reducer mutating a cloned `AuthoritativeChessState`
 * while omitting `undefined` fields so `@randseed/server-sdk` `validateJsonValue` passes.
 */
export function applyChessPlayerAction(
  state: AuthoritativeChessState,
  playerId: string,
  action: ChessActionPayload,
  options?: ApplyActionOptions
): { accepted: boolean; reason?: string } {
  if (!action || typeof action !== 'object') {
    return { accepted: false, reason: 'INVALID_ACTION' };
  }

  const actionType = action.type ?? action.action;
  if (!actionType) {
    return { accepted: false, reason: 'INVALID_ACTION' };
  }

  // Guarded human seat-claim action (runs before seated-player check so joining players can claim a seat)
  if (actionType === 'join_seat') {
    if (action.seat !== undefined && action.seat !== 'w' && action.seat !== 'b') {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }
    if (options?.requireActionGuard !== false || action.actionGuard !== undefined) {
      const expectedGuard = buildJoinSeatActionGuard({
        matchId: state.matchId,
        seat: action.seat,
        ply: state.history.length,
        whitePlayerId: state.seats.w.playerId,
        blackPlayerId: state.seats.b.playerId,
      });
      if (!matchesGameplayAction(gameplayProfile, 'join_seat', action, expectedGuard)) {
        return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
      }
    } else if (action.action !== undefined && action.action !== 'join_seat') {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }
    if (state.status !== 'active') {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }

    const existingColor: ChessColor | null =
      state.seats.w.playerId === playerId
        ? 'w'
        : state.seats.b.playerId === playerId
          ? 'b'
          : null;

    if (existingColor) {
      if (action.seat && action.seat !== existingColor) {
        return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
      }
      state.seats[existingColor].connected = true;
      return { accepted: true };
    }

    const candidateColors: ChessColor[] = action.seat ? [action.seat] : ['w', 'b'];
    const openColor = candidateColors.find((color) => state.seats[color].kind !== 'human');
    if (!openColor) {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }

    state.seats[openColor] = makeHumanSeat(playerId);
    if (state.seats.w.kind === 'human' && state.seats.b.kind === 'human') {
      state.mode = 'pvp';
      state.botLevel = null;
    }
    return { accepted: true };
  }

  const playerColor: ChessColor | null =
    state.seats.w.playerId === playerId
      ? 'w'
      : state.seats.b.playerId === playerId
        ? 'b'
        : null;

  if (!playerColor) return { accepted: false, reason: 'NOT_A_SEATED_PLAYER' };

  if (actionType === 'rematch') {
    if (state.status === 'active') return { accepted: false, reason: 'MATCH_STILL_ACTIVE' };
    if (!state.rematchVotes.includes(playerId)) state.rematchVotes.push(playerId);
    return { accepted: true };
  }

  if (state.status !== 'active') return { accepted: false, reason: 'MATCH_ALREADY_ENDED' };

  if (actionType === 'resign') {
    if (!verifyControlActionGuard(state, playerId, 'resign', action, options)) {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }
    state.status = 'resigned';
    state.winner = playerColor === 'w' ? 'b' : 'w';
    state.drawOfferBy = null;
    return { accepted: true };
  }

  if (actionType === 'offer_draw') {
    if (!verifyControlActionGuard(state, playerId, 'offer_draw', action, options)) {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }
    if (state.drawOfferBy === playerColor) {
      return { accepted: false, reason: 'DRAW_ALREADY_OFFERED' };
    }
    const oppColor: ChessColor = playerColor === 'w' ? 'b' : 'w';
    if (state.seats[oppColor].kind === 'bot') {
      const drawDecision = evaluateBotDrawDecision({
        fen: state.fen,
        botLevel: state.botLevel,
        botColor: oppColor,
        plyCount: state.history.length,
      });
      if (drawDecision.accept) {
        state.status = 'draw_agreement';
        state.winner = null;
        state.drawOfferBy = null;
        return { accepted: true };
      }
      // Zero state mutation when rejecting a draw offer against a bot
      return { accepted: false, reason: 'BOT_DECLINED_DRAW' };
    }
    state.drawOfferBy = playerColor;
    return { accepted: true };
  }

  if (actionType === 'accept_draw') {
    if (!verifyControlActionGuard(state, playerId, 'accept_draw', action, options)) {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }
    if (!state.drawOfferBy || state.drawOfferBy === playerColor) {
      return { accepted: false, reason: 'NO_INCOMING_DRAW_OFFER' };
    }
    state.status = 'draw_agreement';
    state.winner = null;
    state.drawOfferBy = null;
    return { accepted: true };
  }

  if (actionType === 'decline_draw') {
    if (!verifyControlActionGuard(state, playerId, 'decline_draw', action, options)) {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }
    if (!state.drawOfferBy || state.drawOfferBy === playerColor) {
      return { accepted: false, reason: 'NO_INCOMING_DRAW_OFFER' };
    }
    state.drawOfferBy = null;
    return { accepted: true };
  }

  if (actionType === 'move') {
    if (options?.requireActionGuard !== false || action.actionGuard !== undefined) {
      const expectedGuard = buildMoveActionGuard({
        matchId: state.matchId,
        ply: state.history.length,
        fen: state.fen,
        turn: state.turn,
        seatPlayerId: playerId,
      });
      if (
        !matchesGameplayAction(gameplayProfile, 'move', action, expectedGuard) ||
        state.seats[playerColor].playerId !== playerId ||
        state.status !== 'active' ||
        state.countdownRemainingSec > 0
      ) {
        return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
      }
    } else if (action.action !== undefined && action.action !== 'move') {
      return { accepted: false, reason: 'ACTION_PRECONDITION_FAILED' };
    }
    if (state.countdownRemainingSec > 0) return { accepted: false, reason: 'MATCH_STARTING' };
    if (state.drawOfferBy !== null) return { accepted: false, reason: 'DRAW_OFFER_PENDING' };
    if (state.turn !== playerColor) return { accepted: false, reason: 'NOT_YOUR_TURN' };
    const tc = TIME_CONTROLS[state.timeControlId];
    const needsServerTime =
      tc &&
      tc.initialMs > 0 &&
      (options?.requireServerTimeMs || state.clocks.lastServerTimeMs > 0);
    if (needsServerTime && !isValidServerTimeMs(options?.serverTimeMs)) {
      return { accepted: false, reason: 'MISSING_SERVER_TIME' };
    }
    if (!action.uci) return { accepted: false, reason: 'MISSING_UCI_MOVE' };
    const parsed = parseUci(action.uci);
    if (!parsed) return { accepted: false, reason: 'INVALID_UCI_FORMAT' };

    const chess = new Chess(state.fen);
    try {
      const move = chess.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion ?? 'q',
      });
      if (!move) return { accepted: false, reason: 'ILLEGAL_MOVE' };

      const nextFen = chess.fen();
      state.fen = nextFen;
      state.turn = chess.turn() as ChessColor;
      state.drawOfferBy = null;

      const evaluation = evaluateGameStatus(chess);
      state.status = evaluation.status;
      state.winner = evaluation.winner;
      applyMoveClockTransition(state, playerColor, options?.serverTimeMs);

      const record: MoveRecord = {
        ply: state.history.length + 1,
        san: move.san,
        uci: moveToUci(move),
        from: move.from,
        to: move.to,
        color: playerColor,
        piece: move.piece,
        ...(move.captured ? { captured: move.captured } : {}),
        ...(move.promotion ? { promotion: move.promotion } : {}),
        fenAfter: nextFen,
        whiteClockMs: state.clocks.whiteMs,
        blackClockMs: state.clocks.blackMs,
      };
      state.history.push(record);

      return { accepted: true };
    } catch {
      return { accepted: false, reason: 'ILLEGAL_MOVE' };
    }
  }

  return { accepted: false, reason: 'UNKNOWN_ACTION' };
}
