import React, { useEffect, useState } from 'react';
import type { ChessColor } from '../shared/types';
import {
  MOVE_ROW_PITCH_PX,
  type BoardSidePanelProps,
  type NavSection,
} from './sidePanel/sidePanelHelpers';
import { PlayerHeaderCard } from './sidePanel/SidePanelChrome';
import { ReplaySidePanel } from './sidePanel/ReplaySidePanel';
import { ActiveMatchSidePanel } from './sidePanel/ActiveMatchSidePanel';
import { LobbyChallengesTab } from './sidePanel/LobbyChallengesTab';
import { LobbyMatchesTab, LobbyOnlineTab } from './sidePanel/LobbyMatchesAndOnlineTabs';

export type { NavSection };

export const BoardSidePanel: React.FC<BoardSidePanelProps> = ({
  nav,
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
  const [lobbyTab, setLobbyTab] = useState<'challenges' | 'matches' | 'online'>('challenges');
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

  if (nav === 'history' && replayRecord) {
    return (
      <ReplaySidePanel
        t={t}
        playerId={playerId}
        replayRecord={replayRecord}
        replayPly={replayPly}
        movesPerPage={movesPerPage}
        setMoveListNode={setMoveListNode}
        onSetReplayPly={onSetReplayPly}
        onExitReplay={onExitReplay}
        onToast={onToast}
      />
    );
  }

  if (activeTable && nav === 'play') {
    return (
      <ActiveMatchSidePanel
        t={t}
        playerId={playerId}
        activeTable={activeTable}
        activeRole={activeRole}
        playerColor={playerColor}
        viewPly={viewPly}
        movesPerPage={movesPerPage}
        setMoveListNode={setMoveListNode}
        onSetViewPly={onSetViewPly}
        showMoveGuides={showMoveGuides}
        onToggleMoveGuides={onToggleMoveGuides}
        showThreatAlerts={showThreatAlerts}
        onToggleThreatAlerts={onToggleThreatAlerts}
        onTriggerCoachHint={onTriggerCoachHint}
        onToggleTableSpectators={onToggleTableSpectators}
        actionsDisabled={actionsDisabled}
        onAction={onAction}
        onReturnToPlay={onReturnToPlay}
        onToast={onToast}
      />
    );
  }

  const myLevel = profile?.level ?? 0;
  const relevantChallenges = lobby.challenges.filter(
    (ch) => !ch.targetPlayerId || ch.targetPlayerId === playerId || ch.creatorId === playerId
  );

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

  return (
    <aside className="w-full h-full bg-[#FDFBF7] border border-[#D8CEBD] rounded-2xl shadow-[0_10px_28px_rgba(30,21,19,0.08)] p-4 flex flex-col justify-between gap-2.5 min-h-0 overflow-hidden">
      <PlayerHeaderCard
        profile={profile}
        t={t}
        onUpdateName={onUpdateName}
        onNavigateRanks={onNavigateRanks}
      />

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

      {lobbyTab === 'challenges' ? (
        <LobbyChallengesTab
          t={t}
          playerId={playerId}
          myLevel={myLevel}
          relativeNow={relativeNow}
          challenges={relevantChallenges}
          onOpenModal={onOpenModal}
          onAcceptChallenge={onAcceptChallenge}
          onCancelChallenge={onCancelChallenge}
          onDeclineChallenge={onDeclineChallenge}
          onToast={onToast}
        />
      ) : lobbyTab === 'matches' ? (
        <LobbyMatchesTab t={t} liveTables={lobby.liveTables} onWatchTable={onWatchTable} />
      ) : (
        <LobbyOnlineTab
          t={t}
          playerId={playerId}
          myLevel={myLevel}
          relativeNow={relativeNow}
          sortedOnlinePlayers={sortedOnlinePlayers}
          onOpenModal={onOpenModal}
          onChallengeOnlinePlayer={onChallengeOnlinePlayer}
          onToast={onToast}
        />
      )}
    </aside>
  );
};
