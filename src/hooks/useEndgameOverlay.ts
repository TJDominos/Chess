import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Locale } from '../i18n/types';
import {
  buildEndgameExplanation,
  type EndgameExplanation,
} from '../shared/endgameExplanation';
import type { EndgameBoardOverlay } from '../shared/endgameGeometry';
import type { MatchHistoryRecord, RoomTableSnapshot } from '../shared/types';

export interface UseEndgameOverlayParams {
  showingActiveTable: boolean;
  activeTable: RoomTableSnapshot | null;
  activePly: number;
  showingHistoryReplay: boolean;
  replayRecord: MatchHistoryRecord | null;
  replayPly: number;
  locale: Locale;
  onJumpToFinalPly: () => void;
}

export interface UseEndgameOverlayResult {
  endgameExplanation: EndgameExplanation | null;
  activeEndgameOverlay: EndgameBoardOverlay | null;
  showEndgameLines: boolean;
  toggleEndgameLines: () => void;
}

/**
 * Derives localized endgame rule explanations and toggles the 3D/2D killing-line
 * and stalemate-cutoff overlays when viewing the final position of a finished game.
 */
export function useEndgameOverlay({
  showingActiveTable,
  activeTable,
  activePly,
  showingHistoryReplay,
  replayRecord,
  replayPly,
  locale,
  onJumpToFinalPly,
}: UseEndgameOverlayParams): UseEndgameOverlayResult {
  const [showEndgameLines, setShowEndgameLines] = useState(true);

  const contextKey = showingHistoryReplay && replayRecord
    ? `replay:${replayRecord.tableId}`
    : showingActiveTable && activeTable
      ? `active:${activeTable.tableId}:${activeTable.status}`
      : 'idle';

  useEffect(() => {
    setShowEndgameLines(true);
  }, [contextKey]);

  const endgameExplanation = useMemo<EndgameExplanation | null>(() => {
    if (showingHistoryReplay && replayRecord && replayRecord.status !== 'active') {
      const lastMove = replayRecord.moves[replayRecord.moves.length - 1];
      return buildEndgameExplanation({
        fen: replayRecord.finalFen,
        status: replayRecord.status,
        winner: replayRecord.winner,
        locale,
        lastMoveSan: lastMove?.san ?? null,
        plyCount: replayRecord.moves.length || replayRecord.plyCount,
      });
    }
    if (showingActiveTable && activeTable && activeTable.status !== 'active') {
      const lastMove = activeTable.history[activeTable.history.length - 1];
      return buildEndgameExplanation({
        fen: activeTable.fen,
        status: activeTable.status,
        winner: activeTable.winner,
        locale,
        lastMoveSan: lastMove?.san ?? null,
        plyCount: activeTable.history.length,
      });
    }
    return null;
  }, [showingHistoryReplay, replayRecord, showingActiveTable, activeTable, locale]);

  const atFinalPly = showingHistoryReplay && replayRecord
    ? replayPly >= replayRecord.moves.length
    : showingActiveTable && activeTable
      ? activePly >= activeTable.history.length
      : false;

  const activeEndgameOverlay = useMemo<EndgameBoardOverlay | null>(() => {
    if (!showEndgameLines || !endgameExplanation?.hasVisualLines || !atFinalPly) {
      return null;
    }
    return endgameExplanation.overlay;
  }, [showEndgameLines, endgameExplanation, atFinalPly]);

  const toggleEndgameLines = useCallback(() => {
    setShowEndgameLines((prev) => {
      const next = !prev;
      if (next && !atFinalPly) {
        onJumpToFinalPly();
      }
      return next;
    });
  }, [atFinalPly, onJumpToFinalPly]);

  return {
    endgameExplanation,
    activeEndgameOverlay,
    showEndgameLines,
    toggleEndgameLines,
  };
}
