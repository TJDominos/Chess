import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Swords, X } from 'lucide-react';
import { useChessClient } from './hooks/useChessClient';
import { ChessBoard3D } from './components/ChessBoard3D';
import { BoardSidePanel, type NavSection } from './components/BoardSidePanel';
import { DesktopNavRail } from './components/FloatingNavRail';
import { MobilePanelOverlay } from './components/MobilePanelOverlay';
import { MatchPlayerHud, type PlayerHudClockConfig } from './components/MatchPlayerHud';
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

const EMPTY_STRING_ARRAY: string[] = [];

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
  const [dockHighlighted, setDockHighlighted] = useState(false);
  const dockHighlightTimerRef = useRef<number | null>(null);
  const [orientation, setOrientation] = useState<ChessColor>('w');
  const [mobileDrawer, setMobileDrawer] = useState<'board' | 'panel'>('board');

  const triggerDockHighlight = useCallback(() => {
    setDockHighlighted(true);
    if (dockHighlightTimerRef.current !== null) {
      window.clearTimeout(dockHighlightTimerRef.current);
    }
    dockHighlightTimerRef.current = window.setTimeout(() => {
      setDockHighlighted(false);
      dockHighlightTimerRef.current = null;
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (dockHighlightTimerRef.current !== null) {
        window.clearTimeout(dockHighlightTimerRef.current);
      }
    };
  }, []);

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
  const inMatchOrReplay = Boolean(
    (showingHistoryReplay && replayRecord) || (showingActiveTable && activeTable)
  );

  const getPlayerHudProps = (
    seat: TableSeat,
    color: ChessColor,
    clockConfig: PlayerHudClockConfig | null
  ) => ({
    seat,
    color,
    capturedPieces: color === 'w' ? material.capturedByWhite : material.capturedByBlack,
    materialAdvantage: color === 'w' ? material.whiteAdvantage : material.blackAdvantage,
    clockConfig,
  });

  const topHudData =
    showingHistoryReplay && replayRecord
      ? getPlayerHudProps(
          topColor === 'w' ? replayRecord.white : replayRecord.black,
          topColor,
          null
        )
      : showingActiveTable && activeTable
        ? getPlayerHudProps(activeTable.seats[topColor], topColor, {
            baseMs: topColor === 'w' ? activeTable.clocks.whiteMs : activeTable.clocks.blackMs,
            lastTickAtMs: activeTable.clocks.lastTickAtMs,
            running:
              activeTable.status === 'active' &&
              activeTable.countdownMs <= 0 &&
              activeTable.turn === topColor,
            unlimited: activeTable.timeControl.initialMs === 0,
          })
        : null;

  const bottomHudData =
    showingHistoryReplay && replayRecord
      ? getPlayerHudProps(
          bottomColor === 'w' ? replayRecord.white : replayRecord.black,
          bottomColor,
          null
        )
      : showingActiveTable && activeTable
        ? getPlayerHudProps(activeTable.seats[bottomColor], bottomColor, {
            baseMs:
              bottomColor === 'w' ? activeTable.clocks.whiteMs : activeTable.clocks.blackMs,
            lastTickAtMs: activeTable.clocks.lastTickAtMs,
            running:
              activeTable.status === 'active' &&
              activeTable.countdownMs <= 0 &&
              activeTable.turn === bottomColor,
            unlimited: activeTable.timeControl.initialMs === 0,
          })
        : null;

  const mySettlement =
    activeTable?.ratingSettlement?.find((s) => s.playerId === client.playerId) ?? null;

  const incomingDrawOfferAlert =
    showingActiveTable &&
    activeTable !== null &&
    client.activeRole === 'player' &&
    activeTable.status === 'active' &&
    playerColor !== null &&
    activeTable.drawOfferBy !== null &&
    activeTable.drawOfferBy !== playerColor;

  const mobilePanelLabel =
    showingActiveTable || showingHistoryReplay ? t.common.moves : t.common.lobby;
  const mobilePanelBadgeCount =
    showingActiveTable || showingHistoryReplay
      ? 0
      : client.lobby.challenges.length;

  const renderSidePanel = () => (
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
      onOpenModal={(mode) => {
        setMobileDrawer('board');
        openModal(mode);
      }}
      onChallengeOnlinePlayer={(target) => {
        setMobileDrawer('board');
        openDirectChallengeModal(target);
      }}
      onAcceptChallenge={(challengeId) => {
        setMobileDrawer('board');
        client.acceptChallenge(challengeId);
      }}
      onCancelChallenge={client.cancelChallenge}
      onDeclineChallenge={client.declineChallenge}
      onOpenBotTable={(opts) => {
        setMobileDrawer('board');
        client.openBotTable(opts);
      }}
      onWatchTable={(tableId) => {
        setMobileDrawer('board');
        client.joinTable(tableId);
      }}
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
  );

  return (
    <div className="h-full max-h-[100dvh] w-full overflow-hidden flex flex-col bg-[#E7DFD2] text-[#1F1A17] relative">
      {/* Full-Height Centered Arena: Left Nav Rail (All Screens) + Repositioned Match Clocks + Maximized 3D Board + Right Panel */}
      <main className="flex-1 min-h-0 overflow-hidden bg-[#E7DFD2] px-0.5 py-1.5 sm:p-3 lg:p-4 relative flex items-center justify-center">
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

        <div className="w-full h-full max-w-[1320px] mx-auto flex items-stretch justify-center gap-2 sm:gap-2.5 lg:gap-3 min-h-0 overflow-hidden">
          {/* Unified Left Vertical Floating Menu Rail — Collapses by default on mobile and during matches */}
          <DesktopNavRail
            nav={nav}
            locale={locale}
            t={t}
            collapsible={inMatchOrReplay}
            onNavChange={handleNavChange}
            onChangeLocale={handleChangeLocale}
          />

          {nav === 'ranks' ? (
            <div className="flex-1 max-w-[1060px] h-full min-h-0 overflow-hidden flex items-center justify-center pt-10 px-1.5 md:pt-0 md:px-0">
              <RanksView
                leaderboard={client.leaderboard}
                currentPlayerId={client.playerId}
                t={t}
              />
            </div>
          ) : nav === 'history' && !replayRecord ? (
            <div className="flex-1 max-w-[1060px] h-full min-h-0 overflow-hidden flex items-center justify-center pt-10 px-1.5 md:pt-0 md:px-0">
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
              {/* Medium+ (>=md) Side-Docked Match Clocks Column — Enlarged Avatars + Right-Aligned Timers */}
              {inMatchOrReplay && topHudData && bottomHudData && (
                <div className="hidden md:flex w-[158px] xl:w-[172px] shrink-0 h-full flex-col justify-between py-1 min-h-0">
                  <MatchPlayerHud {...topHudData} variant="side-card" />
                  <MatchPlayerHud {...bottomHudData} variant="side-card" />
                </div>
              )}

              {/* Maximized Dominant 3D Chessboard Column */}
              <section
                className={`flex-1 h-full flex flex-col items-center justify-center min-w-0 min-h-0 overflow-hidden ${
                  inMatchOrReplay
                    ? 'lg:max-w-[min(800px,calc((100dvh-32px)*1.12))]'
                    : 'lg:max-w-[min(780px,calc((100dvh-116px)*1.18))]'
                }`}
              >
                <div
                  className="w-full h-full flex flex-col items-center gap-1.5 sm:gap-2 min-h-0 justify-start pt-10 md:pt-0 md:justify-between pb-[max(6px,env(safe-area-inset-bottom))] md:pb-0"
                >
                  {/* Narrow Mobile (<md) Compact Short Top Opponent Pill — Aligned cleanly with board */}
                  {inMatchOrReplay && topHudData && (
                    <div className="md:hidden w-full flex justify-start px-1.5 shrink-0">
                      <MatchPlayerHud {...topHudData} variant="compact-pill" />
                    </div>
                  )}

                  {/* Locked Royal Mahogany & Frosted Ivory 3D / 2.5D Chessboard */}
                  <div
                    className={`w-full min-h-0 relative ${
                      inMatchOrReplay
                        ? 'aspect-[1/1.16] max-h-[calc(100dvh-154px)] md:aspect-auto md:max-h-none md:flex-1'
                        : 'aspect-[1/1.16] max-h-[calc(100dvh-176px)] md:aspect-auto md:max-h-none md:flex-1'
                    }`}
                  >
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

                          {/* Two Primary Match Mode Choices: Play with Bot (spotlights bottom dock) & Post Online Challenge */}
                          <div className="flex flex-col gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setBoardStartPromptOpen(false);
                                triggerDockHighlight();
                              }}
                              className="w-full p-3.5 rounded-xl bg-[#216342] hover:bg-[#184D32] text-[#FDFBF7] text-left flex items-center gap-3 shadow-[0_6px_18px_rgba(33,99,66,0.22)] transition-all active:scale-[0.99]"
                            >
                              <span className="w-10 h-10 rounded-xl bg-white/14 border border-white/20 flex items-center justify-center shrink-0">
                                <Bot className="w-5 h-5 text-[#FBF4E4]" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-bold leading-tight">
                                  {t.playPanel.boardPromptPlayTitle}
                                </div>
                                <div className="text-[11px] text-[#D7EDE0] mt-0.5 leading-snug">
                                  {t.playPanel.boardPromptPlaySub}
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => openModal('challenge')}
                              className="w-full p-3.5 rounded-xl bg-[#1E1513] hover:bg-[#2F2320] text-[#FBF4E4] text-left flex items-center gap-3 border border-[#D8B048]/35 shadow-[0_6px_18px_rgba(30,21,19,0.18)] transition-all active:scale-[0.99]"
                            >
                              <span className="w-10 h-10 rounded-xl bg-[#D8B048]/18 border border-[#D8B048]/40 flex items-center justify-center shrink-0">
                                <Swords className="w-5 h-5 text-[#F3D27A]" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-bold leading-tight">
                                  {t.playPanel.boardPromptOnlineTitle}
                                </div>
                                <div className="text-[11px] text-[#D6C9B8] mt-0.5 leading-snug">
                                  {t.playPanel.boardPromptOnlineSub}
                                </div>
                              </div>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Area below Board: Narrow Mobile Compact Own Player Pill (always visible right under board) or QuickMatchDock */}
                  {inMatchOrReplay && bottomHudData ? (
                    <div className="md:hidden w-full flex justify-start px-1.5 shrink-0">
                      <MatchPlayerHud {...bottomHudData} variant="compact-pill" />
                    </div>
                  ) : isIdleHomeBoard ? (
                    <div className="w-full px-1.5 md:px-0 shrink-0">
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
                        highlighted={dockHighlighted}
                        onInteract={() => setDockHighlighted(false)}
                      />
                    </div>
                  ) : null}
                </div>
              </section>

              {/* Desktop (>=lg): Docked Right Elevated Alabaster Control & Lobby Panel */}
              <div className="hidden lg:flex lg:w-[348px] xl:w-[360px] shrink-0 h-full min-h-0 overflow-hidden">
                {renderSidePanel()}
              </div>
            </>
          )}
        </div>
      </main>

      {/* Small/Medium (<lg): Retractable Right-Edge Control Panel (Both Lobby & In-Match; Moves capped <= 100vw) */}
      {isBoardScreen && (
        <MobilePanelOverlay
          open={mobileDrawer === 'panel'}
          label={mobilePanelLabel}
          closeLabel={t.common.board}
          badgeCount={mobilePanelBadgeCount}
          highlightAlert={incomingDrawOfferAlert}
          capToViewportWidth={showingActiveTable || showingHistoryReplay}
          onOpen={() => setMobileDrawer('panel')}
          onClose={() => setMobileDrawer('board')}
        >
          {renderSidePanel()}
        </MobilePanelOverlay>
      )}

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
