import type {
  BotLevel,
  ChessActionPayload,
  LobbySnapshot,
  MatchHistoryRecord,
  OnlinePlayerSummary,
  PlayerProfile,
  RoomTableSnapshot,
  SidePreference,
  TimeControlId,
} from '../../shared/types';
import type { Locale, TranslationDict } from '../../i18n/translations';
import type { EndgameExplanation } from '../../shared/endgameExplanation';
import type { ModalMode } from '../ChallengeModal';

export type NavSection = 'play' | 'ranks' | 'history';

export interface BoardSidePanelProps {
  nav: NavSection;
  locale: Locale;
  t: TranslationDict;
  profile: PlayerProfile | null;
  playerId: string;
  lobby: LobbySnapshot;
  activeTable: RoomTableSnapshot | null;
  activeRole: 'player' | 'spectator';
  viewPly: number | null;
  onSetViewPly: (ply: number | null) => void;
  showMoveGuides: boolean;
  onToggleMoveGuides: () => void;
  showThreatAlerts: boolean;
  onToggleThreatAlerts: () => void;
  onTriggerCoachHint: () => void;
  onUpdateName: (name: string) => void;
  onOpenModal: (mode: ModalMode) => void;
  onChallengeOnlinePlayer: (target: OnlinePlayerSummary) => void;
  onAcceptChallenge: (challengeId: string) => void;
  onCancelChallenge: (challengeId: string) => void;
  onDeclineChallenge: (challengeId: string) => void;
  onOpenBotTable: (opts: {
    botLevel: BotLevel;
    timeControlId: TimeControlId;
    sidePreference: SidePreference;
    rated: boolean;
  }) => void;
  onWatchTable: (tableId: string) => void;
  onToggleTableSpectators?: (tableId: string, allowSpectators: boolean) => void;
  actionsDisabled?: boolean;
  onAction: (tableId: string, action: ChessActionPayload) => void;
  onNavigateRanks: () => void;
  onToast: (message: string) => void;
  onReturnToPlay?: () => void;
  replayRecord?: MatchHistoryRecord | null;
  replayPly?: number;
  onSetReplayPly?: (ply: number) => void;
  onExitReplay?: () => void;
  endgameExplanation?: EndgameExplanation | null;
  showEndgameLines?: boolean;
  onToggleEndgameLines?: () => void;
}

export const MOVE_ROW_PITCH_PX = 28; // h-6.5 (26px) row + 2px gap
export const MATCHES_PER_PAGE = 4;
export const CHALLENGES_PER_PAGE = 5;
export const ONLINE_PER_PAGE = 6;

export function getLocalizedMatchStatus(table: RoomTableSnapshot, t: TranslationDict): string {
  switch (table.status) {
    case 'active':
      return table.turn === 'w' ? t.match.whiteToMove : t.match.blackToMove;
    case 'checkmate':
      return `${t.match.checkmate} · ${table.winner === 'w' ? t.match.whiteWins : t.match.blackWins}`;
    case 'timeout':
      return `${t.match.timeout} · ${table.winner === 'w' ? t.match.whiteWins : t.match.blackWins}`;
    case 'resigned':
      return `${t.match.resigned} · ${table.winner === 'w' ? t.match.whiteWins : t.match.blackWins}`;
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
  }
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'PL';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

/**
 * Copies text reliably inside both top-level pages and restricted iframes.
 * Tries the async Clipboard API first, then falls back to an offscreen textarea + execCommand('copy').
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback (common inside cross-origin iframes)
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(ta);
    return copied;
  } catch {
    return false;
  }
}
