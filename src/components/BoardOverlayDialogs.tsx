import React from 'react';
import { Bot, Swords, X } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import type {
  ChessColor,
  GameStatus,
  RatingDeltaSummary,
  RoomTableSnapshot,
} from '../shared/types';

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

export interface PostMatchSettlementDialogProps {
  activeTable: RoomTableSnapshot;
  playerColor: ChessColor | null;
  mySettlement: RatingDeltaSummary | null;
  t: TranslationDict;
  onReturnToPlay: () => void;
  onReviewGame: () => void;
}

export const PostMatchSettlementDialog: React.FC<PostMatchSettlementDialogProps> = ({
  activeTable,
  playerColor,
  mySettlement,
  t,
  onReturnToPlay,
  onReviewGame,
}) => (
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
          {getGameEndReason(activeTable.status, t)} · {activeTable.history.length} plies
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

      {/* Elo Rating & Level Settlement */}
      {mySettlement && (
        <div className="grid grid-cols-2 gap-2 text-center tabular-nums">
          <div className="rounded-lg bg-[#F4F2EE] border border-[#E4E0D8] py-2 px-2.5">
            <div className="text-[11px] text-[#666057]">Elo</div>
            <div className="text-sm font-bold text-[#1F1D1A]">
              {mySettlement.eloAfter}{' '}
              <span className={mySettlement.eloDelta >= 0 ? 'text-[#2E7D52]' : 'text-[#C23B33]'}>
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
              Lv.{mySettlement.levelAfter} · {mySettlement.winRateAfter.toFixed(1)}%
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
          onClick={onReturnToPlay}
          className="w-full h-11 rounded-lg bg-[#6D271C] hover:bg-[#531C13] text-[#FBF4E4] text-sm font-semibold transition-colors"
        >
          {t.match.returnToPlay}
        </button>
        <button
          type="button"
          onClick={onReviewGame}
          className="w-full h-10 rounded-lg bg-[#F4F2EE] hover:bg-[#EAE5DC] border border-[#E4E0D8] text-[#1F1D1A] text-xs font-semibold transition-colors"
        >
          {t.match.reviewGame}
        </button>
      </div>
    </div>
  </div>
);

export interface IdleBoardStartDialogProps {
  t: TranslationDict;
  onClose: () => void;
  onPlayWithBot: () => void;
  onPostOnlineChallenge: () => void;
}

export const IdleBoardStartDialog: React.FC<IdleBoardStartDialogProps> = ({
  t,
  onClose,
  onPlayWithBot,
  onPostOnlineChallenge,
}) => (
  <div
    onClick={onClose}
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
          <p className="text-xs text-[#666057] mt-1">{t.playPanel.boardPromptSub}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.common.cancel}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#666057] hover:text-[#1F1D1A] hover:bg-[#F4F2EE] shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onPlayWithBot}
          className="w-full p-3.5 rounded-xl bg-[#216342] hover:bg-[#184D32] text-[#FDFBF7] text-left flex items-center gap-3 shadow-[0_6px_18px_rgba(33,99,66,0.22)] transition-all active:scale-[0.99]"
        >
          <span className="w-10 h-10 rounded-xl bg-white/14 border border-white/20 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-[#FBF4E4]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold leading-tight">{t.playPanel.boardPromptPlayTitle}</div>
            <div className="text-[11px] text-[#D7EDE0] mt-0.5 leading-snug">
              {t.playPanel.boardPromptPlaySub}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onPostOnlineChallenge}
          className="w-full p-3.5 rounded-xl bg-[#1E1513] hover:bg-[#2F2320] text-[#FBF4E4] text-left flex items-center gap-3 border border-[#D8B048]/35 shadow-[0_6px_18px_rgba(30,21,19,0.18)] transition-all active:scale-[0.99]"
        >
          <span className="w-10 h-10 rounded-xl bg-[#D8B048]/18 border border-[#D8B048]/40 flex items-center justify-center shrink-0">
            <Swords className="w-5 h-5 text-[#F3D27A]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold leading-tight">{t.playPanel.boardPromptOnlineTitle}</div>
            <div className="text-[11px] text-[#D6C9B8] mt-0.5 leading-snug">
              {t.playPanel.boardPromptOnlineSub}
            </div>
          </div>
        </button>
      </div>
    </div>
  </div>
);
