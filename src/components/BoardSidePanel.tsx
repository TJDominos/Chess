import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Edit2,
  Eye,
  EyeOff,
  Flag,
  Handshake,
  HelpCircle,
  Lightbulb,
  Plus,
  RotateCcw,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  TIME_CONTROLS,
  type BotLevel,
  type ChessActionPayload,
  type ChessColor,
  type LobbySnapshot,
  type MatchHistoryRecord,
  type OnlinePlayerSummary,
  type PlayerProfile,
  type RoomTableSnapshot,
  type SidePreference,
  type TimeControlId,
} from '../shared/types';
import { DEFAULT_STARTING_ELO, isChallengeLevelAllowed } from '../shared/league';
import {
  formatRelativeTime,
  formatTimeControlHuman,
  type Locale,
  type TranslationDict,
} from '../i18n/translations';
import { buildPgn, buildPgnFromHistory } from '../shared/chessEngine';
import { ChessPieceSvg } from './ChessPieceSvg';
import type { ModalMode } from './ChallengeModal';

export type NavSection = 'play' | 'ranks' | 'history';

interface BoardSidePanelProps {
  nav: NavSection;
  locale: Locale;
  t: TranslationDict;
  profile: PlayerProfile | null;
  playerId: string;
  lobby: LobbySnapshot;
  activeTable: RoomTableSnapshot | null;
  activeRole: 'player' | 'spectator';
  viewPly: number | null;
  onSetViewPly: (ply: number | null) => void;
  showMoveGuides: boolean;
  onToggleMoveGuides: () => void;
  showThreatAlerts: boolean;
  onToggleThreatAlerts: () => void;
  onTriggerCoachHint: () => void;
  onUpdateName: (name: string) => void;
  onOpenModal: (mode: ModalMode) => void;
  onChallengeOnlinePlayer: (target: OnlinePlayerSummary) => void;
  onAcceptChallenge: (challengeId: string) => void;
  onCancelChallenge: (challengeId: string) => void;
  onDeclineChallenge: (challengeId: string) => void;
  onOpenBotTable: (opts: {
    botLevel: BotLevel;
    timeControlId: TimeControlId;
    sidePreference: SidePreference;
    rated: boolean;
  }) => void;
  onWatchTable: (tableId: string) => void;
  onToggleTableSpectators?: (tableId: string, allowSpectators: boolean) => void;
  actionsDisabled?: boolean;
  onAction: (tableId: string, action: ChessActionPayload) => void;
  onNavigateRanks: () => void;
  onToast: (message: string) => void;
  // Active match exit (since bottom bar is removed)
  onReturnToPlay?: () => void;
  // History Replay mode props
  replayRecord?: MatchHistoryRecord | null;
  replayPly?: number;
  onSetReplayPly?: (ply: number) => void;
  onExitReplay?: () => void;
}

const MOVE_ROW_PITCH_PX = 28; // h-6.5 (26px) row + 2px gap
const MATCHES_PER_PAGE = 4;
const CHALLENGES_PER_PAGE = 5;
const ONLINE_PER_PAGE = 6;

function getLocalizedMatchStatus(table: RoomTableSnapshot, t: TranslationDict): string {
  switch (table.status) {
    case 'active':
      return table.turn === 'w' ? t.match.whiteToMove : t.match.blackToMove;
    case 'checkmate':
      return `${t.match.checkmate} · ${table.winner === 'w' ? t.match.whiteWins : t.match.blackWins}`;
    case 'timeout':
      return `${t.match.timeout} · ${table.winner === 'w' ? t.match.whiteWins : t.match.blackWins}`;
    case 'resigned':
      return `${t.match.resigned} · ${table.winner === 'w' ? t.match.whiteWins : t.match.blackWins}`;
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
  }
}

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'PL';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

