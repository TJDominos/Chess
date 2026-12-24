import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Flag,
  Handshake,
  RotateCcw,
  Route,
} from 'lucide-react';
import type { ChessActionPayload, ChessColor, RoomTableSnapshot } from '../../shared/types';
import { formatTimeControlHuman, type TranslationDict } from '../../i18n/translations';
import { buildPgn } from '../../shared/chessEngine';
import type { EndgameExplanation } from '../../shared/endgameExplanation';
import { BeginnerAssistBar } from './SidePanelChrome';
import { MoveHistoryScrubber } from './MoveHistoryScrubber';
import { copyTextToClipboard, getLocalizedMatchStatus } from './sidePanelHelpers';

interface ActiveMatchSidePanelProps {
  t: TranslationDict;
  playerId: string;
  activeTable: RoomTableSnapshot;
  activeRole: 'player' | 'spectator';
  playerColor: ChessColor | null;
  viewPly: number | null;
  movesPerPage: number;
  setMoveListNode: (node: HTMLDivElement | null) => void;
  onSetViewPly: (ply: number | null) => void;
  showMoveGuides: boolean;
  onToggleMoveGuides: () => void;
  showThreatAlerts: boolean;
  onToggleThreatAlerts: () => void;
  onTriggerCoachHint: () => void;
  onToggleTableSpectators?: (tableId: string, allowSpectators: boolean) => void;
  actionsDisabled: boolean;
  onAction: (tableId: string, action: ChessActionPayload) => void;
  onReturnToPlay?: () => void;
  onToast: (message: string) => void;
  endgameExplanation?: EndgameExplanation | null;
  showEndgameLines?: boolean;
  onToggleEndgameLines?: () => void;
}

