import { RoomClientError } from '@randseed/game-sdk';
import type { ChessActionPayload, RoomTableSnapshot } from '../../shared/types';
import type { ChessBackendState } from '../contracts/chessBackendContract';
import {
  appendRecordedMoveFrame,
  formatActionRejectionNotice,
} from './liveSessionHelpers';
import type { RandseedRoomSessionAdapter } from './randseedRoomAdapter';

export interface LiveActionExecutorContext {
  adapter: RandseedRoomSessionAdapter;
  isStale: () => boolean;
  getState: () => ChessBackendState;
  patchState: (partial: Partial<ChessBackendState>) => void;
  onNotice?: (message: string) => void;
  onDrawDeclined?: (info: { tableId: string; declinedByName: string }) => void;
}

export async function executeGuardedRoomAction(
  ctx: LiveActionExecutorContext,
  tableBefore: RoomTableSnapshot,
  action: ChessActionPayload
): Promise<void> {
  try {
    const receipt = await ctx.adapter.sendAction(action);
    if (ctx.isStale()) return;

    if (receipt.status === 'applied') {
      if (action.type === 'move' && action.uci) {
        ctx.patchState({
          recordedFrames: appendRecordedMoveFrame(
            ctx.getState().recordedFrames,
            tableBefore.fen,
            action.uci
          ),
        });
      }
      return;
    }

    if (receipt.status === 'unresolved') {
      ctx.onNotice?.(
        'Action outcome unresolved on host — check the latest board before acting again.'
      );
      return;
    }

    if (receipt.code === 'BOT_DECLINED_DRAW') {
      const myId = ctx.getState().playerId;
      const oppName =
        tableBefore.seats.w.playerId === myId
          ? tableBefore.seats.b.displayName
          : tableBefore.seats.w.displayName;
      ctx.onDrawDeclined?.({ tableId: tableBefore.tableId, declinedByName: oppName });
      return;
    }

    const notice = formatActionRejectionNotice(receipt.code);
    if (notice) ctx.onNotice?.(notice);
  } catch (err: unknown) {
    if (ctx.isStale()) return;
    ctx.onNotice?.(
      err instanceof RoomClientError
        ? err.message
        : 'Action submission did not confirm — check latest board state.'
    );
  }
}

export async function executeReadyForNextMatch(ctx: LiveActionExecutorContext): Promise<void> {
  ctx.patchState({ roomTransitioning: true });
  try {
    const receipt = await ctx.adapter.readyForNextMatch();
    if (ctx.isStale()) return;

    ctx.patchState({ roomTransitioning: false });
    ctx.onNotice?.(
      receipt.allReady
        ? 'Both players ready — starting next match.'
        : `Ready for next match (${receipt.readyCount}/${receipt.totalCount}).`
    );
  } catch (err: unknown) {
    if (ctx.isStale()) return;
    ctx.patchState({ roomTransitioning: false });
    ctx.onNotice?.(
      err instanceof RoomClientError ? err.message : 'Unable to signal ready for next match.'
    );
  }
}
