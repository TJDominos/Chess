import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { NavSection } from '../components/BoardSidePanel';
import type { ModalMode } from '../components/ChallengeModal';
import type { PlayerHudClockConfig } from '../components/MatchPlayerHud';
import type { QuickOpponentId } from '../components/QuickMatchDock';
import {
  detectInitialLocale,
  saveLocale,
  TRANSLATIONS,
  type Locale,
} from '../i18n/translations';
import {
  chooseBotMoveUci,
  computeMaterialSummary,
  getAttackedFriendlySquares,
  INITIAL_FEN,
} from '../shared/chessEngine';
import {
  computeOptimisticMovePreview,
  detectPvpDrawDeclined,
  doesDrawModalBlockMoves,
  resolveDrawModalState,
  type DrawDeclinedNotice,
  type OptimisticMovePreview,
} from '../shared/chessInteractionHelpers';
import type {
  ChessColor,
  MatchHistoryRecord,
  OnlinePlayerSummary,
  RoomTableSnapshot,
  SidePreference,
  TableSeat,
  TimeControlId,
} from '../shared/types';
import { useChessClient } from './useChessClient';
import { useEndgameOverlay } from './useEndgameOverlay';

const ASSIST_GUIDES_KEY = 'chess_pro_assist_guides_v1';
const ASSIST_THREATS_KEY = 'chess_pro_assist_threats_v1';
const EMPTY_STRING_ARRAY: string[] = [];

function loadSavedBoolean(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    return val === 'true' ? true : val === 'false' ? false : fallback;
  } catch {
    return fallback;
  }
}