/**
 * Copies text reliably inside both top-level pages and restricted iframes.
 * Tries the async Clipboard API first, then falls back to an offscreen textarea + execCommand('copy').
 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback (common inside cross-origin iframes)
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(ta);
    return copied;
  } catch {
    return false;
  }
}

export const BoardSidePanel: React.FC<BoardSidePanelProps> = ({
  nav,
  locale,
  t,
  profile,
  playerId,
  lobby,
  activeTable,
  activeRole,
  viewPly,
  onSetViewPly,
  showMoveGuides,
  onToggleMoveGuides,
  showThreatAlerts,
  onToggleThreatAlerts,
  onTriggerCoachHint,
  onUpdateName,
  onOpenModal,
  onChallengeOnlinePlayer,
  onAcceptChallenge,
  onCancelChallenge,
  onDeclineChallenge,
  onOpenBotTable,
  onWatchTable,
  onToggleTableSpectators,
  actionsDisabled = false,
  onAction,
  onNavigateRanks,
  onToast,
  onReturnToPlay,
  replayRecord = null,
  replayPly = 0,
  onSetReplayPly,
  onExitReplay,
}) => {
  const [showStatsLegend, setShowStatsLegend] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [confirmResign, setConfirmResign] = useState(false);
  const [lobbyTab, setLobbyTab] = useState<'challenges' | 'matches' | 'online'>('challenges');
  const [selectedOnlineId, setSelectedOnlineId] = useState<string | null>(null);
  const [challengePage, setChallengePage] = useState(0);
  const [matchesPage, setMatchesPage] = useState(0);
  const [onlinePage, setOnlinePage] = useState(0);
  const [movePage, setMovePage] = useState(0);
  const [replayMovePage, setReplayMovePage] = useState(0);
  const [moveListNode, setMoveListNode] = useState<HTMLDivElement | null>(null);
  const [movesPerPage, setMovesPerPage] = useState(10);
  const [relativeNow, setRelativeNow] = useState(() => Date.now());

  // Dynamically fit Move History rows to the exact available panel height (zero scrollbars)
  useEffect(() => {
    if (!moveListNode) return;
    const measure = (height: number) => {
      if (height <= 0) return;
      const next = Math.max(2, Math.floor((height + 2) / MOVE_ROW_PITCH_PX));
      setMovesPerPage((prev) => (prev === next ? prev : next));
    };
    measure(moveListNode.clientHeight);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        measure(entry.contentRect.height);
      }
    });
    observer.observe(moveListNode);
    return () => observer.disconnect();
  }, [moveListNode]);

  useEffect(() => {
    setConfirmResign(false);
  }, [activeTable?.tableId, activeTable?.status]);

  // Refresh relative timestamps ("Just now", "2m ago") every 20s
  useEffect(() => {
    const id = window.setInterval(() => setRelativeNow(Date.now()), 20_000);
    return () => window.clearInterval(id);
  }, []);

  const playerColor: ChessColor | null = activeTable
    ? activeTable.seats.w.playerId === playerId
      ? 'w'
      : activeTable.seats.b.playerId === playerId
        ? 'b'
        : null
    : null;

  const movePairs = useMemo(() => {
    if (!activeTable) return [];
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
  }, [activeTable]);

  const totalMovePages = Math.max(1, Math.ceil(movePairs.length / movesPerPage));

  useEffect(() => {
    if (viewPly === null) {
      setMovePage(Math.max(0, totalMovePages - 1));
    } else {
      setMovePage(Math.floor(Math.max(0, viewPly - 1) / (movesPerPage * 2)));
    }
  }, [totalMovePages, viewPly, movesPerPage]);

  useEffect(() => {
    if (replayRecord) {
      const targetPage = Math.floor(Math.max(0, replayPly - 1) / (movesPerPage * 2));
      setReplayMovePage(targetPage);
    }
  }, [replayRecord?.tableId, replayPly, movesPerPage]);

  const startEditName = () => {
    setDraftName(profile?.displayName ?? '');
    setEditingName(true);
  };

  const commitName = () => {
    if (draftName.trim()) {
      onUpdateName(draftName.trim());
    }
    setEditingName(false);
  };

  const renderPlayerHeader = () => {
    const level = profile?.level ?? 0;
    const tierTitle = t.tiers[level] ?? profile?.title ?? 'Beginner';
    const totalGames = profile ? profile.wins + profile.draws + profile.losses : 0;
    const displayName = profile?.displayName ?? t.common.connecting;

    return (
      <div className="shrink-0 -mx-4 -mt-4 px-4 pt-4 pb-3.5 bg-[#F4EDE1] border-b border-[#E0D5C3] rounded-t-2xl flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Player Avatar: 32x32px round */}
            <div className="w-8 h-8 rounded-full bg-[#2A1713] border border-[#C89F3C] flex items-center justify-center text-xs font-bold text-[#FBF4E4] shrink-0 shadow-xs">
              {getInitials(displayName)}
            </div>
            <div className="min-w-0 flex-1">
              {editingName ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        commitName();
                      } else if (e.key === 'Escape') {
                        setEditingName(false);
                      }
                    }}
                    maxLength={24}
                    autoFocus
                    className="text-sm font-semibold text-[#1F1A17] bg-[#FDFBF7] border border-[#C89F3C] rounded px-2 py-1 w-32 focus:outline-none focus:border-[#6D271C]"
                  />
                  <button
                    type="button"
                    onClick={commitName}
                    aria-label="Save name"
                    className="w-6 h-6 rounded bg-[#2E6F4E] text-white flex items-center justify-center"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingName(false)}
                    aria-label={t.common.cancel}
                    className="w-6 h-6 rounded bg-[#FDFBF7] border border-[#D8CEBD] text-[#665C52] flex items-center justify-center"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base font-bold text-[#1F1A17] leading-snug truncate">
                    {displayName}
                  </span>
                  <button
                    type="button"
                    onClick={startEditName}
                    aria-label="Edit player name"
                    className="text-[#786D62] hover:text-[#1F1A17] p-0.5 rounded shrink-0"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-1.5 text-xs text-[#5B5248] tabular-nums mt-1.5 leading-snug">
                <span className="truncate">
                  Lv.{level} {tierTitle} · {profile?.elo ?? DEFAULT_STARTING_ELO} Elo ·{' '}
                  {totalGames > 0 ? `${profile!.winRate.toFixed(0)}%` : '0%'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowStatsLegend((prev) => !prev)}
                  title={t.playPanel.statsHelpTitle}
                  aria-label={t.playPanel.statsHelpTitle}
                  className="text-[#6D271C] hover:text-[#531C13] p-0.5 rounded shrink-0"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <span className="text-xs font-bold text-[#2E6F4E] tabular-nums shrink-0 mt-0.5">
            {profile?.progressPct ?? 0}%
          </span>
        </div>

        <div className="h-1.5 w-full rounded-full bg-[#E3D8C6] overflow-hidden">
          <div
            className="h-full bg-[#2E6F4E] transition-all duration-200"
            style={{ width: `${profile?.progressPct ?? 0}%` }}
          />
        </div>

        {showStatsLegend && (
          <div className="rounded-lg bg-[#FDFBF7] border border-[#D8CEBD] p-2.5 text-[11px] text-[#3F3832] flex flex-col gap-1.5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#1F1A17]">{t.playPanel.statsHelpTitle}</span>
              <button
                type="button"
                onClick={() => setShowStatsLegend(false)}
                aria-label={t.common.cancel}
                className="text-[#665C52] hover:text-[#1F1A17]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <p className="leading-relaxed text-[#665C52]">{t.playPanel.statsHelpBody}</p>
            <button
              type="button"
              onClick={() => {
                setShowStatsLegend(false);
                onNavigateRanks();
              }}
              className="self-start text-xs font-semibold text-[#6D271C] hover:underline"
            >
              {t.playPanel.viewRankRules} →
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderBeginnerAssistBar = (inMatch: boolean) => {
    const isRatedPvp =
      inMatch && activeTable !== null && activeTable.mode === 'pvp' && activeTable.rated;
    const canHint =
      inMatch &&
      activeTable !== null &&
      activeRole === 'player' &&
      activeTable.status === 'active' &&
      !isRatedPvp &&
      playerColor !== null &&
      activeTable.turn === playerColor;

    return (
      <div
        className={`shrink-0 flex flex-col gap-1.5 ${
          inMatch
            ? 'pt-2 border-t border-[#E6DDD0]'
            : '-mx-4 -mb-4 px-4 py-3 bg-[#F4EDE1] border-t border-[#E0D5C3] rounded-b-2xl'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#3A322C]">{t.assist.title}</span>
          {inMatch && (
            <button
              type="button"
              disabled={!canHint}
              onClick={onTriggerCoachHint}
              title={isRatedPvp ? t.assist.hintDisabledRatedPvp : t.assist.coachHint}
              className="text-xs font-semibold text-[#2E6F4E] hover:underline disabled:opacity-40 disabled:no-underline flex items-center gap-1 whitespace-nowrap"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>{t.assist.coachHint}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleMoveGuides}
            title={t.assist.moveGuidesTip}
            aria-pressed={showMoveGuides}
            className={`py-1.5 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors ${
              showMoveGuides
                ? 'border-[#2E6F4E] bg-[#2E6F4E]/12 text-[#1F1A17]'
                : 'border-[#D8CEBD] bg-[#FDFBF7] text-[#665C52]'
            }`}
          >
            <span className="truncate">{t.assist.moveGuides}</span>
            <span
              className={`text-[11px] font-bold ml-1 ${
                showMoveGuides ? 'text-[#2E6F4E]' : 'text-[#8C8176]'
              }`}
            >
              {showMoveGuides ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleThreatAlerts}
            title={t.assist.threatAlertsTip}
            aria-pressed={showThreatAlerts}
            className={`py-1.5 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-between transition-colors ${
              showThreatAlerts
                ? 'border-[#B83A32]/70 bg-[#B83A32]/10 text-[#1F1A17]'
                : 'border-[#D8CEBD] bg-[#FDFBF7] text-[#665C52]'
            }`}
          >
            <span className="truncate">{t.assist.threatAlerts}</span>
            <span
              className={`text-[11px] font-bold ml-1 ${
                showThreatAlerts ? 'text-[#B83A32]' : 'text-[#8C8176]'
              }`}
            >
              {showThreatAlerts ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </div>
    );
  };

  // =========================================================================
  // HISTORY REPLAY PANEL
  // =========================================================================
  if (nav === 'history' && replayRecord) {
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
    const mySettlement =
      replayRecord.settlement.find((s) => s.playerId === playerId) ?? null;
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
  }

  // =========================================================================
  // ACTIVE ROOM TABLE / SPECTATING PANEL
  // =========================================================================
  if (activeTable && nav === 'play') {
    const activePly = viewPly ?? activeTable.history.length;
    const isReviewing = viewPly !== null && viewPly < activeTable.history.length;
    const safeMovePage = Math.min(movePage, totalMovePages - 1);
    const visiblePairs = movePairs.slice(
      safeMovePage * movesPerPage,
      safeMovePage * movesPerPage + movesPerPage
    );

    const incomingDrawOffer =
      activeRole === 'player' &&
      activeTable.status === 'active' &&
      playerColor !== null &&
      activeTable.drawOfferBy !== null &&
      activeTable.drawOfferBy !== playerColor;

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
        {incomingDrawOffer && (
          <div className="shrink-0 rounded-lg bg-[#FAF9F6] border border-[#E4E0D8] p-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#1F1D1A]">
              {t.match.opponentOfferedDraw}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={actionsDisabled}
                onClick={() => onAction(activeTable.tableId, { type: 'accept_draw' })}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-[#3B7A57] rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t.common.accept}
              </button>
              <button
                type="button"
                disabled={actionsDisabled}
                onClick={() => onAction(activeTable.tableId, { type: 'decline_draw' })}
                className="px-2.5 py-1 text-xs font-medium text-[#3F3B35] bg-white border border-[#E4E0D8] rounded-md disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t.common.decline}
              </button>
            </div>
          </div>
        )}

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
          <div className="shrink-0 rounded-lg bg-[#FAF9F6] border border-[#E4E0D8] p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1F1D1A]">{t.match.matchComplete}</span>
              {activeRole === 'player' && (
                <button
                  type="button"
                  disabled={actionsDisabled || activeTable.rematchVotes.includes(playerId)}
                  onClick={() => onAction(activeTable.tableId, { type: 'rematch' })}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-[#3B7A57] hover:bg-[#2E6346] rounded-md flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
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

          {/* Scrubbing + Page Buttons */}
          <div className="shrink-0 pt-2 mt-1 border-t border-[#EFECE6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={activePly === 0}
                onClick={() => {
                  onSetViewPly(0);
                  setMovePage(0);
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
                  setMovePage(Math.floor(Math.max(0, next - 1) / (movesPerPage * 2)));
                }}
                aria-label="Previous move"
                className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activePly >= activeTable.history.length}
                onClick={() => {
                  const next = Math.min(activeTable.history.length, activePly + 1);
                  onSetViewPly(next === activeTable.history.length ? null : next);
                  setMovePage(Math.floor(Math.max(0, next - 1) / (movesPerPage * 2)));
                }}
                aria-label="Next move"
                className="w-7 h-7 rounded-md border border-[#E4E0D8] flex items-center justify-center text-[#3F3B35] hover:bg-[#F4F2EE] disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activePly >= activeTable.history.length}
                onClick={() => {
                  onSetViewPly(null);
                  setMovePage(Math.max(0, totalMovePages - 1));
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
                onClick={() => setMovePage((p) => Math.max(0, p - 1))}
                className="px-2 py-1 text-[11px] font-medium text-[#3F3B35] border border-[#E4E0D8] rounded-md disabled:opacity-40 hover:bg-[#F4F2EE]"
              >
                {t.common.prev}
              </button>
              <button
                type="button"
                disabled={safeMovePage >= totalMovePages - 1}
                onClick={() => setMovePage((p) => Math.min(totalMovePages - 1, p + 1))}
                className="px-2 py-1 text-[11px] font-medium text-[#3F3B35] border border-[#E4E0D8] rounded-md disabled:opacity-40 hover:bg-[#F4F2EE]"
              >
                {t.common.next}
              </button>
            </div>
          </div>
        </div>

        {/* Beginner Assist Controls inside Match */}
        {renderBeginnerAssistBar(true)}

        {/* Match Actions + Export & Randseed Agent Bridge */}
        <div className="shrink-0 -mx-3 -mb-3 sm:-mx-4 sm:-mb-4 px-3 sm:px-4 py-2 sm:py-3 bg-[#F4EDE1] border-t border-[#E0D5C3] rounded-b-2xl flex flex-col gap-1.5 sm:gap-2">
          {/* In-Match Draw / Resign or Post-Match Return / Rematch */}
          {activeRole === 'player' && activeTable.status === 'active' ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={actionsDisabled}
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
  }

  // =========================================================================
  // PLAY = UNIFIED LOBBY (3-Tab Switcher: Challenges | Matches | Online)
  // =========================================================================
  const myLevel = profile?.level ?? 0;

  // Show open challenges + direct challenges sent by or addressed to the current player
  const relevantChallenges = lobby.challenges.filter(
    (ch) => !ch.targetPlayerId || ch.targetPlayerId === playerId || ch.creatorId === playerId
  );

  const chTotalPages = Math.max(1, Math.ceil(relevantChallenges.length / CHALLENGES_PER_PAGE));
  const safeChPage = Math.min(challengePage, chTotalPages - 1);
  const visibleChallenges = relevantChallenges.slice(
    safeChPage * CHALLENGES_PER_PAGE,
    safeChPage * CHALLENGES_PER_PAGE + CHALLENGES_PER_PAGE
  );

  // Live open matches (User vs User, User vs Bot, Exhibition)
  const matchesTotalPages = Math.max(1, Math.ceil(lobby.liveTables.length / MATCHES_PER_PAGE));
  const safeMatchesPage = Math.min(matchesPage, matchesTotalPages - 1);
  const visibleMatches = lobby.liveTables.slice(
    safeMatchesPage * MATCHES_PER_PAGE,
    safeMatchesPage * MATCHES_PER_PAGE + MATCHES_PER_PAGE
  );

  // Online players list: current player ALWAYS pinned first, others sorted by latest connectedAt first
  const rawOnline = lobby.onlinePlayers ?? [];
  const selfOnline =
    rawOnline.find((p) => p.playerId === playerId) ??
    (profile
      ? {
          playerId: profile.playerId,
          displayName: profile.displayName,
          elo: profile.elo,
          level: profile.level,
          titleCode: profile.titleCode,
          wins: profile.wins,
          draws: profile.draws,
          losses: profile.losses,
          winRate: profile.winRate,
          seasonScore: profile.seasonScore,
          connectedAt: relativeNow,
          inMatch: false,
        }
      : null);

  const otherOnline = rawOnline
    .filter((p) => p.playerId !== playerId)
    .sort((a, b) => b.connectedAt - a.connectedAt);

  const sortedOnlinePlayers = selfOnline ? [selfOnline, ...otherOnline] : otherOnline;

  const onlineTotalPages = Math.max(1, Math.ceil(sortedOnlinePlayers.length / ONLINE_PER_PAGE));
  const safeOnlinePage = Math.min(onlinePage, onlineTotalPages - 1);
  const visibleOnlinePlayers = sortedOnlinePlayers.slice(
    safeOnlinePage * ONLINE_PER_PAGE,
    safeOnlinePage * ONLINE_PER_PAGE + ONLINE_PER_PAGE
  );

  return (
    <aside className="w-full h-full bg-[#FDFBF7] border border-[#D8CEBD] rounded-2xl shadow-[0_10px_28px_rgba(30,21,19,0.08)] p-4 flex flex-col justify-between gap-2.5 min-h-0 overflow-hidden">
      {renderPlayerHeader()}

      {/* 3-Tab Switcher: Challenges | Matches | Online */}
      <div
        className="shrink-0 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EFE6D8] border border-[#DFD4C2]"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={lobbyTab === 'challenges'}
          onClick={() => setLobbyTab('challenges')}
          className={`h-8 px-1 sm:px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-0.5 sm:gap-1 transition-colors whitespace-nowrap min-w-0 ${
            lobbyTab === 'challenges'
              ? 'bg-[#FDFBF7] text-[#1F1A17] shadow-xs border border-[#D8CEBD]'
              : 'text-[#665C52] hover:text-[#1F1A17] border border-transparent'
          }`}
        >
          <span className="truncate">{t.playPanel.openChallengesTitle}</span>
          <span
            className={`text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
              lobbyTab === 'challenges' ? 'text-[#6D271C]' : 'text-[#8C8176]'
            }`}
          >
            ({relevantChallenges.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={lobbyTab === 'matches'}
          onClick={() => setLobbyTab('matches')}
          className={`h-8 px-1 sm:px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-0.5 sm:gap-1 transition-colors whitespace-nowrap min-w-0 ${
            lobbyTab === 'matches'
              ? 'bg-[#FDFBF7] text-[#1F1A17] shadow-xs border border-[#D8CEBD]'
              : 'text-[#665C52] hover:text-[#1F1A17] border border-transparent'
          }`}
        >
          <span className="truncate">{t.playPanel.matchesTab}</span>
          <span
            className={`text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
              lobbyTab === 'matches' ? 'text-[#6D271C]' : 'text-[#8C8176]'
            }`}
          >
            ({lobby.liveTables.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={lobbyTab === 'online'}
          onClick={() => setLobbyTab('online')}
          className={`h-8 px-1 sm:px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-0.5 sm:gap-1 transition-colors whitespace-nowrap min-w-0 ${
            lobbyTab === 'online'
              ? 'bg-[#FDFBF7] text-[#1F1A17] shadow-xs border border-[#D8CEBD]'
              : 'text-[#665C52] hover:text-[#1F1A17] border border-transparent'
          }`}
        >
          <span className="truncate">{t.playPanel.onlineTab}</span>
          <span
            className={`text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
              lobbyTab === 'online' ? 'text-[#2E6F4E]' : 'text-[#8C8176]'
            }`}
          >
            ({sortedOnlinePlayers.length})
          </span>
        </button>
      </div>

      {/* Active Tab Content */}
      {lobbyTab === 'challenges' ? (
        <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-2 mb-1.5">
            <p className="text-[11px] text-[#665C52] truncate min-w-0">
              {t.playPanel.openChallengesSub}
            </p>
            <button
              type="button"
              onClick={() => onOpenModal('challenge')}
              className="px-2.5 py-1.5 rounded-lg border border-[#1A1614] bg-[#1A1614] hover:bg-[#2F2825] text-xs font-semibold text-[#FBF4E4] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.playPanel.postCustom}</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col divide-y divide-[#EAE0D0] overflow-hidden">
            {visibleChallenges.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-3 rounded-xl border border-dashed border-[#D8CEBD] bg-[#F4EDE1]/55">
                <Swords className="w-5 h-5 text-[#8C7E71] mb-1.5" />
                <p className="text-xs font-semibold text-[#1F1A17]">
                  {t.playPanel.noChallengesTitle}
                </p>
                <p className="text-[11px] text-[#665C52] mt-0.5 max-w-[260px]">
                  {t.playPanel.noChallengesSub}
                </p>
              </div>
            ) : (
              visibleChallenges.map((ch) => {
                const tc = TIME_CONTROLS[ch.timeControlId];
                const isMine = ch.creatorId === playerId;
                const isDirectToMe = ch.targetPlayerId === playerId;
                const postedAgo = formatRelativeTime(ch.createdAt, relativeNow, t);
                const totalGames = ch.creatorWins + ch.creatorDraws + ch.creatorLosses;
                const canAcceptOpen =
                  isDirectToMe || isChallengeLevelAllowed(myLevel, ch.creatorLevel);

                return (
                  <div
                    key={ch.challengeId}
                    className={`py-2 px-1.5 flex items-center justify-between gap-2 min-w-0 rounded-lg ${
                      isDirectToMe ? 'bg-[#FAF3E6]' : ''
                    }`}
                  >
                    {/* Challenger Avatar: 32x32px round */}
                    <div
                      className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold shrink-0 ${
                        isDirectToMe
                          ? 'bg-[#6D271C] border-[#C89F3C] text-[#FBF4E4]'
                          : 'bg-[#F4EDE1] border-[#D4C3A3] text-[#1F1A17]'
                      }`}
                    >
                      {getInitials(ch.creatorName)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[#1F1A17] truncate">
                          {ch.creatorName}
                        </span>
                        {isDirectToMe ? (
                          <span className="text-[10px] font-bold text-[#6D271C] shrink-0">
                            · {t.playPanel.directForYou}
                          </span>
                        ) : isMine && ch.targetPlayerName ? (
                          <span className="text-[10px] font-semibold text-[#6D271C] truncate">
                            · {t.playPanel.directToPrefix} {ch.targetPlayerName}
                          </span>
                        ) : (
                          <span
                            className={`text-[10px] font-semibold shrink-0 ${
                              ch.creatorOnline ? 'text-[#2E6F4E]' : 'text-[#9B8F83]'
                            }`}
                          >
                            {ch.creatorOnline ? t.common.online : t.common.offline}
                          </span>
                        )}
                        <span className="text-[10px] text-[#8E8275] tabular-nums shrink-0 flex items-center gap-0.5">
                          · <Clock className="w-2.5 h-2.5 inline" /> {postedAgo}
                        </span>
                      </div>

                      <div className="text-[11px] text-[#665C52] tabular-nums truncate mt-0.5">
                        Lv.{ch.creatorLevel} · {ch.creatorElo} Elo ·{' '}
                        {totalGames > 0
                          ? `${ch.creatorWinRate.toFixed(0)}% (${ch.creatorWins}W-${ch.creatorDraws}D-${ch.creatorLosses}L)`
                          : '0W-0D-0L'}
                      </div>

                      <div className="text-[11px] text-[#3A322C] font-medium tabular-nums truncate">
                        <span>{formatTimeControlHuman(tc.initialMs, tc.incrementMs, t)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{t.categories[tc.category]}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{ch.rated ? t.common.rated : t.common.casual}</span>
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            ch.allowSpectators ? 'text-[#216342]' : 'text-[#6D271C]'
                          }
                        >
                          {ch.allowSpectators ? t.modal.watchOpen : t.modal.watchClosed}
                        </span>
                      </div>
                    </div>

                    {isMine ? (
                      <button
                        type="button"
                        onClick={() => onCancelChallenge(ch.challengeId)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#3A322C] bg-[#F4EDE1] border border-[#D8CEBD] rounded-lg whitespace-nowrap shrink-0"
                      >
                        {t.common.cancel}
                      </button>
                    ) : isDirectToMe ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onAcceptChallenge(ch.challengeId)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#2E6F4E] hover:bg-[#23573D] rounded-lg whitespace-nowrap transition-colors"
                        >
                          {t.common.accept}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeclineChallenge(ch.challengeId)}
                          aria-label={t.common.decline}
                          className="w-7 h-7 rounded-lg border border-[#D8CEBD] bg-[#FDFBF7] hover:bg-[#F4EDE1] text-[#665C52] flex items-center justify-center shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : canAcceptOpen ? (
                      <button
                        type="button"
                        onClick={() => onAcceptChallenge(ch.challengeId)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#2E6F4E] hover:bg-[#23573D] rounded-lg whitespace-nowrap shrink-0 transition-colors"
                      >
                        {t.common.joinMatch}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToast(t.playPanel.levelRuleToast)}
                        title={t.playPanel.levelRuleToast}
                        className="px-2 py-1.5 text-[11px] font-medium text-[#8E8275] bg-[#F4EDE1]/70 border border-[#E0D5C3] rounded-lg whitespace-nowrap shrink-0"
                      >
                        {t.playPanel.levelRuleShort}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {chTotalPages > 1 && (
            <div className="shrink-0 pt-2 border-t border-[#E6DDD0] flex items-center justify-between text-[11px] text-[#665C52] tabular-nums">
              <span>
                {safeChPage + 1} / {chTotalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeChPage === 0}
                  onClick={() => setChallengePage((p) => Math.max(0, p - 1))}
                  className="w-6 h-6 rounded border border-[#D8CEBD] bg-[#FDFBF7] flex items-center justify-center disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeChPage >= chTotalPages - 1}
                  onClick={() => setChallengePage((p) => Math.min(chTotalPages - 1, p + 1))}
                  className="w-6 h-6 rounded border border-[#D8CEBD] bg-[#FDFBF7] flex items-center justify-center disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : lobbyTab === 'matches' ? (
        <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-2 mb-1.5">
            <p className="text-[11px] text-[#665C52] truncate min-w-0">
              {t.playPanel.matchesSub}
            </p>
            <span className="text-[11px] font-semibold text-[#665C52] tabular-nums whitespace-nowrap shrink-0">
              {lobby.liveTables.length} {t.watch.liveTablesCount}
            </span>
          </div>

          <div className="flex-1 min-h-0 flex flex-col divide-y divide-[#EAE0D0] overflow-hidden">
            {visibleMatches.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-3 rounded-xl border border-dashed border-[#D8CEBD] bg-[#F4EDE1]/55">
                <Eye className="w-5 h-5 text-[#8C7E71] mb-1.5" />
                <p className="text-xs font-semibold text-[#1F1A17]">
                  {t.playPanel.noMatchesTitle}
                </p>
                <p className="text-[11px] text-[#665C52] mt-0.5 max-w-[260px]">
                  {t.playPanel.noMatchesSub}
                </p>
              </div>
            ) : (
              visibleMatches.map((tbl) => {
                const tc = TIME_CONTROLS[tbl.timeControlId];
                const moveNum = Math.max(1, Math.ceil(tbl.plyCount / 2));

                return (
                  <div
                    key={tbl.tableId}
                    className="py-2 px-1.5 flex items-center justify-between gap-2.5 min-w-0 rounded-lg hover:bg-[#F4EDE1]/50 transition-colors"
                  >
                    {/* Two-Line Player Pairing (White on Line 1, Black on Line 2, both clearly visible) */}
                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-2 min-w-0 leading-snug">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 inline-block shrink-0"
                            title={t.common.white}
                          >
                            <ChessPieceSvg type="k" color="w" />
                          </span>
                          <span className="text-xs font-semibold text-[#1F1A17] truncate">
                            {tbl.white.displayName}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#665C52] tabular-nums shrink-0">
                          {tbl.white.elo}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 min-w-0 leading-snug">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 inline-block shrink-0"
                            title={t.common.black}
                          >
                            <ChessPieceSvg type="k" color="b" />
                          </span>
                          <span className="text-xs font-semibold text-[#1F1A17] truncate">
                            {tbl.black.displayName}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#665C52] tabular-nums shrink-0">
                          {tbl.black.elo}
                        </span>
                      </div>

                      <div className="text-[11px] text-[#665C52] tabular-nums mt-0.5 truncate">
                        <span>{formatTimeControlHuman(tc.initialMs, tc.incrementMs, t)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{t.categories[tc.category]}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{tbl.rated ? t.common.rated : t.common.casual}</span>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {t.watch.moveLabel} {moveNum}
                        </span>
                        {tbl.spectatorCount > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>
                              {tbl.spectatorCount} {t.common.watching}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onWatchTable(tbl.tableId)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#2E6F4E] hover:bg-[#23573D] rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.common.watch}</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {matchesTotalPages > 1 && (
            <div className="shrink-0 pt-2 border-t border-[#E6DDD0] flex items-center justify-between text-[11px] text-[#665C52] tabular-nums">
              <span>
                {safeMatchesPage + 1} / {matchesTotalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeMatchesPage === 0}
                  onClick={() => setMatchesPage((p) => Math.max(0, p - 1))}
                  aria-label={t.common.prev}
                  className="w-6 h-6 rounded border border-[#D8CEBD] bg-[#FDFBF7] flex items-center justify-center disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeMatchesPage >= matchesTotalPages - 1}
                  onClick={() => setMatchesPage((p) => Math.min(matchesTotalPages - 1, p + 1))}
                  aria-label={t.common.next}
                  className="w-6 h-6 rounded border border-[#D8CEBD] bg-[#FDFBF7] flex items-center justify-center disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
          <div className="shrink-0 flex items-center justify-between gap-2 mb-1.5">
            <p className="text-[11px] text-[#665C52] truncate min-w-0">
              {t.playPanel.onlineSub}
            </p>
            <button
              type="button"
              onClick={() => onOpenModal('challenge')}
              className="px-2.5 py-1.5 rounded-lg border border-[#1A1614] bg-[#1A1614] hover:bg-[#2F2825] text-xs font-semibold text-[#FBF4E4] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.playPanel.postCustom}</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col divide-y divide-[#EAE0D0] overflow-hidden">
            {visibleOnlinePlayers.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-3 rounded-xl border border-dashed border-[#D8CEBD] bg-[#F4EDE1]/55">
                <Users className="w-5 h-5 text-[#8C7E71] mb-1.5" />
                <p className="text-xs font-semibold text-[#1F1A17]">{t.playPanel.noOnlineTitle}</p>
              </div>
            ) : (
              visibleOnlinePlayers.map((u) => {
                const isMe = u.playerId === playerId;
                const isSelected = !isMe && selectedOnlineId === u.playerId;
                const levelEligible = isChallengeLevelAllowed(myLevel, u.level);
                const canDirectChallenge = !isMe && !u.inMatch && levelEligible;
                const onlineAgo = formatRelativeTime(u.connectedAt, relativeNow, t);
                const totalGames = u.wins + u.draws + u.losses;

                return (
                  <div
                    key={u.playerId}
                    role={!isMe ? 'button' : undefined}
                    tabIndex={!isMe ? 0 : undefined}
                    onClick={() => {
                      if (isMe) return;
                      setSelectedOnlineId((prev) => (prev === u.playerId ? null : u.playerId));
                    }}
                    onKeyDown={(e) => {
                      if (isMe) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedOnlineId((prev) => (prev === u.playerId ? null : u.playerId));
                      }
                    }}
                    className={`py-2 px-1.5 flex items-center justify-between gap-2 min-w-0 rounded-lg transition-colors ${
                      isMe
                        ? 'bg-[#FAF3E6]'
                        : isSelected
                          ? 'bg-[#F4EDE1] ring-1 ring-[#6D271C]/35 cursor-pointer'
                          : 'hover:bg-[#F4EDE1]/60 cursor-pointer'
                    }`}
                  >
                    {/* Player Avatar: 32x32px round with live online status dot */}
                    <div className="relative shrink-0">
                      <div
                        className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold ${
                          isMe
                            ? 'bg-[#2A1713] border-[#C89F3C] text-[#FBF4E4]'
                            : 'bg-[#F4EDE1] border-[#D4C3A3] text-[#1F1A17]'
                        }`}
                      >
                        {getInitials(u.displayName)}
                      </div>
                      <span
                        className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#2E6F4E] ring-2 ring-[#FDFBF7]"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[#1F1A17] truncate">
                          {u.displayName}
                        </span>
                        {isMe && (
                          <span className="text-[10px] font-bold text-[#6D271C] shrink-0">
                            ({t.common.you})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#665C52] tabular-nums truncate mt-0.5">
                        Lv.{u.level} · {u.elo} Elo ·{' '}
                        {totalGames > 0
                          ? `${u.winRate.toFixed(0)}% (${u.wins}W-${u.draws}D-${u.losses}L)`
                          : '0W-0D-0L'}
                      </div>
                    </div>

                    {isSelected ? (
                      canDirectChallenge ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onChallengeOnlinePlayer(u);
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#2E6F4E] hover:bg-[#23573D] rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Swords className="w-3 h-3" />
                          <span>{t.playPanel.challengePlayer}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToast(u.inMatch ? t.playPanel.inMatchTag : t.playPanel.levelRuleToast);
                          }}
                          className="px-2 py-1.5 text-[11px] font-medium text-[#8E8275] bg-[#FDFBF7] border border-[#DFD4C2] rounded-lg whitespace-nowrap shrink-0"
                        >
                          {u.inMatch ? t.playPanel.inMatchTag : t.playPanel.levelRuleShort}
                        </button>
                      )
                    ) : (
                      <div className="text-right shrink-0">
                        <div
                          className={`text-[11px] font-semibold whitespace-nowrap ${
                            u.inMatch ? 'text-[#6D271C]' : 'text-[#2E6F4E]'
                          }`}
                        >
                          {u.inMatch ? t.playPanel.inMatchTag : t.playPanel.inLobbyTag}
                        </div>
                        <div className="text-[10px] text-[#8E8275] tabular-nums flex items-center justify-end gap-0.5 mt-0.5">
                          <Clock className="w-2.5 h-2.5 inline" />
                          <span>{onlineAgo}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {onlineTotalPages > 1 && (
            <div className="shrink-0 pt-2 border-t border-[#E6DDD0] flex items-center justify-between text-[11px] text-[#665C52] tabular-nums">
              <span>
                {safeOnlinePage + 1} / {onlineTotalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeOnlinePage === 0}
                  onClick={() => setOnlinePage((p) => Math.max(0, p - 1))}
                  className="w-6 h-6 rounded border border-[#D8CEBD] bg-[#FDFBF7] flex items-center justify-center disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={safeOnlinePage >= onlineTotalPages - 1}
                  onClick={() => setOnlinePage((p) => Math.min(onlineTotalPages - 1, p + 1))}
                  className="w-6 h-6 rounded border border-[#D8CEBD] bg-[#FDFBF7] flex items-center justify-center disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
