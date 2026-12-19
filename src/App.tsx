import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useChessClient } from './hooks/useChessClient';
import { ChessBoard3D } from './components/ChessBoard3D';
import { ChessPieceSvg } from './components/ChessPieceSvg';
import { BoardSidePanel, type NavSection } from './components/BoardSidePanel';
import { DesktopNavRail, MobileNavBar } from './components/FloatingNavRail';
import { QuickMatchDock, type QuickOpponentId } from './components/QuickMatchDock';
import { RanksView } from './components/RanksView';
import { HistoryView } from './components/HistoryView';
import { ChallengeModal, type ModalMode } from './components/ChallengeModal';
import {
  chooseBotMoveUci,
  computeMaterialSummary,
  getAttackedFriendlySquares,
  INITIAL_FEN,
} from './shared/chessEngine';
import {
  detectInitialLocale,
  saveLocale,
  TRANSLATIONS,
  type Locale,
  type TranslationDict,
} from './i18n/translations';
import type {
  BotLevel,
  ChessColor,
  GameStatus,
  MatchHistoryRecord,
  OnlinePlayerSummary,
  SidePreference,
  TableSeat,
  TimeControlId,
} from './shared/types';

const ASSIST_GUIDES_KEY = 'rookline_assist_guides_v1';
const ASSIST_THREATS_KEY = 'rookline_assist_threats_v1';

function loadSavedBoolean(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // ignore
  }
  return fallback;
}

function formatClock(ms: number, unlimited: boolean): string {
  if (unlimited) return '∞';
  const clamped = Math.max(0, ms);
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (clamped < 10_000 && clamped > 0) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:${String(Math.floor(clamped / 1000)).padStart(2, '0')}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const EMPTY_STRING_ARRAY: string[] = [];

function LiveClockBadge({
  baseMs,
  lastTickAtMs,
  running,
  unlimited,
}: {
  baseMs: number;
  lastTickAtMs: number;
  running: boolean;
  unlimited: boolean;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!running || unlimited) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [running, unlimited, baseMs, lastTickAtMs]);

  const displayedMs =
    running && !unlimited ? Math.max(0, baseMs - Math.max(0, nowMs - lastTickAtMs)) : baseMs;
  const isLow = !unlimited && displayedMs > 0 && displayedMs <= 20_000;

  return (
    <div
      className={`px-3 py-1 rounded-lg border text-sm sm:text-base font-bold tabular-nums shrink-0 transition-colors ${
        isLow
          ? 'bg-[#FEF2F2] border-[#E89B96] text-[#B83A32]'
          : running
            ? 'bg-[#1E1513] border-[#D8B048] text-[#FBF4E4]'
            : 'bg-[#F4EDE1] border-[#D8CEBD] text-[#3A322C]'
      }`}
    >
      {formatClock(displayedMs, unlimited)}
    </div>
  );
}