export function useChessAppController() {
  const [locale, setLocale] = useState<Locale>(() => detectInitialLocale());
  const t = TRANSLATIONS[locale];

  const [nav, setNav] = useState<NavSection>('play');
  const [modalOpen, setModalOpen] = useState(false);
  const [_modalMode, setModalMode] = useState<ModalMode>('challenge');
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

  const [quickOpponent, setQuickOpponent] = useState<QuickOpponentId>('lv2_valkyrie');
  const [quickSide, setQuickSide] = useState<SidePreference>('white');
  const [quickClock, setQuickClock] = useState<TimeControlId>('5+0');

  const [settlementReadyTableId, setSettlementReadyTableId] = useState<string | null>(null);
  const [dismissedSettlementTableId, setDismissedSettlementTableId] = useState<string | null>(null);

  const [replayRecord, setReplayRecord] = useState<MatchHistoryRecord | null>(null);
  const [replayPly, setReplayPly] = useState<number>(0);

  const [showMoveGuides, setShowMoveGuides] = useState(() => loadSavedBoolean(ASSIST_GUIDES_KEY, true));
  const [showThreatAlerts, setShowThreatAlerts] = useState(() => loadSavedBoolean(ASSIST_THREATS_KEY, false));
  const [coachHintMove, setCoachHintMove] = useState<{ from: string; to: string } | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [drawDeclinedNotice, setDrawDeclinedNotice] = useState<DrawDeclinedNotice | null>(null);
  const drawNoticeSeqRef = useRef(0);
  const prevTableRef = useRef<RoomTableSnapshot | null>(null);
  const [pendingLocalMove, setPendingLocalMove] = useState<OptimisticMovePreview | null>(null);

  const handleDrawDeclined = useCallback((info: { tableId: string; declinedByName: string }) => {
    drawNoticeSeqRef.current += 1;
    setDrawDeclinedNotice({
      id: drawNoticeSeqRef.current,
      tableId: info.tableId,
      declinedByName: info.declinedByName,
    });
    setMobileDrawer('board');
  }, []);

  const handleTableOpened = useCallback((_role: 'player' | 'spectator') => {
    setNav('play');
    setReplayRecord(null);
    setBoardStartPromptOpen(false);
    setSettlementReadyTableId(null);
    setDismissedSettlementTableId(null);
    setViewPly(null);
    setCoachHintMove(null);
    setDrawDeclinedNotice(null);
    setPendingLocalMove(null);
    setMobileDrawer('board');
  }, []);

  const client = useChessClient(handleTableOpened, handleDrawDeclined);
  const activeTable = client.activeTable;

  useEffect(() => {
    if (!activeTable) {
      setDrawDeclinedNotice(null);
      setPendingLocalMove(null);
      prevTableRef.current = null;
      return;
    }
    setViewPly(null);
    setCoachHintMove(null);
    setBoardStartPromptOpen(false);
    setSettlementReadyTableId(null);
    setDismissedSettlementTableId(null);
    setDrawDeclinedNotice(null);
    setPendingLocalMove(null);
    setOrientation(activeTable.seats.b.playerId === client.playerId ? 'b' : 'w');
  }, [activeTable?.tableId, client.playerId]);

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

  useEffect(() => {
    setCoachHintMove(null);
    setPendingLocalMove((prev) =>
      prev && activeTable && prev.tableId === activeTable.tableId && prev.baseFen === activeTable.fen
        ? prev
        : null
    );
  }, [activeTable?.tableId, activeTable?.fen]);

  useEffect(() => {
    if (!client.actionPending) {
      setPendingLocalMove(null);
    }
  }, [client.actionPending]);

  const handleChangeLocale = (next: Locale) => {
    setLocale(next);
    saveLocale(next);
  };

  const toggleAssistFlag = (
    setter: Dispatch<SetStateAction<boolean>>,
    storageKey: string
  ) => {
    setter((prev) => {
      const next = !prev;
      try { localStorage.setItem(storageKey, String(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const toggleMoveGuides = () => toggleAssistFlag(setShowMoveGuides, ASSIST_GUIDES_KEY);
  const toggleThreatAlerts = () => toggleAssistFlag(setShowThreatAlerts, ASSIST_THREATS_KEY);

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
    if (nextNav === 'ranks') client.requestLeaderboard('elo');
    if (nextNav === 'history') client.requestHistory(40);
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
    if (activeTable) client.leaveTable(activeTable.tableId);
    setDismissedSettlementTableId(null);
    setViewPly(null);
    setReplayRecord(null);
    setOrientation(quickSide === 'black' ? 'b' : 'w');
    setNav('play');
    setMobileDrawer('board');
  };

  const showingHistoryReplay = nav === 'history' && replayRecord !== null;
  const showingActiveTable = Boolean(activeTable) && nav === 'play';
  const isIdleHomeBoard = nav === 'play' && !showingActiveTable;
  const activePly = activeTable ? (viewPly ?? activeTable.history.length) : 0;
  const isReviewing = activeTable !== null && viewPly !== null && viewPly < activeTable.history.length;

  const effectiveOptimisticMove =
    showingActiveTable &&
    activeTable &&
    !isReviewing &&
    pendingLocalMove &&
    pendingLocalMove.tableId === activeTable.tableId &&
    pendingLocalMove.baseFen === activeTable.fen
      ? pendingLocalMove
      : null;

  const displayedFen =
    showingHistoryReplay && replayRecord
      ? replayPly === 0
        ? replayRecord.initialFen
        : replayRecord.moves[replayPly - 1]?.fenAfter ?? replayRecord.finalFen
      : showingActiveTable && activeTable
        ? effectiveOptimisticMove
          ? effectiveOptimisticMove.fen
          : activePly === 0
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
      if (effectiveOptimisticMove) return effectiveOptimisticMove.lastMove;
      if (activePly === 0) return null;
      const m = activeTable.history[activePly - 1];
      return m ? { from: m.from, to: m.to } : null;
    }
    return null;
  }, [
    showingHistoryReplay, replayRecord, replayPly,
    showingActiveTable, activeTable, activePly, effectiveOptimisticMove,
  ]);

  const playerColor: ChessColor | null =
    showingActiveTable && activeTable
      ? activeTable.seats.w.playerId === client.playerId
        ? 'w'
        : activeTable.seats.b.playerId === client.playerId
          ? 'b'
          : null
      : null;

  useEffect(() => {
    const declinedBy = detectPvpDrawDeclined(prevTableRef.current, activeTable, playerColor);
    if (declinedBy && activeTable) {
      handleDrawDeclined({ tableId: activeTable.tableId, declinedByName: declinedBy });
    }
    if (activeTable && activeTable.status === 'active' && activeTable.drawOfferBy !== null) {
      setMobileDrawer('board');
    }
    if (!activeTable || activeTable.status !== 'active') {
      setDrawDeclinedNotice(null);
    }
    prevTableRef.current = activeTable;
  }, [activeTable, playerColor, handleDrawDeclined]);

  const drawModalState = resolveDrawModalState({
    showingActiveTable,
    activeTable,
    activeRole: client.activeRole,
    playerColor,
    drawDeclinedNotice,
  });
  const drawModalBlocksBoard = doesDrawModalBlockMoves(drawModalState);

  const actionsLocked = !client.connected || client.actionPending || client.roomTransitioning;

  const canInteractBoard =
    showingHistoryReplay
      ? false
      : showingActiveTable && activeTable
        ? client.activeRole === 'player' &&
          !actionsLocked &&
          !drawModalBlocksBoard &&
          !isReviewing &&
          activeTable.status === 'active' &&
          activeTable.countdownMs <= 0 &&
          playerColor !== null &&
          activeTable.turn === playerColor
        : false;

  const boardPlayerColor: ChessColor | null = showingActiveTable ? playerColor : null;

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
  const handleIdleBoardClick = useCallback(() => setBoardStartPromptOpen(true), []);
  const handleJumpToFinalPly = useCallback(() => {
    if (showingHistoryReplay && replayRecord) setReplayPly(replayRecord.moves.length);
    else if (showingActiveTable) setViewPly(null);
  }, [showingHistoryReplay, replayRecord, showingActiveTable]);
  const endgame = useEndgameOverlay({
    showingActiveTable, activeTable, activePly, showingHistoryReplay,
    replayRecord, replayPly, locale, onJumpToFinalPly: handleJumpToFinalPly,
  });

  const handleBoardMove = useCallback(
    (uci: string) => {
      if (!showingActiveTable || !activeTable || drawModalBlocksBoard) return;
      const preview =
        client.mode === 'live'
          ? computeOptimisticMovePreview(activeTable.tableId, activeTable.fen, uci)
          : null;
      const sent = client.sendTableAction(activeTable.tableId, { type: 'move', uci });
      if (sent && preview) {
        setPendingLocalMove(preview);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showingActiveTable, activeTable?.tableId, activeTable?.fen, drawModalBlocksBoard, client.mode]
  );

  const handleAcceptDraw = useCallback(() => {
    if (!activeTable) return;
    client.sendTableAction(activeTable.tableId, { type: 'accept_draw' });
  }, [activeTable, client]);

  const handleDeclineDraw = useCallback(() => {
    if (!activeTable) return;
    client.sendTableAction(activeTable.tableId, { type: 'decline_draw' });
  }, [activeTable, client]);

  const handleDismissDrawNotice = useCallback(() => {
    setDrawDeclinedNotice(null);
  }, []);

  const handleTriggerCoachHint = () => {
    if (!showingActiveTable || !activeTable || !canInteractBoard) return;
    if (activeTable.mode === 'pvp' && activeTable.rated) return;
    const uci = chooseBotMoveUci(activeTable.fen, 'club');
    if (uci && uci.length >= 4) {
      setCoachHintMove({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
      client.showToast(`${t.assist.hintToast}: ${uci.slice(0, 2)} → ${uci.slice(2, 4)}`);
    }
  };

  const material = useMemo(() => computeMaterialSummary(displayedFen), [displayedFen]);
  const topColor: ChessColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: ChessColor = orientation;

  const isSeatedPlayer =
    showingActiveTable && client.activeRole === 'player' && activeTable !== null && playerColor !== null;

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

  const buildHud = (color: ChessColor) => {
    const getProps = (seat: TableSeat, clockConfig: PlayerHudClockConfig | null) => ({
      seat,
      color,
      capturedPieces: color === 'w' ? material.capturedByWhite : material.capturedByBlack,
      materialAdvantage: color === 'w' ? material.whiteAdvantage : material.blackAdvantage,
      clockConfig,
    });
    if (showingHistoryReplay && replayRecord) {
      return getProps(color === 'w' ? replayRecord.white : replayRecord.black, null);
    }
    if (!showingActiveTable || !activeTable) return null;
    return getProps(activeTable.seats[color], {
      baseMs: color === 'w' ? activeTable.clocks.whiteMs : activeTable.clocks.blackMs,
      lastTickAtMs: activeTable.clocks.lastTickAtMs,
      running: activeTable.status === 'active' && activeTable.countdownMs <= 0 && activeTable.turn === color,
      unlimited: activeTable.timeControl.initialMs === 0,
    });
  };

  const topHudData = buildHud(topColor);
  const bottomHudData = buildHud(bottomColor);
  const mySettlement = activeTable?.ratingSettlement?.find((s) => s.playerId === client.playerId) ?? null;
  const incomingDrawOfferAlert =
    showingActiveTable &&
    activeTable !== null &&
    client.activeRole === 'player' &&
    activeTable.status === 'active' &&
    playerColor !== null &&
    activeTable.drawOfferBy !== null &&
    activeTable.drawOfferBy !== playerColor;

  return {
    locale, t, nav, modalOpen, setModalOpen, challengeTarget, setChallengeTarget,
    boardStartPromptOpen, setBoardStartPromptOpen, dockHighlighted, setDockHighlighted,
    triggerDockHighlight, orientation, mobileDrawer, setMobileDrawer,
    quickOpponent, setQuickOpponent, quickSide, quickClock, setQuickClock,
    setDismissedSettlementTableId, replayRecord, setReplayRecord, replayPly, setReplayPly,
    showMoveGuides, toggleMoveGuides, showThreatAlerts, toggleThreatAlerts,
    viewPly, setViewPly, client, activeTable, handleChangeLocale, handleSelectQuickSide,
    openModal, openDirectChallengeModal, handleNavChange, handleOpenHistoryReplay,
    handleConfirmReturnToPlay, showingHistoryReplay, showingActiveTable, isIdleHomeBoard,
    displayedFen, displayedLastMove, playerColor, actionsLocked, canInteractBoard,
    boardPlayerColor, threatSquares, activeHintMove, handleIdleBoardClick, handleBoardMove,
    handleTriggerCoachHint, showSettlementModal, isBoardScreen, inMatchOrReplay,
    topHudData, bottomHudData, mySettlement, incomingDrawOfferAlert,
    drawModalState, handleAcceptDraw, handleDeclineDraw, handleDismissDrawNotice,
    ...endgame,
    mobilePanelLabel: showingActiveTable || showingHistoryReplay ? t.common.moves : t.common.lobby,
    mobilePanelBadgeCount: showingActiveTable || showingHistoryReplay ? 0 : client.lobby.challenges.length,
  };
}
