import React, { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import {
  TIME_CONTROL_LIST,
  type OnlinePlayerSummary,
  type OpponentMode,
  type SidePreference,
  type TimeControlId,
} from '../shared/types';
import { formatTimeControlHuman, type TranslationDict } from '../i18n/translations';

export type ModalMode = 'challenge';

interface ChallengeModalProps {
  open: boolean;
  targetPlayer?: OnlinePlayerSummary | null;
  t: TranslationDict;
  onClose: () => void;
  onCreateChallenge: (opts: {
    timeControlId: TimeControlId;
    sidePreference: SidePreference;
    opponentMode: OpponentMode;
    rated: boolean;
    allowSpectators: boolean;
    targetPlayerId?: string;
  }) => void;
}

export const ChallengeModal: React.FC<ChallengeModalProps> = ({
  open,
  targetPlayer = null,
  t,
  onClose,
  onCreateChallenge,
}) => {
  const [timeControlId, setTimeControlId] = useState<TimeControlId>('5+0');
  const [sidePreference, setSidePreference] = useState<SidePreference>('random');
  const [rated, setRated] = useState<boolean>(true);
  const [allowSpectators, setAllowSpectators] = useState<boolean>(true);

  if (!open) return null;

  const isDirectChallenge = Boolean(targetPlayer);

  const handleSubmit = () => {
    onCreateChallenge({
      timeControlId,
      sidePreference,
      opponentMode: 'human',
      rated,
      allowSpectators,
      targetPlayerId: targetPlayer?.playerId,
    });
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="challenge-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] bg-white rounded-xl border border-[#D8CEBD] shadow-[0_20px_56px_rgba(30,21,19,0.26)] overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E4E0D8]">
          <div className="min-w-0">
            <h2
              id="challenge-modal-title"
              className="text-lg font-semibold text-[#1F1D1A] leading-tight truncate"
            >
              {isDirectChallenge ? t.modal.titleDirectChallenge : t.modal.titleChallenge}
            </h2>
            <p className="text-xs text-[#666057] mt-1">
              {isDirectChallenge ? t.modal.subDirectChallenge : t.modal.subChallenge}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.cancel}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#666057] hover:text-[#1F1D1A] hover:bg-[#F4F2EE] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5">
          {/* Direct Target Summary (when challenging a specific online player) */}
          {isDirectChallenge && targetPlayer && (
            <div className="rounded-lg bg-[#FAF4E8] border border-[#DFCCA8] px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1F1A17] truncate">
                  {targetPlayer.displayName}
                </div>
                <div className="text-[11px] text-[#665C52] tabular-nums mt-0.5">
                  Lv.{targetPlayer.level} · {targetPlayer.elo} Elo ·{' '}
                  {targetPlayer.winRate.toFixed(0)}% ({targetPlayer.wins}W-{targetPlayer.draws}D-
                  {targetPlayer.losses}L)
                </div>
              </div>
              <span className="text-[11px] font-semibold text-[#2E6F4E] whitespace-nowrap shrink-0">
                {t.common.online}
              </span>
            </div>
          )}

          {/* Time Control Grid */}
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <label className="text-xs font-semibold text-[#3F3B35]">
                {t.modal.timeControl}
              </label>
              <span className="text-[11px] text-[#666057] truncate">
                {t.modal.timeControlHint}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {TIME_CONTROL_LIST.map((tc) => (
                <button
                  key={tc.id}
                  type="button"
                  onClick={() => setTimeControlId(tc.id)}
                  className={`py-2 px-1.5 rounded-lg border text-center transition-colors ${
                    timeControlId === tc.id
                      ? 'border-[#3B7A57] bg-[#3B7A57]/8 text-[#1F1D1A]'
                      : 'border-[#E4E0D8] bg-white text-[#3F3B35] hover:bg-[#F4F2EE]'
                  }`}
                >
                  <div className="text-xs font-semibold tabular-nums leading-tight truncate">
                    {formatTimeControlHuman(tc.initialMs, tc.incrementMs, t)}
                  </div>
                  <div className="text-[11px] text-[#666057] mt-0.5 truncate">
                    {t.categories[tc.category]}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Side Preference + Rated/Casual Mode */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3F3B35] mb-1.5">
                {t.modal.side}
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EFEAE0]">
                {(
                  [
                    { id: 'white', label: t.common.white },
                    { id: 'random', label: t.common.auto },
                    { id: 'black', label: t.common.black },
                  ] as const
                ).map((side) => {
                  const active = sidePreference === side.id;
                  const sideCls =
                    side.id === 'white'
                      ? active
                        ? 'border-[#1F1A17] bg-[#FFFFFF] text-[#1F1A17] ring-1 ring-[#C89F3C]/60 shadow-xs'
                        : 'border-[#CFC5B4] bg-[#FFFFFF] text-[#3E352D] hover:bg-[#FAF6EE]'
                      : side.id === 'black'
                        ? active
                          ? 'border-[#140E0C] bg-[#1C1412] text-[#FBF4E4] ring-1 ring-[#C89F3C]/75 shadow-xs'
                          : 'border-[#433732] bg-[#3B312C] text-[#EAE2D6] hover:bg-[#2A221F]'
                        : active
                          ? 'border-[#A67F24] bg-[#D4A63B] text-[#1E1513] shadow-xs'
                          : 'border-[#D6C39E] bg-[#EFE4CC] text-[#6A573B] hover:bg-[#E7D8B8]';
                  return (
                    <button
                      key={side.id}
                      type="button"
                      onClick={() => setSidePreference(side.id)}
                      className={`py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${sideCls}`}
                    >
                      {side.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3F3B35] mb-1.5">
                {t.modal.leagueMode}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#F4F2EE]">
                {[
                  { val: true, label: t.common.rated },
                  { val: false, label: t.common.casual },
                ].map((opt) => (
                  <button
                    key={String(opt.val)}
                    type="button"
                    onClick={() => setRated(opt.val)}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      rated === opt.val
                        ? opt.val
                          ? 'bg-[#216342] text-[#FDFBF7] shadow-xs'
                          : 'bg-[#6A5A49] text-[#FDFBF7] shadow-xs'
                        : 'text-[#666057] hover:text-[#1F1D1A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#666057] -mt-1.5 leading-snug">{t.modal.modeHint}</p>

          {/* Table Watch / Spectating Visibility */}
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label className="text-xs font-semibold text-[#3F3B35]">
                {t.modal.spectatingLabel}
              </label>
              <span className="text-[11px] text-[#666057] truncate">{t.modal.watchHint}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAllowSpectators(true)}
                aria-pressed={allowSpectators}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  allowSpectators
                    ? 'border-[#216342] bg-[#E5F2EB] text-[#184D32]'
                    : 'border-[#E4E0D8] bg-white text-[#666057] hover:bg-[#F4F2EE]'
                }`}
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>{t.modal.watchOpen}</span>
              </button>
              <button
                type="button"
                onClick={() => setAllowSpectators(false)}
                aria-pressed={!allowSpectators}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  !allowSpectators
                    ? 'border-[#6D271C] bg-[#F8EAE7] text-[#6D271C]'
                    : 'border-[#E4E0D8] bg-white text-[#666057] hover:bg-[#F4F2EE]'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
                <span>{t.modal.watchClosed}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="px-4 py-3 bg-[#F4F2EE] border-t border-[#E4E0D8] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#3F3B35] hover:text-[#1F1D1A] rounded-lg"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-5 py-2 text-sm font-semibold text-[#FBF4E4] bg-[#1A1614] hover:bg-[#2F2825] rounded-lg transition-colors whitespace-nowrap"
          >
            {isDirectChallenge ? t.modal.sendDirectBtn : t.modal.postChallengeBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