export const ActiveMatchSidePanel: React.FC<ActiveMatchSidePanelProps> = ({
  t,
  playerId,
  activeTable,
  activeRole,
  playerColor,
  viewPly,
  movesPerPage,
  setMoveListNode,
  onSetViewPly,
  showMoveGuides,
  onToggleMoveGuides,
  showThreatAlerts,
  onToggleThreatAlerts,
  onTriggerCoachHint,
  onToggleTableSpectators,
  actionsDisabled,
  onAction,
  onReturnToPlay,
  onToast,
  endgameExplanation = null,
  showEndgameLines = true,
  onToggleEndgameLines,
}) => {
  const [confirmResign, setConfirmResign] = useState(false);
  const [movePage, setMovePage] = useState(0);

  useEffect(() => {
    setConfirmResign(false);
  }, [activeTable.tableId, activeTable.status]);

  const movePairs = useMemo(() => {
    const pairs: Array<{
      moveNo: number;
      white?: RoomTableSnapshot['history'][number];
      black?: RoomTableSnapshot['history'][number];
    }> = [];
    for (let i = 0; i < activeTable.history.length; i += 2) {
      pairs.push({
        moveNo: Math.floor(i / 2) + 1,
        white: activeTable.history[i],
        black: activeTable.history[i + 1],
      });
    }
    return pairs;
  }, [activeTable.history]);

  const totalMovePages = Math.max(1, Math.ceil(movePairs.length / movesPerPage));

  useEffect(() => {
    if (viewPly === null) {
      setMovePage(Math.max(0, totalMovePages - 1));
    } else {
      setMovePage(Math.floor(Math.max(0, viewPly - 1) / (movesPerPage * 2)));
    }
  }, [totalMovePages, viewPly, movesPerPage]);

  const activePly = viewPly ?? activeTable.history.length;
  const isReviewing = viewPly !== null && viewPly < activeTable.history.length;
  const safeMovePage = Math.min(movePage, totalMovePages - 1);
  const visiblePairs = movePairs.slice(
    safeMovePage * movesPerPage,
    safeMovePage * movesPerPage + movesPerPage
  );

  const hasPendingDrawOffer =
    activeTable.status === 'active' && activeTable.drawOfferBy !== null;

  const mySettlement =
    activeTable.ratingSettlement?.find((s) => s.playerId === playerId) ?? null;

  const displayedFen =
    activePly === 0
      ? activeTable.initialFen
      : activeTable.history[activePly - 1]?.fenAfter ?? activeTable.fen;

  const handleCopyFen = async () => {
    const ok = await copyTextToClipboard(displayedFen);
    onToast(ok ? `${t.common.copyFen} ✓` : 'Clipboard blocked in iframe — use PGN File export.');
  };

  const handleCopyPgn = async () => {
    const ok = await copyTextToClipboard(buildPgn(activeTable));
    onToast(ok ? `${t.common.copyPgn} ✓` : 'Clipboard blocked in iframe — use PGN File export.');
  };

  const handleDownloadPgn = () => {
    const blob = new Blob([buildPgn(activeTable)], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chess-pro-${activeTable.tableId}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="w-full h-full bg-[#FDFBF7] border border-[#D8CEBD] rounded-2xl shadow-[0_10px_28px_rgba(30,21,19,0.08)] p-3 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2.5 min-h-0 overflow-hidden">
      {/* Table Status Header */}
      <div className="shrink-0 -mx-3 -mt-3 sm:-mx-4 sm:-mt-4 px-3 sm:px-4 pt-2.5 sm:pt-3.5 pb-2 sm:pb-3 bg-[#F4EDE1] border-b border-[#E0D5C3] rounded-t-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#1F1A17] truncate">
            {getLocalizedMatchStatus(activeTable, t)}
          </h2>
          <span className="text-xs font-semibold text-[#6D271C] tabular-nums shrink-0">
            {activeTable.timeControl.label} ·{' '}
            {formatTimeControlHuman(
              activeTable.timeControl.initialMs,
              activeTable.timeControl.incrementMs,
              t
            )}
          </span>
        </div>
        <div className="text-[11px] text-[#665C52] flex flex-wrap items-center justify-between gap-1.5 tabular-nums mt-1">
          <div className="flex flex-wrap items-center gap-x-1.5 min-w-0">
            <span>{activeTable.rated ? t.common.rated : t.common.casual}</span>
            <span aria-hidden="true">·</span>
            <span>
              {activeRole === 'spectator'
                ? t.match.spectating
                : playerColor === 'w'
                  ? t.match.playingWhite
                  : t.match.playingBlack}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {activeTable.allowSpectators
                ? `${activeTable.spectatorCount} ${t.common.watching}`
                : t.modal.watchClosed}
            </span>
          </div>
          {activeRole === 'player' && activeTable.status === 'active' && onToggleTableSpectators && (
            <button
              type="button"
              onClick={() =>
                onToggleTableSpectators(activeTable.tableId, !activeTable.allowSpectators)
              }
              aria-pressed={activeTable.allowSpectators}
              title={t.modal.watchHint}
              className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                activeTable.allowSpectators
                  ? 'border-[#216342]/45 bg-[#E5F2EB] text-[#184D32] hover:bg-[#D5EBD9]'
                  : 'border-[#6D271C]/45 bg-[#F8EAE7] text-[#6D271C] hover:bg-[#F1DDD9]'
              }`}
            >
              {activeTable.allowSpectators ? (
                <Eye className="w-3 h-3 shrink-0" />
              ) : (
                <EyeOff className="w-3 h-3 shrink-0" />
              )}
              <span>
                {activeTable.allowSpectators ? t.modal.watchOpen : t.modal.watchClosed}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Context Banners */}

      {isReviewing && (
        <div className="shrink-0 rounded-lg bg-[#FEFCE8] border border-[#FDE68A] px-3 py-1.5 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#854D0E] tabular-nums">
            {t.match.reviewingPly} {activePly} / {activeTable.history.length}
          </span>
          <button
            type="button"
            onClick={() => onSetViewPly(null)}
            className="text-xs font-semibold text-[#3B7A57] hover:underline"
          >
            {t.match.jumpToLive}
          </button>
        </div>
      )}

      {activeTable.status !== 'active' && (
        <div
          className={`shrink-0 rounded-lg border p-2.5 flex flex-col gap-1.5 ${
            activeTable.status === 'checkmate'
              ? 'bg-[#FDF3F2] border-[#E7C2BC]'
              : activeTable.status === 'stalemate'
                ? 'bg-[#FEF9EC] border-[#E8D29B]'
                : 'bg-[#FAF9F6] border-[#E4E0D8]'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-bold text-[#1F1D1A] truncate">
                {endgameExplanation?.title || t.match.matchComplete}
              </span>
              {endgameExplanation?.finalMoveBadge && (
                <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-white/85 border border-[#DDD4C5] text-[#1F1A17] shrink-0">
                  {endgameExplanation.finalMoveBadge}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {endgameExplanation?.hasVisualLines && onToggleEndgameLines && (
                <button
                  type="button"
                  aria-pressed={showEndgameLines && !isReviewing}
                  onClick={onToggleEndgameLines}
                  className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap transition-colors ${
                    showEndgameLines && !isReviewing
                      ? 'bg-[#6D271C] border-[#6D271C] text-[#FBF4E4]'
                      : 'bg-white border-[#D8CEBD] text-[#3F3B35] hover:bg-[#F4F2EE]'
                  }`}
                >
                  <Route className="w-3 h-3 shrink-0" />
                  <span>{t.match.endgameLines}</span>
                </button>
              )}
              {activeRole === 'player' && (
                <button
                  type="button"
                  disabled={actionsDisabled || activeTable.rematchVotes.includes(playerId)}
                  onClick={() => onAction(activeTable.tableId, { type: 'rematch' })}
                  className="px-2 py-1 text-[11px] font-semibold text-white bg-[#3B7A57] hover:bg-[#2E6346] rounded-md flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>
                    {activeTable.rematchVotes.includes(playerId)
                      ? t.common.waiting
                      : t.common.rematch}
                  </span>
                </button>
              )}
            </div>
          </div>
          {endgameExplanation?.summary && (
            <p className="text-[11px] text-[#332B24] leading-snug">{endgameExplanation.summary}</p>
          )}
          {mySettlement && (
            <div className="text-[11px] text-[#3F3B35] tabular-nums flex flex-wrap items-center gap-x-1.5">
              <span className="font-semibold text-[#1F1D1A]">
                {mySettlement.eloAfter} Elo ({mySettlement.eloDelta >= 0 ? '+' : ''}
                {mySettlement.eloDelta})
              </span>
              <span aria-hidden="true">·</span>
              <span>{mySettlement.winRateAfter.toFixed(1)}%</span>
              {mySettlement.promoted && (
                <span className="font-semibold text-[#3B7A57]">
                  · {t.match.promotedTo} Lv.{mySettlement.levelAfter}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Paginated SAN Move History */}
      <MoveHistoryScrubber
        t={t}
        visiblePairs={visiblePairs}
        activePly={activePly}
        totalHistoryLength={activeTable.history.length}
        safeMovePage={safeMovePage}
        totalMovePages={totalMovePages}
        movesPerPage={movesPerPage}
        setMoveListNode={setMoveListNode}
        onSetViewPly={onSetViewPly}
        onSetMovePage={setMovePage}
      />

      {/* Beginner Assist Controls inside Match */}
      <BeginnerAssistBar
        inMatch
        t={t}
        activeTable={activeTable}
        activeRole={activeRole}
        playerColor={playerColor}
        showMoveGuides={showMoveGuides}
        onToggleMoveGuides={onToggleMoveGuides}
        showThreatAlerts={showThreatAlerts}
        onToggleThreatAlerts={onToggleThreatAlerts}
        onTriggerCoachHint={onTriggerCoachHint}
      />

      {/* Match Actions + Export */}
      <div className="shrink-0 -mx-3 -mb-3 sm:-mx-4 sm:-mb-4 px-3 sm:px-4 py-2 sm:py-3 bg-[#F4EDE1] border-t border-[#E0D5C3] rounded-b-2xl flex flex-col gap-1.5 sm:gap-2">
        {activeRole === 'player' && activeTable.status === 'active' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={actionsDisabled || hasPendingDrawOffer}
              onClick={() => onAction(activeTable.tableId, { type: 'offer_draw' })}
              className="flex-1 h-9 px-3 text-xs font-semibold text-[#1F1A17] bg-[#FDFBF7] hover:bg-white border border-[#D8CEBD] rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Handshake className="w-3.5 h-3.5 text-[#6D271C]" />
              <span>{t.common.draw}</span>
            </button>

            {confirmResign ? (
              <div className="flex-1 flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={actionsDisabled}
                  onClick={() => {
                    onAction(activeTable.tableId, { type: 'resign' });
                    setConfirmResign(false);
                  }}
                  className="flex-1 h-9 px-2.5 text-xs font-semibold text-white bg-[#B83A32] hover:bg-[#992E27] rounded-lg whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t.common.confirmResign}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResign(false)}
                  className="h-9 px-2.5 text-xs font-medium text-[#5B5248] bg-[#FDFBF7] border border-[#D8CEBD] rounded-lg whitespace-nowrap"
                >
                  {t.common.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={actionsDisabled}
                onClick={() => setConfirmResign(true)}
                className="flex-1 h-9 px-3 text-xs font-semibold text-[#B83A32] bg-[#FDFBF7] hover:bg-[#FEF2F2] border border-[#DFC7C4] rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{t.common.resign}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {onReturnToPlay && (
              <button
                type="button"
                onClick={onReturnToPlay}
                className="flex-1 h-9 px-3 text-xs font-semibold text-[#FBF4E4] bg-[#6D271C] hover:bg-[#531C13] rounded-lg whitespace-nowrap transition-colors"
              >
                {activeRole === 'spectator' ? t.match.leaveWatch : t.match.returnToPlay}
              </button>
            )}
            {activeRole === 'player' && activeTable.status !== 'active' && (
              <button
                type="button"
                disabled={actionsDisabled || activeTable.rematchVotes.includes(playerId)}
                onClick={() => onAction(activeTable.tableId, { type: 'rematch' })}
                className="flex-1 h-9 px-3 text-xs font-semibold text-white bg-[#2E6F4E] hover:bg-[#23573D] rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {activeTable.rematchVotes.includes(playerId)
                    ? t.common.waiting
                    : t.common.rematch}
                </span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={handleCopyFen}
            className="py-1.5 px-2 text-[11px] font-medium text-[#3A322C] bg-[#FDFBF7] hover:bg-white border border-[#D8CEBD] rounded-lg flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Copy className="w-3 h-3" />
            <span>{t.common.copyFen}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyPgn}
            className="py-1.5 px-2 text-[11px] font-medium text-[#3A322C] bg-[#FDFBF7] hover:bg-white border border-[#D8CEBD] rounded-lg flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Copy className="w-3 h-3" />
            <span>{t.common.copyPgn}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPgn}
            className="py-1.5 px-2 text-[11px] font-medium text-[#3A322C] bg-[#FDFBF7] hover:bg-white border border-[#D8CEBD] rounded-lg flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            <span>{t.common.pgnFile}</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
