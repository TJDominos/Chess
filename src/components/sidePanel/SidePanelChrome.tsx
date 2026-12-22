import React, { useState } from 'react';
import { Check, Edit2, HelpCircle, Lightbulb, X } from 'lucide-react';
import type { ChessColor, PlayerProfile, RoomTableSnapshot } from '../../shared/types';
import { DEFAULT_STARTING_ELO } from '../../shared/league';
import type { TranslationDict } from '../../i18n/translations';
import { PlayerAvatar } from '../PlayerAvatar';
import { getInitials } from './sidePanelHelpers';

interface PlayerHeaderCardProps {
  profile: PlayerProfile | null;
  t: TranslationDict;
  onUpdateName: (name: string) => void;
  onNavigateRanks: () => void;
}

export const PlayerHeaderCard: React.FC<PlayerHeaderCardProps> = ({
  profile,
  t,
  onUpdateName,
  onNavigateRanks,
}) => {
  const [showStatsLegend, setShowStatsLegend] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const level = profile?.level ?? 0;
  const tierTitle = t.tiers[level] ?? profile?.title ?? 'Beginner';
  const totalGames = profile ? profile.wins + profile.draws + profile.losses : 0;
  const displayName = profile?.displayName ?? t.common.connecting;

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

  return (
    <div className="shrink-0 -mx-4 -mt-4 px-4 pt-4 pb-3.5 bg-[#F4EDE1] border-b border-[#E0D5C3] rounded-t-2xl flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <PlayerAvatar
            avatarUrl={profile?.avatarUrl}
            alt={displayName}
            fallbackText={getInitials(displayName)}
            className="w-8 h-8 rounded-full bg-[#2A1713] border border-[#C89F3C] flex items-center justify-center text-xs font-bold text-[#FBF4E4] shrink-0 shadow-xs"
          />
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

interface BeginnerAssistBarProps {
  inMatch: boolean;
  t: TranslationDict;
  activeTable: RoomTableSnapshot | null;
  activeRole: 'player' | 'spectator';
  playerColor: ChessColor | null;
  showMoveGuides: boolean;
  onToggleMoveGuides: () => void;
  showThreatAlerts: boolean;
  onToggleThreatAlerts: () => void;
  onTriggerCoachHint: () => void;
}

export const BeginnerAssistBar: React.FC<BeginnerAssistBarProps> = ({
  inMatch,
  t,
  activeTable,
  activeRole,
  playerColor,
  showMoveGuides,
  onToggleMoveGuides,
  showThreatAlerts,
  onToggleThreatAlerts,
  onTriggerCoachHint,
}) => {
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
