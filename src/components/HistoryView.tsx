import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Play,
  RefreshCw,
  Swords,
} from 'lucide-react';
import { TIME_CONTROLS, type MatchHistoryRecord, type PlayerProfile } from '../shared/types';
import type { ArchiveHistoryStatus } from '../services/contracts/chessBackendContract';
import {
  formatRelativeTime,
  formatTimeControlHuman,
  type TranslationDict,
} from '../i18n/translations';

interface HistoryViewProps {
  history: MatchHistoryRecord[];
  historyStatus?: ArchiveHistoryStatus;
  historyError?: string | null;
  profile?: PlayerProfile | null;
  currentPlayerId: string;
  t: TranslationDict;
  onReplayMatch: (record: MatchHistoryRecord) => void;
  onQuickPlay: () => void;
  onRetryHistory?: () => void;
}

const ITEMS_PER_PAGE = 5;

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'PL';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getStatusReason(status: MatchHistoryRecord['status'], t: TranslationDict): string {
  switch (status) {
    case 'checkmate':
      return t.match.checkmate;
    case 'timeout':
      return t.match.timeout;
    case 'resigned':
      return t.match.resigned;
    case 'stalemate':
      return t.match.stalemate;
    case 'draw_agreement':
      return t.match.drawAgreement;
    case 'draw_repetition':
      return t.match.drawRepetition;
    case 'draw_fifty_move':
      return t.match.drawFifty;
    case 'draw_insufficient':
      return t.match.drawInsufficient;
    default:
      return t.match.matchComplete;
  }
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  historyStatus = 'ready',
  historyError = null,
  profile,
  currentPlayerId,
  t,
  onReplayMatch,
  onQuickPlay,
  onRetryHistory,
}) => {
  const [page, setPage] = useState(0);
  const nowMs = Date.now();

  // Dual-layer stats: always display authoritative aggregate summary from PlayerProfile
  // instead of extrapolating lifetime totals from the recent-N paginated history slice.
  const summary = useMemo(() => {
    if (profile) {
      const wins = Math.max(0, Math.trunc(profile.wins));
      const draws = Math.max(0, Math.trunc(profile.draws));
      const losses = Math.max(0, Math.trunc(profile.losses));
      return { wins, draws, losses, total: wins + draws + losses };
    }
    return { wins: 0, draws: 0, losses: 0, total: history.length };
  }, [profile, history.length]);

  const totalPages = Math.max(1, Math.ceil(history.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const visible = history.slice(safePage * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE + ITEMS_PER_PAGE);

  return (
    <div className="w-full h-full max-w-[1040px] mx-auto bg-[#FDFBF7] border border-[#D8CEBD] rounded-2xl shadow-[0_10px_28px_rgba(30,21,19,0.08)] p-4 sm:p-5 flex flex-col justify-between gap-3 min-h-0 overflow-hidden">
      {/* Header */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2D8C7]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#1F1D1A] leading-tight">
            {t.history.title}
          </h1>
          <p className="text-xs sm:text-sm text-[#666057] mt-1">{t.history.subtitle}</p>
        </div>

        <div className="flex items-center gap-3 text-xs sm:text-sm font-semibold tabular-nums">
          <span className="text-[#2E7D52]">{summary.wins}W</span>
          <span className="text-[#666057]">{summary.draws}D</span>
          <span className="text-[#C23B33]">{summary.losses}L</span>
        </div>
      </div>

      {/* Paginated Match History List (Zero Scrollbars) */}
      <div className="flex-1 min-h-0 flex flex-col divide-y divide-[#EFECE6] overflow-hidden">
        {historyStatus === 'error' && visible.length > 0 && (
          <div
            role="alert"
            className="shrink-0 mb-2 px-3 py-2 rounded-lg bg-[#FDF2F2] border border-[#E8C5C3] flex items-center justify-between gap-2 text-xs text-[#8C2B25]"
          >
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {historyError ?? 'Unable to refresh match history from Archive.'}
              </span>
            </span>
            {onRetryHistory && (
              <button
                type="button"
                onClick={onRetryHistory}
                className="shrink-0 h-7 px-2.5 rounded-md bg-[#8C2B25] hover:bg-[#71221D] text-white font-semibold flex items-center gap-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}
        {visible.length === 0 ? (
          historyStatus === 'error' ? (
            <div
              role="alert"
              className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-2"
            >
              <div className="w-12 h-12 rounded-xl bg-[#FDF2F2] border border-[#E8C5C3] flex items-center justify-center text-[#C23B33]">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-base font-semibold text-[#1F1D1A]">History Unavailable</p>
              <p className="text-xs sm:text-sm text-[#666057] max-w-sm">
                {historyError ?? 'Unable to load match history from RandSeed Archive.'}
              </p>
              {onRetryHistory && (
                <button
                  type="button"
                  onClick={onRetryHistory}
                  className="mt-2 h-10 px-4 rounded-lg bg-[#6D271C] hover:bg-[#531C13] text-[#FBF4E4] text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-4 gap-2">
              <div className="w-12 h-12 rounded-xl bg-[#F4F2EE] border border-[#E4E0D8] flex items-center justify-center text-[#8B8276]">
                <History className="w-6 h-6" />
              </div>
              <p className="text-base font-semibold text-[#1F1D1A]">{t.history.emptyTitle}</p>
              <p className="text-xs sm:text-sm text-[#666057] max-w-sm">{t.history.emptySub}</p>
              <button
                type="button"
                onClick={onQuickPlay}
                className="mt-2 h-10 px-4 rounded-lg bg-[#3B7A57] hover:bg-[#2E6346] text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Swords className="w-4 h-4" />
                <span>{t.common.playNow}</span>
              </button>
            </div>
          )
        ) : (
          visible.map((rec) => {
            const playedWhite = rec.white.playerId === currentPlayerId;
            const myColor = playedWhite ? 'w' : 'b';
            const opponent = playedWhite ? rec.black : rec.white;
            const outcome: 'win' | 'loss' | 'draw' =
              rec.winner === null ? 'draw' : rec.winner === myColor ? 'win' : 'loss';
            const mySettlement = rec.settlement.find((s) => s.playerId === currentPlayerId) ?? null;
            const tc = TIME_CONTROLS[rec.timeControlId] ?? TIME_CONTROLS['5+0'];
            const fullMoves = Math.max(1, Math.ceil(rec.plyCount / 2));

            const modeLabel = rec.mode === 'pvp' ? t.watch.onlineRoom : t.watch.botRoom;

            return (
              <div
                key={rec.tableId}
                className="py-3 flex items-center justify-between gap-3 min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {/* Opponent Avatar: 32x32px round */}
                  <div
                    className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold shrink-0 ${
                      playedWhite
                        ? 'bg-[#2E1A16] border-[#6D271C] text-[#F5E6CC]'
                        : 'bg-[#FAF5EB] border-[#D6C2A3] text-[#1F1D1A]'
                    }`}
                  >
                    {getInitials(opponent.displayName)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-[#1F1D1A] truncate">
                        vs {opponent.displayName}
                      </span>
                      <span className="text-xs text-[#666057] tabular-nums shrink-0">
                        Lv.{opponent.level} · {opponent.elo}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#666057] mt-0.5 tabular-nums">
                      <span>{playedWhite ? t.history.asWhite : t.history.asBlack}</span>
                      <span aria-hidden="true">·</span>
                      <span>{modeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTimeControlHuman(tc.initialMs, tc.incrementMs, t)}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {fullMoves} {t.history.movesCount}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatRelativeTime(rec.playedAt, nowMs, t)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right tabular-nums">
                    <div className="flex items-center justify-end gap-1.5">
                      <span
                        className={`text-sm font-bold ${
                          outcome === 'win'
                            ? 'text-[#2E7D52]'
                            : outcome === 'loss'
                              ? 'text-[#C23B33]'
                              : 'text-[#666057]'
                        }`}
                      >
                        {outcome === 'win'
                          ? t.history.win
                          : outcome === 'loss'
                            ? t.history.loss
                            : t.history.draw}
                      </span>
                      {mySettlement ? (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-bold border ${
                            mySettlement.eloDelta > 0
                              ? 'bg-[#EAF5EE] border-[#B7DEC5] text-[#1E6B42]'
                              : mySettlement.eloDelta < 0
                                ? 'bg-[#FDF1F0] border-[#EBC5C2] text-[#B8322A]'
                                : 'bg-[#F4F1EA] border-[#DED6C8] text-[#5C5349]'
                          }`}
                        >
                          {mySettlement.eloDelta >= 0 ? '+' : ''}
                          {mySettlement.eloDelta} Elo
                        </span>
                      ) : !rec.rated ? (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F4F1EA] border border-[#DED6C8] text-[#665C52]">
                          {t.common.casual}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-[#666057] hidden sm:block mt-0.5">
                      {getStatusReason(rec.status, t)}
                      {mySettlement ? ` · ${mySettlement.eloAfter} Elo` : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onReplayMatch(rec)}
                    className="h-9 px-3 rounded-lg bg-[#6D271C] hover:bg-[#531C13] text-[#FBF4E4] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{t.history.replay}</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Footer */}
      <div className="shrink-0 pt-2.5 border-t border-[#EFECE6] flex items-center justify-between text-xs text-[#666057] tabular-nums">
        <span>
          {summary.total} {t.history.totalGames}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            aria-label={t.common.prev}
            className="h-8 px-2.5 rounded-lg border border-[#E4E0D8] flex items-center gap-1 font-medium text-[#1F1D1A] hover:bg-[#F4F2EE] disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>{t.common.prev}</span>
          </button>
          <span className="px-2 font-medium">
            {safePage + 1} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            aria-label={t.common.next}
            className="h-8 px-2.5 rounded-lg border border-[#E4E0D8] flex items-center gap-1 font-medium text-[#1F1D1A] hover:bg-[#F4F2EE] disabled:opacity-40"
          >
            <span>{t.common.next}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