function getGameEndReason(status: GameStatus, t: TranslationDict): string {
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

export default function App() {
  const [locale, setLocale] = useState<Locale>(() => detectInitialLocale());
  const t = TRANSLATIONS[locale];

  const [nav, setNav] = useState<NavSection>('play');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>('challenge');
  const [challengeTarget, setChallengeTarget] = useState<OnlinePlayerSummary | null>(null);
  const [boardStartPromptOpen, setBoardStartPromptOpen] = useState(false);
  const [orientation, setOrientation] = useState<ChessColor>('w');
  const [mobileDrawer, setMobileDrawer] = useState<'board' | 'panel'>('board');

  // Quick Match controls directly beneath the chessboard (with White / Black / Random side selection)
  const [quickOpponent, setQuickOpponent] = useState<QuickOpponentId>('club');
  const [quickSide, setQuickSide] = useState<SidePreference>('white');
  const [quickClock, setQuickClock] = useState<TimeControlId>('5+0');

  // Post-match settlement modal reveal & dismissal tracker (lets final move/capture finish before showing)
  const [settlementReadyTableId, setSettlementReadyTableId] = useState<string | null>(null);
  const [dismissedSettlementTableId, setDismissedSettlementTableId] = useState<string | null>(null);

  // History Replay state
  const [replayRecord, setReplayRecord] = useState<MatchHistoryRecord | null>(null);
  const [replayPly, setReplayPly] = useState<number>(0);

  // Beginner Assist Preferences
  const [showMoveGuides, setShowMoveGuides] = useState(() => loadSavedBoolean(ASSIST_GUIDES_KEY, true));
  const [showThreatAlerts, setShowThreatAlerts] = useState(() => loadSavedBoolean(ASSIST_THREATS_KEY, false));
  const [coachHintMove, setCoachHintMove] = useState<{ from: string; to: string } | null>(null);

  // Match Review Ply
  const [viewPly, setViewPly] = useState<number | null>(null);

  const handleTableOpened = useCallback((_role: 'player' | 'spectator') => {
    setNav('play');
    setReplayRecord(null);
    setBoardStartPromptOpen(false);
    setSettlementReadyTableId(null);
    setDismissedSettlementTableId(null);
    setViewPly(null);
    setCoachHintMove(null);
    setMobileDrawer('board');
  }, []);

  const client = useChessClient(handleTableOpened);
  const activeTable = client.activeTable;

  // Lock board orientation to the player's seated side when a room table opens
  useEffect(() => {
    if (!activeTable) return;
    setViewPly(null);
    setCoachHintMove(null);
    setBoardStartPromptOpen(false);
    setSettlementReadyTableId(null);
    setDismissedSettlementTableId(null);
    if (activeTable.seats.b.playerId === client.playerId) {
      setOrientation('b');
    } else {
      setOrientation('w');
    }
  }, [activeTable?.tableId, client.playerId]);

  // Delay the post-match settlement modal so the final move arc, capture flight, and checkmate board state display completely
  useEffect(() => {
    if (!activeTable || activeTable.status === 'active') {
      setSettlementReadyTableId(null);
      return;
    }
    const tableId = activeTable.tableId;
    const isBoardMoveEnding =
      activeTable.status === 'checkmate' ||
      activeTable.status === 'stalemate' ||
      activeTable.status === 'draw_repetition' ||
      activeTable.status === 'draw_fifty_move' ||
      activeTable.status === 'draw_insufficient';
    const delayMs = isBoardMoveEnding ? 1200 : 380;
    const timer = window.setTimeout(() => {
      setSettlementReadyTableId(tableId);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [activeTable?.tableId, activeTable?.status]);

  // Clear coach hint whenever board position changes
  useEffect(() => {
    setCoachHintMove(null);
  }, [activeTable?.fen]);

  const handleChangeLocale = (next: Locale) => {
    setLocale(next);
    saveLocale(next);
  };

  const toggleMoveGuides = () => {
    setShowMoveGuides((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(ASSIST_GUIDES_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleThreatAlerts = () => {
    setShowThreatAlerts((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(ASSIST_THREATS_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSelectQuickSide = (side: SidePreference) => {
    setQuickSide(side);
    if (!activeTable && nav === 'play') {
      setOrientation(side === 'black' ? 'b' : 'w');
    }
  };

  const openModal = (mode: ModalMode) => {
    setBoardStartPromptOpen(false);
    setChallengeTarget(null);
    setModalMode(mode);
    setModalOpen(true);
  };

  const openDirectChallengeModal = (target: OnlinePlayerSummary) => {
    setBoardStartPromptOpen(false);
    setChallengeTarget(target);
    setModalMode('challenge');
    setModalOpen(true);
  };

  const handleNavChange = (nextNav: NavSection) => {
    setBoardStartPromptOpen(false);
    setReplayRecord(null);
    if (nextNav === 'play' && nav === 'play' && activeTable && client.activeRole === 'spectator') {
      client.leaveTable(activeTable.tableId);
      setViewPly(null);
      setOrientation(quickSide === 'black' ? 'b' : 'w');
      setMobileDrawer('board');
      return;
    }
    if (nextNav === 'ranks') {
      client.requestLeaderboard('elo');
    }
    if (nextNav === 'history') {
      client.requestHistory(40);
    }
    if (nextNav === 'play' && !activeTable) {
      setOrientation(quickSide === 'black' ? 'b' : 'w');
    }
    setNav(nextNav);
  };

  const handleOpenHistoryReplay = (record: MatchHistoryRecord) => {
    setReplayRecord(record);
    setReplayPly(record.moves.length);
    setOrientation(record.black.playerId === client.playerId ? 'b' : 'w');
    setNav('history');
    setMobileDrawer('board');

    if (record.moves.length === 0 && record.plyCount > 0) {
      void client.loadMatchReplay(record.tableId).then((hydrated) => {
        if (!hydrated) return;
        setReplayRecord((current) =>
          current && current.tableId === hydrated.tableId ? hydrated : current
        );
        setReplayPly(hydrated.moves.length);
      });
    }
  };

  const handleConfirmReturnToPlay = () => {
    if (activeTable) {
      client.leaveTable(activeTable.tableId);
    }
    setDismissedSettlementTableId(null);
    setViewPly(null);
    setReplayRecord(null);
    setOrientation(quickSide === 'black' ? 'b' : 'w');
    setNav('play');
    setMobileDrawer('board');
  };

  // Determine what is displayed on the dominant center Royal 3D/2.5D chessboard
  const showingHistoryReplay = nav === 'history' && replayRecord !== null;
  const showingActiveTable = Boolean(activeTable) && nav === 'play';
  const isIdleHomeBoard = nav === 'play' && !showingActiveTable;
  const activePly = activeTable ? (viewPly ?? activeTable.history.length) : 0;
  const isReviewing = activeTable !== null && viewPly !== null && viewPly < activeTable.history.length;

  const displayedFen =
    showingHistoryReplay && replayRecord
      ? replayPly === 0
        ? replayRecord.initialFen
        : replayRecord.moves[replayPly - 1]?.fenAfter ?? replayRecord.finalFen
      : showingActiveTable && activeTable
        ? activePly === 0
          ? activeTable.initialFen
          : activeTable.history[activePly - 1]?.fenAfter ?? activeTable.fen
        : INITIAL_FEN;

  const displayedLastMove = useMemo(() => {
    if (showingHistoryReplay && replayRecord) {
      if (replayPly === 0) return null;
      const m = replayRecord.moves[replayPly - 1];
      return m ? { from: m.from, to: m.to } : null;
    }
    if (showingActiveTable && activeTable) {
      if (activePly === 0) return null;
      const m = activeTable.history[activePly - 1];
      return m ? { from: m.from, to: m.to } : null;
    }
    return null;
  }, [showingHistoryReplay, replayRecord, replayPly, showingActiveTable, activeTable, activePly]);

  const playerColor: ChessColor | null =
    showingActiveTable && activeTable
      ? activeTable.seats.w.playerId === client.playerId
        ? 'w'
        : activeTable.seats.b.playerId === client.playerId
          ? 'b'
          : null
      : null;

  const actionsLocked =
    !client.connected || client.actionPending || client.roomTransitioning;

  const canInteractBoard =
    showingHistoryReplay
      ? false
      : showingActiveTable && activeTable
        ? client.activeRole === 'player' &&
          !actionsLocked &&
          !isReviewing &&
          activeTable.status === 'active' &&
          activeTable.countdownMs <= 0 &&
          playerColor !== null &&
          activeTable.turn === playerColor
        : false;

  const boardPlayerColor: ChessColor | null = showingActiveTable ? playerColor : null;

  // Beginner Assist: Attacked Friendly Pieces Threat Highlights
  const threatSquares = useMemo(() => {
    if (!showThreatAlerts || nav === 'ranks' || nav === 'history' || isIdleHomeBoard) {
      return EMPTY_STRING_ARRAY;
    }
    if (showingActiveTable && activeTable) {
      const side: ChessColor = playerColor ?? activeTable.turn;
      return getAttackedFriendlySquares(displayedFen, side);
    }
    return EMPTY_STRING_ARRAY;
  }, [showThreatAlerts, nav, isIdleHomeBoard, showingActiveTable, activeTable, playerColor, displayedFen]);

  const activeHintMove = showingHistoryReplay ? null : coachHintMove;

  const handleIdleBoardClick = useCallback(() => {
    setBoardStartPromptOpen(true);
  }, []);

  const handleBoardMove = useCallback(
    (uci: string) => {
      if (showingActiveTable && activeTable) {
        client.sendTableAction(activeTable.tableId, { type: 'move', uci });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showingActiveTable, activeTable?.tableId]
  );

  const handleTriggerCoachHint = () => {
    if (!showingActiveTable || !activeTable || !canInteractBoard) return;
    if (activeTable.mode === 'pvp' && activeTable.rated) return;
    const uci = chooseBotMoveUci(activeTable.fen, 'club');
    if (uci && uci.length >= 4) {
      setCoachHintMove({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
      client.showToast(`${t.assist.hintToast}: ${uci.slice(0, 2)} → ${uci.slice(2, 4)}`);
    }
  };

  // Material Summary
  const material = useMemo(() => computeMaterialSummary(displayedFen), [displayedFen]);

  const topColor: ChessColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: ChessColor = orientation;

  const isSeatedPlayer =
    showingActiveTable &&
    client.activeRole === 'player' &&
    activeTable !== null &&
    playerColor !== null;

  const showSettlementModal =
    showingActiveTable &&
    activeTable !== null &&
    isSeatedPlayer &&
    activeTable.status !== 'active' &&
    settlementReadyTableId === activeTable.tableId &&
    dismissedSettlementTableId !== activeTable.tableId;

  const isBoardScreen = nav !== 'ranks' && !(nav === 'history' && !replayRecord);

  const renderPlayerStrip = (
    seat: TableSeat,
    color: ChessColor,
    clockConfig: { baseMs: number; lastTickAtMs: number; running: boolean; unlimited: boolean } | null
  ) => {
    const captured = color === 'w' ? material.capturedByWhite : material.capturedByBlack;
    const adv = color === 'w' ? material.whiteAdvantage : material.blackAdvantage;
    const capturedColor: ChessColor = color === 'w' ? 'b' : 'w';

    return (
      <div className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#FDFBF7]/92 border border-[#D8CEBD] shadow-[0_2px_8px_rgba(30,21,19,0.05)] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Player Avatar: 32x32px round */}
          <div
            className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold shrink-0 ${
              color === 'w'
                ? 'bg-[#FAF4E8] border-[#C8A972] text-[#2A140F]'
                : 'bg-[#2A1713] border-[#6D271C] text-[#FBF4E4]'
            }`}
          >
            {seat.titleCode}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-bold text-[#1F1A17] truncate">
                {seat.displayName}
              </span>
              <span className="text-xs text-[#665C52] tabular-nums shrink-0">
                Lv.{seat.level} · {seat.elo}
              </span>
            </div>
            <div className="flex items-center gap-0.5 h-3.5">
              {captured.slice(0, 12).map((p, idx) => (
                <span key={`${p}-${idx}`} className="w-3 h-3 inline-block">
                  <ChessPieceSvg type={p} color={capturedColor} />
                </span>
              ))}
              {adv > 0 && (
                <span className="text-[11px] font-semibold text-[#665C52] tabular-nums ml-1">
                  +{adv}
                </span>
              )}
            </div>
          </div>
        </div>

        {clockConfig !== null && (
          <LiveClockBadge
            baseMs={clockConfig.baseMs}
            lastTickAtMs={clockConfig.lastTickAtMs}
            running={clockConfig.running}
            unlimited={clockConfig.unlimited}
          />
        )}
      </div>
    );
  };

  const mySettlement =
    activeTable?.ratingSettlement?.find((s) => s.playerId === client.playerId) ?? null;

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-[#E7DFD2] text-[#1F1A17] relative">
      {/* Full-Height Centered Arena: Nav Rail Docked Right Next to Board + Right Lobby Panel */}
      <main className="flex-1 min-h-0 overflow-hidden bg-[#E7DFD2] p-3 sm:p-4 relative flex items-center justify-center">
        {client.roomTransitioning && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 bg-[#FDFBF7] border border-[#D8CEBD] shadow-sm rounded-lg px-3 py-1.5 text-xs font-medium text-[#665C52]">
            {t.common.connecting}
          </div>
        )}

        {client.toast && (
          <div
            role="status"
            className="absolute top-3 right-4 z-40 bg-[#1E1513] border border-[#D8B048]/40 text-[#FBF4E4] text-xs font-medium px-3.5 py-2 rounded-lg shadow-md max-w-xs"
          >
            {client.toast}
          </div>
        )}

        <div className="w-full h-full max-w-[1220px] mx-auto flex items-stretch justify-center gap-2.5 lg:gap-3 min-h-0 overflow-hidden">
          {/* Desktop Logo + Vertical Icon Rail — Docked directly next to the chessboard */}
          <DesktopNavRail
            nav={nav}
            locale={locale}
            t={t}
            onNavChange={handleNavChange}
            onChangeLocale={handleChangeLocale}
          />

          {nav === 'ranks' ? (
            <div className="flex-1 max-w-[1060px] h-full min-h-0 overflow-hidden flex items-center justify-center">
              <RanksView
                leaderboard={client.leaderboard}
                currentPlayerId={client.playerId}
                t={t}
              />
            </div>
          ) : nav === 'history' && !replayRecord ? (
            <div className="flex-1 max-w-[1060px] h-full min-h-0 overflow-hidden flex items-center justify-center">
              <HistoryView
                history={client.history}
                currentPlayerId={client.playerId}
                t={t}
                onReplayMatch={handleOpenHistoryReplay}
                onQuickPlay={() => handleNavChange('play')}
              />
            </div>
          ) : (
            <>
              {/* Dominant 3D Chessboard Column — Aspect-capped so wooden board sits snug against Nav Rail */}
              <section
                className={`flex-1 lg:max-w-[min(760px,calc((100dvh-116px)*1.17))] h-full flex flex-col items-center justify-center min-w-0 min-h-0 overflow-hidden ${
                  mobileDrawer === 'panel' ? 'hidden lg:flex' : 'flex'
                }`}
              >
                <div className="w-full h-full flex flex-col items-center justify-between gap-2 min-h-0">
                  {/* Top Bar above Board (Active Match / Replay / Learn only; idle board starts cleanly at top) */}
                  {showingHistoryReplay && replayRecord ? (
                    renderPlayerStrip(
                      topColor === 'w' ? replayRecord.white : replayRecord.black,
                      topColor,
                      null
                    )
                  ) : showingActiveTable && activeTable ? (
                    renderPlayerStrip(activeTable.seats[topColor], topColor, {
                      baseMs: topColor === 'w' ? activeTable.clocks.whiteMs : activeTable.clocks.blackMs,
                      lastTickAtMs: activeTable.clocks.lastTickAtMs,
                      running:
                        activeTable.status === 'active' &&
                        activeTable.countdownMs <= 0 &&
                        activeTable.turn === topColor,
                      unlimited: activeTable.timeControl.initialMs === 0,
                    })
                  ) : null}

                  {/* Locked Royal Mahogany & Frosted Ivory 3D / 2.5D Chessboard — Flex-fills 100% available area */}
                  <div className="w-full flex-1 min-h-0 relative">
                    <ChessBoard3D
                      fen={displayedFen}
                      orientation={orientation}
                      canInteract={canInteractBoard}
                      playerColor={boardPlayerColor}
                      lastMove={displayedLastMove}
                      showMoveGuides={showMoveGuides}
                      threatSquares={threatSquares}
                      hintMove={activeHintMove}
                      idlePromptMode={isIdleHomeBoard}
                      onIdleBoardClick={handleIdleBoardClick}
                      countdownMs={showingActiveTable && activeTable ? activeTable.countdownMs : 0}
                      countdownLabel={t.match.startingIn}
                      promoteLabel={t.match.promotePawn}
                      cancelLabel={t.common.cancel}
                      onMove={handleBoardMove}
                    />

                    {/* Floating Post-Match Settlement Card (no board backdrop mask) */}
                    {showSettlementModal && activeTable && (
                      <div
                        className="absolute inset-0 z-30 bg-transparent flex items-center justify-center p-4"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="settlement-card-title"
                      >
                        <div className="w-full max-w-[360px] bg-white border-2 border-[#D8B048] rounded-2xl shadow-[0_20px_56px_rgba(30,21,19,0.28)] p-5 flex flex-col gap-4">
                          <div className="text-center">
                            <div
                              id="settlement-card-title"
                              className={`text-2xl font-bold leading-tight ${
                                activeTable.winner === null
                                  ? 'text-[#3F3B35]'
                                  : activeTable.winner === playerColor
                                    ? 'text-[#2E7D52]'
                                    : 'text-[#C23B33]'
                              }`}
                            >
                              {activeTable.winner === null
                                ? t.match.drawResult
                                : activeTable.winner === playerColor
                                  ? t.match.victory
                                  : t.match.defeat}
                            </div>
                            <p className="text-xs text-[#666057] mt-1">
                              {getGameEndReason(activeTable.status, t)} · {activeTable.history.length}{' '}
                              plies
                            </p>
                          </div>

                          {/* Both Players Summary */}
                          <div className="rounded-xl bg-[#FAF7F2] border border-[#E6DFD2] p-3 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-[#FAF5EB] border border-[#D4B98A] flex items-center justify-center text-[11px] font-bold text-[#2A140F] shrink-0">
                                {activeTable.seats.w.titleCode}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#1F1D1A] truncate">
                                  {activeTable.seats.w.displayName}
                                </div>
                                <div className="text-[11px] text-[#666057] tabular-nums">
                                  {t.common.white} · {activeTable.seats.w.elo}
                                </div>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-[#8B8276] shrink-0">VS</span>
                            <div className="flex items-center gap-2 min-w-0 flex-row-reverse text-right">
                              <div className="w-8 h-8 rounded-full bg-[#2E1612] border border-[#6D271C] flex items-center justify-center text-[11px] font-bold text-[#FBF4E4] shrink-0">
                                {activeTable.seats.b.titleCode}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#1F1D1A] truncate">
                                  {activeTable.seats.b.displayName}
                                </div>
                                <div className="text-[11px] text-[#666057] tabular-nums">
                                  {t.common.black} · {activeTable.seats.b.elo}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Elo Rating & Level Settlement (Elo-only) */}
                          {mySettlement && (
                            <div className="grid grid-cols-2 gap-2 text-center tabular-nums">
                              <div className="rounded-lg bg-[#F4F2EE] border border-[#E4E0D8] py-2 px-2.5">
                                <div className="text-[11px] text-[#666057]">Elo</div>
                                <div className="text-sm font-bold text-[#1F1D1A]">
                                  {mySettlement.eloAfter}{' '}
                                  <span
                                    className={
                                      mySettlement.eloDelta >= 0
                                        ? 'text-[#2E7D52]'
                                        : 'text-[#C23B33]'
                                    }
                                  >
                                    ({mySettlement.eloDelta >= 0 ? '+' : ''}
                                    {mySettlement.eloDelta})
                                  </span>
                                </div>
                              </div>
                              <div className="rounded-lg bg-[#F4F2EE] border border-[#E4E0D8] py-2 px-2.5">
                                <div className="text-[11px] text-[#666057]">
                                  {t.ranks.colLevel} · {t.ranks.colWinRate}
                                </div>
                                <div className="text-sm font-bold text-[#1F1D1A]">
                                  Lv.{mySettlement.levelAfter} ·{' '}
                                  {mySettlement.winRateAfter.toFixed(1)}%
                                </div>
                              </div>
                              {mySettlement.promoted && (
                                <div className="col-span-2 rounded-lg bg-[#FDF7E3] border border-[#D8B048] py-1.5 px-2 text-xs font-semibold text-[#6D271C]">
                                  {t.match.promotedTo} Lv.{mySettlement.levelAfter} ·{' '}
                                  {t.tiers[mySettlement.levelAfter] ?? mySettlement.titleAfter}
                                </div>
                              )}
                            </div>
                          )}

                          <div className="flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={handleConfirmReturnToPlay}
                              className="w-full h-11 rounded-lg bg-[#6D271C] hover:bg-[#531C13] text-[#FBF4E4] text-sm font-semibold transition-colors"
                            >
                              {t.match.returnToPlay}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDismissedSettlementTableId(activeTable.tableId)}
                              className="w-full h-10 rounded-lg bg-[#F4F2EE] hover:bg-[#EAE5DC] border border-[#E4E0D8] text-[#1F1D1A] text-xs font-semibold transition-colors"
                            >
                              {t.match.reviewGame}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Floating Idle Home Board Prompt (zero backdrop mask over chessboard) */}
                    {boardStartPromptOpen && isIdleHomeBoard && (
                      <div
                        onClick={() => setBoardStartPromptOpen(false)}
                        className="absolute inset-0 z-30 bg-transparent flex items-center justify-center p-4"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="board-start-prompt-title"
                      >
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="w-full max-w-[364px] bg-white border border-[#D8CEBD] rounded-xl shadow-[0_20px_56px_rgba(30,21,19,0.26)] p-4 flex flex-col gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3
                                id="board-start-prompt-title"
                                className="text-base font-semibold text-[#1F1D1A] leading-tight"
                              >
                                {t.playPanel.boardPromptTitle}
                              </h3>
                              <p className="text-xs text-[#666057] mt-1">
                                {t.playPanel.boardPromptSub}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setBoardStartPromptOpen(false)}
                              aria-label={t.common.cancel}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#666057] hover:text-[#1F1D1A] hover:bg-[#F4F2EE] shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          {/* Bot Match Setup: Side + Difficulty Selectors */}
                          <div className="rounded-lg border border-[#E4E0D8] bg-[#FAF9F6] p-3 flex flex-col gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#1F1D1A]">
                                {t.playPanel.boardPromptPlayTitle}
                              </div>
                              <div className="text-[11px] text-[#666057] mt-0.5">
                                {t.playPanel.boardPromptPlaySub}
                              </div>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(
                                [
                                  { id: 'white', label: t.common.white },
                                  { id: 'black', label: t.common.black },
                                  { id: 'random', label: t.common.auto },
                                ] as const
                              ).map((sideOpt) => {
                                const isActive = quickSide === sideOpt.id;
                                const sideCls =
                                  sideOpt.id === 'white'
                                    ? isActive
                                      ? 'border-[#1F1A17] bg-[#FFFFFF] text-[#1F1A17] ring-2 ring-[#C89F3C]/55 shadow-xs'
                                      : 'border-[#CFC5B4] bg-[#FFFFFF] text-[#3E352D] hover:bg-[#F7F3EA]'
                                    : sideOpt.id === 'black'
                                      ? isActive
                                        ? 'border-[#140E0C] bg-[#1C1412] text-[#FBF4E4] ring-2 ring-[#C89F3C]/75 shadow-xs'
                                        : 'border-[#433732] bg-[#3B312C] text-[#EAE2D6] hover:bg-[#2A221F]'
                                      : isActive
                                        ? 'border-[#A67F24] bg-[#D4A63B] text-[#1E1513] shadow-xs'
                                        : 'border-[#D6C39E] bg-[#EFE4CC] text-[#6A573B] hover:bg-[#E7D8B8]';
                                return (
                                  <button
                                    key={sideOpt.id}
                                    type="button"
                                    onClick={() => handleSelectQuickSide(sideOpt.id)}
                                    className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${sideCls}`}
                                  >
                                    {sideOpt.id !== 'random' && (
                                      <span className="w-3.5 h-3.5 inline-block shrink-0">
                                        <ChessPieceSvg
                                          type="k"
                                          color={sideOpt.id === 'white' ? 'w' : 'b'}
                                        />
                                      </span>
                                    )}
                                    <span>{sideOpt.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(['novice', 'club', 'tactician'] as BotLevel[]).map((lvl) => {
                                const active = quickOpponent === lvl;
                                const btnFill =
                                  lvl === 'novice'
                                    ? active
                                      ? 'border-[#1E665B] bg-[#267D6F] text-[#FDFBF7] shadow-xs'
                                      : 'border-[#B9DBD4] bg-[#E3F2EE] text-[#1B5C52] hover:bg-[#D4EAE5]'
                                    : lvl === 'club'
                                      ? active
                                        ? 'border-[#A96412] bg-[#C87A19] text-[#FDFBF7] shadow-xs'
                                        : 'border-[#E6CFA6] bg-[#F8ECDA] text-[#8F530C] hover:bg-[#F2E0C4]'
                                      : active
                                        ? 'border-[#8A2226] bg-[#A82C31] text-[#FDFBF7] shadow-xs'
                                        : 'border-[#E5BFC1] bg-[#F7E3E4] text-[#8A2226] hover:bg-[#F0D3D5]';
                                return (
                                  <button
                                    key={lvl}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setQuickOpponent(lvl)}
                                    className={`py-2 px-2 rounded-lg border text-center text-xs font-semibold truncate transition-colors ${btnFill}`}
                                  >
                                    {lvl === 'novice'
                                      ? t.playPanel.novice
                                      : lvl === 'club'
                                        ? t.playPanel.club
                                        : t.playPanel.tactician}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Primary Actions: Play Now & Post Challenge */}
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setBoardStartPromptOpen(false);
                                client.openBotTable({
                                  botLevel: quickOpponent,
                                  timeControlId: quickClock,
                                  sidePreference: quickSide,
                                  rated: true,
                                });
                              }}
                              className="py-2.5 px-3 rounded-lg bg-[#1F6E4A] hover:bg-[#17573A] text-[#FBF4E4] text-xs font-semibold whitespace-nowrap transition-colors"
                            >
                              {t.common.playNow}
                            </button>
                            <button
                              type="button"
                              onClick={() => openModal('challenge')}
                              className="py-2.5 px-3 rounded-lg bg-[#1A1614] hover:bg-[#2F2825] text-[#FBF4E4] text-xs font-semibold whitespace-nowrap transition-colors"
                            >
                              {t.common.postChallenge}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Area below Board: Player Strip (in match/replay), Prompt (Learn), or Quick Match + Beginner Assist Dock (Idle Play) */}
                  {showingHistoryReplay && replayRecord ? (
                    renderPlayerStrip(
                      bottomColor === 'w' ? replayRecord.white : replayRecord.black,
                      bottomColor,
                      null
                    )
                  ) : showingActiveTable && activeTable ? (
                    renderPlayerStrip(activeTable.seats[bottomColor], bottomColor, {
                      baseMs: bottomColor === 'w' ? activeTable.clocks.whiteMs : activeTable.clocks.blackMs,
                      lastTickAtMs: activeTable.clocks.lastTickAtMs,
                      running:
                        activeTable.status === 'active' &&
                        activeTable.countdownMs <= 0 &&
                        activeTable.turn === bottomColor,
                      unlimited: activeTable.timeControl.initialMs === 0,
                    })
                  ) : isIdleHomeBoard ? (
                    <QuickMatchDock
                      t={t}
                      selectedOpponent={quickOpponent}
                      onSelectOpponent={setQuickOpponent}
                      selectedSide={quickSide}
                      onSelectSide={handleSelectQuickSide}
                      selectedClock={quickClock}
                      onSelectClock={setQuickClock}
                      onStartMatch={client.openBotTable}
                      showMoveGuides={showMoveGuides}
                      onToggleMoveGuides={toggleMoveGuides}
                      showThreatAlerts={showThreatAlerts}
                      onToggleThreatAlerts={toggleThreatAlerts}
                    />
                  ) : null}
                </div>
              </section>

              {/* Right Elevated Alabaster Control & Lobby Panel (Balanced 2-Column Partner) */}
              <div
                className={`w-full lg:w-[348px] xl:w-[360px] shrink-0 h-full min-h-0 overflow-hidden ${
                  mobileDrawer === 'panel' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <BoardSidePanel
                  nav={nav}
                  locale={locale}
                  t={t}
                  profile={client.profile}
                  playerId={client.playerId}
                  lobby={client.lobby}
                  activeTable={showingActiveTable ? activeTable : null}
                  activeRole={client.activeRole}
                  viewPly={viewPly}
                  onSetViewPly={setViewPly}
                  showMoveGuides={showMoveGuides}
                  onToggleMoveGuides={toggleMoveGuides}
                  showThreatAlerts={showThreatAlerts}
                  onToggleThreatAlerts={toggleThreatAlerts}
                  onTriggerCoachHint={handleTriggerCoachHint}
                  onUpdateName={client.updateDisplayName}
                  onOpenModal={openModal}
                  onChallengeOnlinePlayer={openDirectChallengeModal}
                  onAcceptChallenge={client.acceptChallenge}
                  onCancelChallenge={client.cancelChallenge}
                  onDeclineChallenge={client.declineChallenge}
                  onOpenBotTable={client.openBotTable}
                  onWatchTable={(tableId) => client.joinTable(tableId)}
                  onToggleTableSpectators={client.setTableSpectators}
                  actionsDisabled={actionsLocked}
                  onAction={client.sendTableAction}
                  onNavigateRanks={() => handleNavChange('ranks')}
                  onToast={client.showToast}
                  onReturnToPlay={handleConfirmReturnToPlay}
                  replayRecord={replayRecord}
                  replayPly={replayPly}
                  onSetReplayPly={setReplayPly}
                  onExitReplay={() => {
                    setReplayRecord(null);
                    setMobileDrawer('board');
                  }}
                />
              </div>
            </>
          )}
        </div>
      </main>

      <MobileNavBar
        nav={nav}
        locale={locale}
        t={t}
        isBoardScreen={isBoardScreen}
        mobileDrawer={mobileDrawer}
        showingMovesOnMobile={showingActiveTable || showingHistoryReplay}
        onNavChange={handleNavChange}
        onChangeLocale={handleChangeLocale}
        onToggleMobileDrawer={() => setMobileDrawer((d) => (d === 'board' ? 'panel' : 'board'))}
      />

      <ChallengeModal
        open={modalOpen}
        targetPlayer={challengeTarget}
        t={t}
        onClose={() => {
          setModalOpen(false);
          setChallengeTarget(null);
        }}
        onCreateChallenge={(opts) => client.createChallenge(opts)}
      />
    </div>
  );
}
