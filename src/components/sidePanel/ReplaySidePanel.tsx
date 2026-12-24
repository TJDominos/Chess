import React, { useEffect, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Route,
} from 'lucide-react';
import { TIME_CONTROLS, type MatchHistoryRecord } from '../../shared/types';
import { formatTimeControlHuman, type TranslationDict } from '../../i18n/translations';
import { buildPgnFromHistory } from '../../shared/chessEngine';
import type { EndgameExplanation } from '../../shared/endgameExplanation';
import { copyTextToClipboard } from './sidePanelHelpers';

interface ReplaySidePanelProps {
  t: TranslationDict;
  playerId: string;
  replayRecord: MatchHistoryRecord;
  replayPly: number;
  movesPerPage: number;
  setMoveListNode: (node: HTMLDivElement | null) => void;
  onSetReplayPly?: (ply: number) => void;
  onExitReplay?: () => void;
  onToast: (message: string) => void;
  endgameExplanation?: EndgameExplanation | null;
  showEndgameLines?: boolean;
  onToggleEndgameLines?: () => void;
}

export const ReplaySidePanel: React.FC<ReplaySidePanelProps> = ({
  t,
  playerId,
  replayRecord,
  replayPly,
  movesPerPage,
  setMoveListNode,
  onSetReplayPly,
  onExitReplay,
  onToast,
  endgameExplanation = null,
  showEndgameLines = true,
  onToggleEndgameLines,
}) => {
  const [replayMovePage, setReplayMovePage] = useState(0);

  useEffect(() => {
    const targetPage = Math.floor(Math.max(0, replayPly - 1) / (movesPerPage * 2));
    setReplayMovePage(targetPage);
  }, [replayRecord.tableId, replayPly, movesPerPage]);

  const replayPairs: Array<{
    moveNo: number;
    white?: MatchHistoryRecord['moves'][number];
    black?: MatchHistoryRecord['moves'][number];
  }> = [];
  for (let i = 0; i < replayRecord.moves.length; i += 2) {
    replayPairs.push({
      moveNo: Math.floor(i / 2) + 1,
      white: replayRecord.moves[i],
      black: replayRecord.moves[i + 1],
    });
  }

  const totalReplayPages = Math.max(1, Math.ceil(replayPairs.length / movesPerPage));
  const safeReplayPage = Math.min(replayMovePage, totalReplayPages - 1);
  const visibleReplayPairs = replayPairs.slice(
    safeReplayPage * movesPerPage,
    safeReplayPage * movesPerPage + movesPerPage
  );

  const tc = TIME_CONTROLS[replayRecord.timeControlId] ?? TIME_CONTROLS['5+0'];
  const mySettlement = replayRecord.settlement.find((s) => s.playerId === playerId) ?? null;
  const replayFen =
    replayPly === 0
      ? replayRecord.initialFen
      : replayRecord.moves[replayPly - 1]?.fenAfter ?? replayRecord.finalFen;

  const resultText =
    replayRecord.winner === 'w'
      ? t.match.whiteWins
      : replayRecord.winner === 'b'
        ? t.match.blackWins
        : t.match.drawResult;

  const handleCopyReplayFen = async () => {
    const ok = await copyTextToClipboard(replayFen);
    onToast(ok ? `${t.common.copyFen} ✓` : 'Clipboard blocked in iframe — use PGN File export.');
  };

  const handleCopyReplayPgn = async () => {
    const ok = await copyTextToClipboard(buildPgnFromHistory(replayRecord));
    onToast(ok ? `${t.common.copyPgn} ✓` : 'Clipboard blocked in iframe — use PGN File export.');
  };

  const handleDownloadReplayPgn = () => {
    const blob = new Blob([buildPgnFromHistory(replayRecord)], {
      type: 'application/x-chess-pgn',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chess-pro-${replayRecord.tableId}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="w-full h-full bg-[#FDFBF7] border border-[#D8CEBD] rounded-2xl shadow-[0_10px_28px_rgba(30,21,19,0.08)] p-3 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2.5 min-h-0 overflow-hidden">
      <div className="shrink-0 -mx-3 -mt-3 sm:-mx-4 sm:-mt-4 px-3 sm:px-4 pt-2.5 sm:pt-3.5 pb-2 sm:pb-3 bg-[#F4EDE1] border-b border-[#E0D5C3] rounded-t-2xl flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#1F1A17] truncate">
            {t.history.replayingGame} · {resultText}
          </h2>
          {onExitReplay && (
            <button
              type="button"
              onClick={onExitReplay}
              className="px-2.5 py-1 text-xs font-semibold text-[#6D271C] bg-[#FAF5EB] hover:bg-[#F3E7D0] border border-[#DFCCA8] rounded-lg whitespace-nowrap shrink-0"
            >
              {t.history.backToHistory}
            </button>
          )}
        </div>
        <div className="text-[11px] text-[#666057] tabular-nums flex flex-wrap items-center gap-x-1.5">
          <span>
            {replayRecord.white.displayName} vs {replayRecord.black.displayName}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatTimeControlHuman(tc.initialMs, tc.incrementMs, t)}</span>
          {mySettlement && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
                  mySettlement.eloDelta >= 0 ? 'text-[#2E7D52]' : 'text-[#C23B33]'
                }`}
              >
                {mySettlement.eloDelta >= 0 ? '+' : ''}
                {mySettlement.eloDelta} Elo
              </span>
            </>
          )}
        </div>
      </div>

      {/* Endgame Rule & Killing-Line Card */}
      {endgameExplanation && endgameExplanation.summary && (
        <div
          className={`shrink-0 rounded-lg border p-2.5 flex flex-col gap-1 ${
            replayRecord.status === 'checkmate'
              ? 'bg-[#FDF3F2] border-[#E7C2BC]'
              : replayRecord.status === 'stalemate'
                ? 'bg-[#FEF9EC] border-[#E8D29B]'
                : 'bg-[#FAF9F6] border-[#E4E0D8]'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-bold text-[#1F1D1A] truncate">
                {endgameExplanation.title}
              </span>
              {endgameExplanation.finalMoveBadge && (
                <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-white/85 border border-[#DDD4C5] text-[#1F1A17] shrink-0">
                  {endgameExplanation.finalMoveBadge}
                </span>
              )}
            </div>
            {endgameExplanation.hasVisualLines && onToggleEndgameLines && (
              <button
                type="button"
                aria-pressed={showEndgameLines && replayPly >= replayRecord.moves.length}
                onClick={onToggleEndgameLines}
                className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                  showEndgameLines && replayPly >= replayRecord.moves.length
                    ? 'bg-[#6D271C] border-[#6D271C] text-[#FBF4E4]'
                    : 'bg-white border-[#D8CEBD] text-[#3F3B35] hover:bg-[#F4F2EE]'
                }`}
              >
                <Route className="w-3 h-3 shrink-0" />
                <span>{t.match.endgameLines}</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-[#332B24] leading-snug">{endgameExplanation.summary}</p>
        </div>
      )}

      {/* Paginated SAN Move List */}
      <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
        <div className="flex items-center justify-between text-xs font-semibold text-[#666057] mb-1 shrink-0">
          <span>
            {t.match.moveHistory} ({replayPly}/{replayRecord.moves.length})
          </span>
          <span className="tabular-nums font-normal">
            {safeReplayPage + 1} / {totalReplayPages}
          </span>
        </div>

        <div ref={setMoveListNode} className="flex-1 min-h-0 flex flex-col gap-0.5 overflow-hidden">
          {visibleReplayPairs.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#666057]">
              {t.match.noMovesYet}
            </div>
          ) : (
            visibleReplayPairs.map((pair) => (
              <div
                key={pair.moveNo}
                className="h-6.5 shrink-0 grid grid-cols-12 items-center gap-1 text-xs tabular-nums"
              >
                <span className="col-span-2 text-[#666057] font-medium">{pair.moveNo}.</span>
                <button
                  type="button"
                  disabled={!pair.white}
                  onClick={() => pair.white && onSetReplayPly?.(pair.white.ply)}
                  className={`col-span-5 h-full text-left px-2 rounded font-medium transition-colors flex items-center ${
                    pair.white && replayPly === pair.white.ply
                      ? 'bg-[#6D271C] text-[#FBF4E4]'
                      : 'text-[#1F1D1A] hover:bg-[#F4F2EE]'
                  }`}
                >
                  {pair.white?.san ?? ''}
                </button>
                <button
                  type="button"
                  disabled={!pair.black}
                  onClick={() => pair.black && onSetReplayPly?.(pair.black.ply)}
                  className={`col-span-5 h-full text-left px-2 rounded font-medium transition-colors flex items-center ${
                    pair.black && replayPly === pair.black.ply
                      ? 'bg-[#6D271C] text-[#FBF4E4]'
                      : 'text-[#1F1D1A] hover:bg-[#F4F2EE]'
                  }`}
                >
                  {pair.black?.san ?? ''}
                </button>
              </div>
            ))
          )}
        </div>

        {/* Scrubbing + Page Buttons */}
        <div className="shrink-0 pt-2 mt-1 border-t border-[#EFECE6] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={replayPly === 0}
              onClick={() => onSetReplayPly?.(0)}
              aria-label="First move"
              className="w-8 h-8 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
            >
              <ChevronFirst className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={replayPly === 0}
              onClick={() => onSetReplayPly?.(Math.max(0, replayPly - 1))}
              aria-label="Previous move"
              className="w-8 h-8 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={replayPly >= replayRecord.moves.length}
              onClick={() => onSetReplayPly?.(Math.min(replayRecord.moves.length, replayPly + 1))}
              aria-label="Next move"
              className="w-8 h-8 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={replayPly >= replayRecord.moves.length}
              onClick={() => onSetReplayPly?.(replayRecord.moves.length)}
              aria-label="Final move"
              className="w-8 h-8 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
            >
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safeReplayPage === 0}
              onClick={() => setReplayMovePage((p) => Math.max(0, p - 1))}
              className="px-2 py-1 text-[11px] font-medium text-[#3F3B35] border border-[#E4E0D8] rounded-md disabled:opacity-40 hover:bg-[#F4F2EE]"
            >
              {t.common.prev}
            </button>
            <button
              type="button"
              disabled={safeReplayPage >= totalReplayPages - 1}
              onClick={() => setReplayMovePage((p) => Math.min(totalReplayPages - 1, p + 1))}
              className="px-2 py-1 text-[11px] font-medium text-[#3F3B35] border border-[#E4E0D8] rounded-md disabled:opacity-40 hover:bg-[#F4F2EE]"
            >
              {t.common.next}
            </button>
          </div>
        </div>
      </div>

      {/* Export Controls */}
      <div className="shrink-0 pt-2 border-t border-[#EFECE6] grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={handleCopyReplayFen}
          className="py-1.5 px-2 text-[11px] font-medium text-[#3F3B35] bg-[#FAF9F6] hover:bg-[#F4F2EE] border border-[#E4E0D8] rounded-lg flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <Copy className="w-3 h-3" />
          <span>{t.common.copyFen}</span>
        </button>
        <button
          type="button"
          onClick={handleCopyReplayPgn}
          className="py-1.5 px-2 text-[11px] font-medium text-[#3F3B35] bg-[#FAF9F6] hover:bg-[#F4F2EE] border border-[#E4E0D8] rounded-lg flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <Copy className="w-3 h-3" />
          <span>{t.common.copyPgn}</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadReplayPgn}
          className="py-1.5 px-2 text-[11px] font-medium text-[#3F3B35] bg-[#FAF9F6] hover:bg-[#F4F2EE] border border-[#E4E0D8] rounded-lg flex items-center justify-center gap-1 whitespace-nowrap"
        >
          <Download className="w-3 h-3" />
          <span>{t.common.pgnFile}</span>
        </button>
      </div>
    </aside>
  );
};
