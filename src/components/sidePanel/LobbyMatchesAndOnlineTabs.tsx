import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Eye, Plus, Swords, Users } from 'lucide-react';
import {
  TIME_CONTROLS,
  type LiveTableSummary,
  type OnlinePlayerSummary,
} from '../../shared/types';
import { isChallengeLevelAllowed } from '../../shared/league';
import {
  formatRelativeTime,
  formatTimeControlHuman,
  type TranslationDict,
} from '../../i18n/translations';
import { ChessPieceSvg } from '../ChessPieceSvg';
import type { ModalMode } from '../ChallengeModal';
import { PlayerAvatar } from '../PlayerAvatar';
import { getInitials, MATCHES_PER_PAGE, ONLINE_PER_PAGE } from './sidePanelHelpers';

interface LobbyMatchesTabProps {
  t: TranslationDict;
  liveTables: LiveTableSummary[];
  onWatchTable: (tableId: string) => void;
}

export const LobbyMatchesTab: React.FC<LobbyMatchesTabProps> = ({
  t,
  liveTables,
  onWatchTable,
}) => {
  const [matchesPage, setMatchesPage] = useState(0);

  const matchesTotalPages = Math.max(1, Math.ceil(liveTables.length / MATCHES_PER_PAGE));
  const safeMatchesPage = Math.min(matchesPage, matchesTotalPages - 1);
  const visibleMatches = liveTables.slice(
    safeMatchesPage * MATCHES_PER_PAGE,
    safeMatchesPage * MATCHES_PER_PAGE + MATCHES_PER_PAGE
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 mb-1.5">
        <p className="text-[11px] text-[#665C52] truncate min-w-0">{t.playPanel.matchesSub}</p>
        <span className="text-[11px] font-semibold text-[#665C52] tabular-nums whitespace-nowrap shrink-0">
          {liveTables.length} {t.watch.liveTablesCount}
        </span>
      </div>

      <div className="flex-1 min-h-0 flex flex-col divide-y divide-[#EAE0D0] overflow-hidden">
        {visibleMatches.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-3 rounded-xl border border-dashed border-[#D8CEBD] bg-[#F4EDE1]/55">
            <Eye className="w-5 h-5 text-[#8C7E71] mb-1.5" />
            <p className="text-xs font-semibold text-[#1F1A17]">{t.playPanel.noMatchesTitle}</p>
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
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2 min-w-0 leading-snug">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-3.5 h-3.5 inline-block shrink-0" title={t.common.white}>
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
                      <span className="w-3.5 h-3.5 inline-block shrink-0" title={t.common.black}>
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
  );
};

interface LobbyOnlineTabProps {
  t: TranslationDict;
  playerId: string;
  myLevel: number;
  relativeNow: number;
  sortedOnlinePlayers: OnlinePlayerSummary[];
  onOpenModal: (mode: ModalMode) => void;
  onChallengeOnlinePlayer: (target: OnlinePlayerSummary) => void;
  onToast: (message: string) => void;
}

export const LobbyOnlineTab: React.FC<LobbyOnlineTabProps> = ({
  t,
  playerId,
  myLevel,
  relativeNow,
  sortedOnlinePlayers,
  onOpenModal,
  onChallengeOnlinePlayer,
  onToast,
}) => {
  const [selectedOnlineId, setSelectedOnlineId] = useState<string | null>(null);
  const [onlinePage, setOnlinePage] = useState(0);

  const onlineTotalPages = Math.max(1, Math.ceil(sortedOnlinePlayers.length / ONLINE_PER_PAGE));
  const safeOnlinePage = Math.min(onlinePage, onlineTotalPages - 1);
  const visibleOnlinePlayers = sortedOnlinePlayers.slice(
    safeOnlinePage * ONLINE_PER_PAGE,
    safeOnlinePage * ONLINE_PER_PAGE + ONLINE_PER_PAGE
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 mb-1.5">
        <p className="text-[11px] text-[#665C52] truncate min-w-0">{t.playPanel.onlineSub}</p>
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
                <div className="relative shrink-0">
                  <PlayerAvatar
                    avatarUrl={u.avatarUrl}
                    alt={u.displayName}
                    fallbackText={getInitials(u.displayName)}
                    className={`w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold ${
                      isMe
                        ? 'bg-[#2A1713] border-[#C89F3C] text-[#FBF4E4]'
                        : 'bg-[#F4EDE1] border-[#D4C3A3] text-[#1F1A17]'
                    }`}
                  />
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
  );
};
