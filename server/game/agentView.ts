import type {
  AgentGameCapabilities,
  AgentPlayerContract,
  AgentPlayerViewProjection,
  AgentPlayerViewRequest,
} from '@randseed/server-sdk';
import type { ChessColor } from '../../src/shared/types.ts';
import { getAllLegalMovesUci } from '../../src/shared/chessEngine.ts';
import type { AuthoritativeChessState } from './types.ts';

export const CHESS_PLAYER_VIEW_SCHEMA_ID = 'chess-pro.player-view.v1';
export const CHESS_ACTION_SCHEMA_ID = 'chess-pro.action.v1';

/**
 * Official `@randseed/server-sdk` `AgentGameCapabilities` v1 declaration
 * validated by `validateAgentGameCapabilities` (`GET /agent/capabilities`).
 */
export function getAgentCapabilities(): AgentGameCapabilities {
  return {
    observationProtocolVersion: 1,
    actionProtocolVersion: 1,
    modes: ['copilot', 'autoplay', 'follow'],
    maxDecisionHz: 2,
    backgroundAutoplay: true,
  };
}

/**
 * Official `@randseed/server-sdk` `AgentPlayerContract` v1 declaration
 * validated by `validateAgentPlayerContract` (`GET /agent/player-contract`).
 */
export function getAgentPlayerContract(): AgentPlayerContract {
  return {
    playerViewProtocolVersion: 1,
    actionProtocolVersion: 1,
    playerViewSchemaId: CHESS_PLAYER_VIEW_SCHEMA_ID,
    actionSchemaId: CHESS_ACTION_SCHEMA_ID,
    modes: ['follow', 'autoplay'],
    maxDecisionHz: 2,
    independentSeats: true,
    backgroundAutoplay: true,
  };
}

/**
 * Projects `AuthoritativeChessState` into an `AgentPlayerViewProjection` for
 * `@randseed/server-sdk`'s `createAgentPlayerView` (`POST /agent/player-view`),
 * stripping `rngSeed` and keeping serialized payload well below the 6000-byte cap.
 */
export function projectChessAgentPlayerView(
  request: AgentPlayerViewRequest
): AgentPlayerViewProjection {
  const state = request.state as unknown as AuthoritativeChessState;
  const playerId = request.context.playerId;

  const seatColor: ChessColor | null =
    state.seats?.w?.playerId === playerId
      ? 'w'
      : state.seats?.b?.playerId === playerId
        ? 'b'
        : null;

  const isMyTurn =
    state.status === 'active' &&
    (state.countdownRemainingSec ?? 0) <= 0 &&
    seatColor !== null &&
    state.turn === seatColor;

  const history = Array.isArray(state.history) ? state.history : [];
  const legalMovesUci =
    state.status === 'active' && typeof state.fen === 'string'
      ? getAllLegalMovesUci(state.fen).slice(0, 80)
      : [];

  return {
    publicState: {
      matchId: state.matchId,
      fen: state.fen,
      turn: state.turn,
      ply: history.length,
      lastMoveUci: history.length > 0 ? history[history.length - 1].uci : null,
      legalMovesUci,
      status: state.status,
      winner: state.winner,
      clocksMs: {
        w: state.clocks?.whiteMs ?? 0,
        b: state.clocks?.blackMs ?? 0,
      },
      recentMovesSan: history.slice(-30).map((m) => m.san),
    },
    privateState: {
      seatColor,
      isMyTurn,
      drawOfferedToMe:
        state.status === 'active' &&
        seatColor !== null &&
        state.drawOfferBy !== null &&
        state.drawOfferBy !== seatColor,
    },
    visibleEvents: request.committedEvents.slice(-16),
    decision: {
      canAct: isMyTurn,
      deadlineAt: null,
    },
  };
}
