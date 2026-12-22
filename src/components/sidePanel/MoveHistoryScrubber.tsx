import React from 'react';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from 'lucide-react';
import type { RoomTableSnapshot } from '../../shared/types';
import type { TranslationDict } from '../../i18n/translations';

export interface MovePairRow {
  moveNo: number;
  white?: RoomTableSnapshot['history'][number];
  black?: RoomTableSnapshot['history'][number];
}

interface MoveHistoryScrubberProps {
  t: TranslationDict;
  visiblePairs: MovePairRow[];
  activePly: number;
  totalHistoryLength: number;
  safeMovePage: number;
  totalMovePages: number;
  movesPerPage: number;
  setMoveListNode: (node: HTMLDivElement | null) => void;
  onSetViewPly: (ply: number | null) => void;
  onSetMovePage: React.Dispatch<React.SetStateAction<number>>;
}

export const MoveHistoryScrubber: React.FC<MoveHistoryScrubberProps> = ({
  t,
  visiblePairs,
  activePly,
  totalHistoryLength,
  safeMovePage,
  totalMovePages,
  movesPerPage,
  setMoveListNode,
  onSetViewPly,
  onSetMovePage,
}) => (
  <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
    <div className="flex items-center justify-between text-xs font-semibold text-[#666057] mb-1 shrink-0">
      <span>{t.match.moveHistory}</span>
      <span className="tabular-nums font-normal">
        {safeMovePage + 1} / {totalMovePages}
      </span>
    </div>

    <div ref={setMoveListNode} className="flex-1 min-h-0 flex flex-col gap-0.5 overflow-hidden">
      {visiblePairs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-[#666057]">
          {t.match.noMovesYet}
        </div>
      ) : (
        visiblePairs.map((pair) => (
          <div
            key={pair.moveNo}
            className="h-6.5 shrink-0 grid grid-cols-12 items-center gap-1 text-xs tabular-nums"
          >
            <span className="col-span-2 text-[#666057] font-medium">{pair.moveNo}.</span>
            <button
              type="button"
              disabled={!pair.white}
              onClick={() => pair.white && onSetViewPly(pair.white.ply)}
              className={`col-span-5 h-full text-left px-2 rounded font-medium transition-colors flex items-center ${
                pair.white && activePly === pair.white.ply
                  ? 'bg-[#3B7A57] text-white'
                  : 'text-[#1F1D1A] hover:bg-[#F4F2EE]'
              }`}
            >
              {pair.white?.san ?? ''}
            </button>
            <button
              type="button"
              disabled={!pair.black}
              onClick={() => pair.black && onSetViewPly(pair.black.ply)}
              className={`col-span-5 h-full text-left px-2 rounded font-medium transition-colors flex items-center ${
                pair.black && activePly === pair.black.ply
                  ? 'bg-[#3B7A57] text-white'
                  : 'text-[#1F1D1A] hover:bg-[#F4F2EE]'
              }`}
            >
              {pair.black?.san ?? ''}
            </button>
          </div>
        ))
      )}
    </div>

    <div className="shrink-0 pt-2 mt-1 border-t border-[#EFECE6] flex items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={activePly === 0}
          onClick={() => {
            onSetViewPly(0);
            onSetMovePage(0);
          }}
          aria-label="First move"
          className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
        >
          <ChevronFirst className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={activePly === 0}
          onClick={() => {
            const next = Math.max(0, activePly - 1);
            onSetViewPly(next);
            onSetMovePage(Math.floor(Math.max(0, next - 1) / (movesPerPage * 2)));
          }}
          aria-label="Previous move"
          className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={activePly >= totalHistoryLength}
          onClick={() => {
            const next = Math.min(totalHistoryLength, activePly + 1);
            onSetViewPly(next === totalHistoryLength ? null : next);
            onSetMovePage(Math.floor(Math.max(0, next - 1) / (movesPerPage * 2)));
          }}
          aria-label="Next move"
          className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={activePly >= totalHistoryLength}
          onClick={() => {
            onSetViewPly(null);
            onSetMovePage(Math.max(0, totalMovePages - 1));
          }}
          aria-label="Live move"
          className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
        >
          <ChevronLast className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safeMovePage === 0}
          onClick={() => onSetMovePage((p) => Math.max(0, p - 1))}
          className="px-2 py-1 text-[11px] font-medium text-[#3F3B35] border border-[#E4E0D8] rounded-md disabled:opacity-40 hover:bg-[#F4F2EE]"
        >
          {t.common.prev}
        </button>
        <button
          type="button"
          disabled={safeMovePage >= totalMovePages - 1}
          onClick={() => onSetMovePage((p) => Math.min(totalMovePages - 1, p + 1))}
          className="px-2 py-1 text-[11px] font-medium text-[#3F3B35] border border-[#E4E0D8] rounded-md disabled:opacity-40 hover:bg-[#F4F2EE]"
        >
          {t.common.next}
        </button>
      </div>
    </div>
  </div>
);
