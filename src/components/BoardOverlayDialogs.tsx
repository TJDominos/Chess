import React from 'react';
import { Bot, Handshake, Route, Swords, X } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import type { DrawModalState } from '../shared/chessInteractionHelpers';
import type { EndgameExplanation } from '../shared/endgameExplanation';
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
  endgameExplanation?: EndgameExplanation | null;
  t: TranslationDict;
  onReturnToPlay: () => void;
  onReviewGame: () => void;
}

export const PostMatchSettlementDialog: React.FC<PostMatchSettlementDialogProps> = ({
  activeTable,
  playerColor,
  mySettlement,
  endgameExplanation = null,
  t,
  onReturnToPlay,
  onReviewGame,
}) => {
  const isMate = activeTable.status === 'checkmate';
  const isStalemate = activeTable.status === 'stalemate';
  const reviewCtaLabel =
    isMate && endgameExplanation?.hasVisualLines
      ? t.match.viewCheckmateLine
      : isStalemate && endgameExplanation?.hasVisualLines
        ? t.match.viewBoardReason
        : t.match.reviewGame;

  return (
  <div
    className="absolute inset-0 z-30 bg-transparent flex items-center justify-center p-3 sm:p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="settlement-card-title"
  >
    <div className="w-full max-w-[376px] bg-white border-2 border-[#D8B048] rounded-2xl shadow-[0_20px_56px_rgba(30,21,19,0.28)] p-4 flex flex-col gap-3">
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
        <p className="text-xs text-[#666057] mt-0.5">
          {getGameEndReason(activeTable.status, t)} · {activeTable.history.length} plies
        </p>
      </div>

      {/* Endgame Rule & Killing-Line Explanation */}
      {endgameExplanation && endgameExplanation.summary && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-left ${
            isMate
              ? 'bg-[#FDF3F2] border-[#E7C2BC]'
              : isStalemate
                ? 'bg-[#FEF9EC] border-[#E8D29B]'
                : 'bg-[#FAF7F2] border-[#E6DFD2]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span
              className={`text-[11px] font-bold tracking-wide ${
                isMate ? 'text-[#A82820]' : isStalemate ? 'text-[#9A6300]' : 'text-[#5C4E41]'
              }`}
            >
              {endgameExplanation.title}
            </span>
            {endgameExplanation.finalMoveBadge && (
              <span className="text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-white/85 border border-[#DDD4C5] text-[#1F1A17]">
                {endgameExplanation.finalMoveBadge}
              </span>
            )}
          </div>
          <p className="text-xs text-[#2B241E] leading-relaxed">{endgameExplanation.summary}</p>
          {endgameExplanation.ruleNote && (
            <p className="text-[11px] text-[#665C52] leading-snug mt-1.5 pt-1.5 border-t border-black/8">
              {endgameExplanation.ruleNote}
            </p>
          )}
        </div>
      )}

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
          className="w-full h-10 rounded-lg bg-[#F4F2EE] hover:bg-[#EAE5DC] border border-[#E4E0D8] text-[#1F1D1A] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
        >
          {endgameExplanation?.hasVisualLines && <Route className="w-3.5 h-3.5 text-[#6D271C]" />}
          <span>{reviewCtaLabel}</span>
        </button>
      </div>
    </div>
  </div>
  );
};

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

export interface DrawInteractionDialogProps {
  modalState: NonNullable<DrawModalState>;
  actionsDisabled: boolean;
  t: TranslationDict;
  onAcceptDraw: () => void;
  onDeclineDraw: () => void;
  onDismissNotice: () => void;
}

export const DrawInteractionDialog: React.FC<DrawInteractionDialogProps> = ({
  modalState,
  actionsDisabled,
  t,
  onAcceptDraw,
  onDeclineDraw,
  onDismissNotice,
}) => (
  <div
    className="absolute inset-0 z-30 bg-transparent flex items-center justify-center p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="draw-dialog-title"
  >
    <div className="w-full max-w-[348px] bg-white border-2 border-[#D8B048] rounded-2xl shadow-[0_20px_56px_rgba(30,21,19,0.32)] p-5 flex flex-col gap-4">
      <div className="flex flex-col items-center text-center gap-2">
        <div
          className={`w-11 h-11 rounded-xl flex items-center justify-center border ${
            modalState.kind === 'declined_notice'
              ? 'bg-[#FDF1EF] border-[#E7C2BC] text-[#B83A32]'
              : 'bg-[#FBF5E6] border-[#E2CA8C] text-[#6D271C]'
          }`}
        >
          <Handshake className="w-5 h-5" />
        </div>

        <h3 id="draw-dialog-title" className="text-lg font-bold text-[#1F1A17] leading-tight">
          {modalState.kind === 'incoming_offer'
            ? t.match.drawRequestTitle
            : modalState.kind === 'outgoing_pending'
              ? t.match.drawOfferSentTitle
              : t.match.drawDeclinedTitle}
        </h3>

        <p className="text-sm font-medium text-[#3A322C] leading-snug">
          {modalState.kind === 'incoming_offer'
            ? `${modalState.opponentName} · ${t.match.opponentOfferedDraw}`
            : modalState.kind === 'outgoing_pending'
              ? `${modalState.opponentName} · ${t.common.waiting}`
              : `${modalState.opponentName} ${t.match.drawDeclinedBy}`}
        </p>

        <p className="text-xs text-[#665C52] leading-relaxed">
          {modalState.kind === 'incoming_offer'
            ? t.match.drawRequestHint
            : modalState.kind === 'outgoing_pending'
              ? t.match.drawOfferSentSub
              : t.match.drawDeclinedHint}
        </p>
      </div>

      {modalState.kind === 'incoming_offer' && (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={actionsDisabled}
            onClick={onDeclineDraw}
            className="h-10 rounded-lg bg-[#F4F2EE] hover:bg-[#EAE5DC] border border-[#D8CEBD] text-[#1F1A17] text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t.match.declineDraw}
          </button>
          <button
            type="button"
            disabled={actionsDisabled}
            onClick={onAcceptDraw}
            className="h-10 rounded-lg bg-[#216342] hover:bg-[#184D32] text-[#FDFBF7] text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t.match.acceptDraw}
          </button>
        </div>
      )}

      {modalState.kind === 'declined_notice' && (
        <button
          type="button"
          onClick={onDismissNotice}
          className="w-full h-10 rounded-lg bg-[#6D271C] hover:bg-[#531C13] text-[#FBF4E4] text-sm font-semibold transition-colors"
        >
          {t.match.continueMatch}
        </button>
      )}
    </div>
  </div>
);
