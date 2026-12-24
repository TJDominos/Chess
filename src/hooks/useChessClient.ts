import { useCallback, useEffect, useRef, useState } from 'react';
import { getBackendMode } from '../config/backendMode';
import type { ChessActionPayload } from '../shared/types';
import {
  createEmptyLobbySnapshot,
  type ChessBackendState,
  type CreateChallengeInput,
  type IChessBackendClient,
  type OpenBotTableInput,
} from '../services/contracts/chessBackendContract';
import { loadChessBackendClient } from '../services/createChessBackend';

function createInitialClientState(): ChessBackendState {
  const mode = getBackendMode();
  return {
    mode,
    playerId: '',
    connected: false,
    connectionError: null,
    profile: null,
    lobby: createEmptyLobbySnapshot(),
    leaderboard: [],
    history: [],
    historyStatus: 'idle',
    historyError: null,
    activeTable: null,
    activeRole: 'player',
    actionPending: false,
    pendingActionId: null,
    roomTransitioning: false,
    shellStatus: {
      sdkVersion: '0.18.0',
      mode,
      embedded: false,
      runtimeConnected: false,
      gameId: null,
      hostOrigin: null,
      bridgeActive: false,
    },
    roomSdkStatus: 'idle',
    recordedFrames: [],
  };
}

export function useChessClient(
  onTableOpened?: (role: 'player' | 'spectator') => void,
  onDrawDeclined?: (info: { tableId: string; declinedByName: string }) => void
) {
  const clientRef = useRef<IChessBackendClient | null>(null);
  const onTableOpenedRef = useRef(onTableOpened);
  onTableOpenedRef.current = onTableOpened;
  const onDrawDeclinedRef = useRef(onDrawDeclined);
  onDrawDeclinedRef.current = onDrawDeclined;

  const [state, setState] = useState<ChessBackendState>(createInitialClientState);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let instance: IChessBackendClient | null = null;

    void loadChessBackendClient({
      onStateChange: (nextState) => {
        if (!cancelled) {
          setState(nextState);
        }
      },
      onTableOpened: (role) => {
        if (!cancelled) {
          onTableOpenedRef.current?.(role);
        }
      },
      onNotice: (msg) => {
        if (!cancelled) {
          showToast(msg);
        }
      },
      onDrawDeclined: (info) => {
        if (!cancelled) {
          onDrawDeclinedRef.current?.(info);
        }
      },
    }).then((loaded) => {
      if (cancelled) {
        loaded.dispose();
        return;
      }
      instance = loaded;
      clientRef.current = loaded;
      setState(loaded.getState());
      loaded.start();
    });

    return () => {
      cancelled = true;
      clientRef.current = null;
      instance?.dispose();
    };
  }, [showToast]);

  const updateDisplayName = useCallback((displayName: string) => {
    clientRef.current?.updateDisplayName(displayName);
  }, []);

  const createChallenge = useCallback((opts: CreateChallengeInput) => {
    clientRef.current?.createChallenge(opts);
  }, []);

  const cancelChallenge = useCallback((challengeId: string) => {
    clientRef.current?.cancelChallenge(challengeId);
  }, []);

  const declineChallenge = useCallback((challengeId: string) => {
    clientRef.current?.declineChallenge(challengeId);
  }, []);

  const acceptChallenge = useCallback((challengeId: string) => {
    clientRef.current?.acceptChallenge(challengeId);
  }, []);

  const openBotTable = useCallback((opts: OpenBotTableInput) => {
    clientRef.current?.openBotTable(opts);
  }, []);

  const setTableSpectators = useCallback((tableId: string, allowSpectators: boolean) => {
    clientRef.current?.setTableSpectators(tableId, allowSpectators);
  }, []);

  const joinTable = useCallback((tableId: string) => {
    clientRef.current?.joinTable(tableId);
  }, []);

  const leaveTable = useCallback((tableId: string) => {
    clientRef.current?.leaveTable(tableId);
  }, []);

  const sendTableAction = useCallback((tableId: string, action: ChessActionPayload): boolean => {
    return clientRef.current?.sendTableAction(tableId, action) ?? false;
  }, []);

  const requestLeaderboard = useCallback((sortBy: 'elo' | 'seasonScore') => {
    clientRef.current?.requestLeaderboard(sortBy);
  }, []);

  const requestHistory = useCallback((limit = 40) => {
    clientRef.current?.requestHistory(limit);
  }, []);

  const loadMatchReplay = useCallback(async (matchId: string) => {
    if (!clientRef.current?.loadMatchReplay) return null;
    return clientRef.current.loadMatchReplay(matchId);
  }, []);

  return {
    mode: state.mode,
    playerId: state.playerId,
    connected: state.connected,
    connectionError: state.connectionError,
    profile: state.profile,
    lobby: state.lobby,
    leaderboard: state.leaderboard,
    history: state.history,
    historyStatus: state.historyStatus,
    historyError: state.historyError,
    activeTable: state.activeTable,
    activeRole: state.activeRole,
    actionPending: state.actionPending,
    pendingActionId: state.pendingActionId,
    roomTransitioning: state.roomTransitioning,
    toast,
    showToast,
    shellStatus: state.shellStatus,
    roomSdkStatus: state.roomSdkStatus,
    recordedFrames: state.recordedFrames,
    updateDisplayName,
    createChallenge,
    cancelChallenge,
    declineChallenge,
    acceptChallenge,
    openBotTable,
    setTableSpectators,
    joinTable,
    leaveTable,
    sendTableAction,
    requestLeaderboard,
    requestHistory,
    loadMatchReplay,
  };
}
