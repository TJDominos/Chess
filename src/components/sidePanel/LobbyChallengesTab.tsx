import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Plus, Swords, X } from 'lucide-react';
import { TIME_CONTROLS, type LobbyChallenge } from '../../shared/types';
import { isChallengeLevelAllowed } from '../../shared/league';
import {
  formatRelativeTime,
  formatTimeControlHuman,
  type TranslationDict,
} from '../../i18n/translations';
import type { ModalMode } from '../ChallengeModal';
import { CHALLENGES_PER_PAGE, getInitials } from './sidePanelHelpers';

interface LobbyChallengesTabProps {
  t: TranslationDict;
  playerId: string;
  myLevel: number;
  relativeNow: number;
  challenges: LobbyChallenge[];
  onOpenModal: (mode: ModalMode) => void;
  onAcceptChallenge: (challengeId: string) => void;
  onCancelChallenge: (challengeId: string) => void;
  onDeclineChallenge: (challengeId: string) => void;
  onToast: (message: string) => void;
}

export const LobbyChallengesTab: React.FC<LobbyChallengesTabProps> = ({
  t,
  playerId,
  myLevel,
  relativeNow,
  challenges,
  onOpenModal,
  onAcceptChallenge,
  onCancelChallenge,
  onDeclineChallenge,
  onToast,
}) => {
  const [challengePage, setChallengePage] = useState(0);

  const chTotalPages = Math.max(1, Math.ceil(challenges.length / CHALLENGES_PER_PAGE));
  const safeChPage = Math.min(challengePage, chTotalPages - 1);
  const visibleChallenges = challenges.slice(
    safeChPage * CHALLENGES_PER_PAGE,
    safeChPage * CHALLENGES_PER_PAGE + CHALLENGES_PER_PAGE
  );

  return (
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
                      className={ch.allowSpectators ? 'text-[#216342]' : 'text-[#6D271C]'}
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
  );
};
