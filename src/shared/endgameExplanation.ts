import type { PieceSymbol } from 'chess.js';
import type { Locale } from '../i18n/types';
import type { ChessColor, GameStatus } from './types';
import {
  analyzeEndgameGeometry,
  EMPTY_ENDGAME_OVERLAY,
  type EndgameBoardOverlay,
  type PieceSquareInfo,
} from './endgameGeometry';

export interface EndgameExplanation {
  title: string;
  finalMoveBadge: string | null;
  summary: string;
  ruleNote: string;
  hasVisualLines: boolean;
  overlay: EndgameBoardOverlay;
}

const PIECE_NAMES: Record<Locale, Record<PieceSymbol, string>> = {
  zh: { k: '王', q: '后', r: '车', b: '象', n: '马', p: '兵' },
  en: { k: 'King', q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight', p: 'Pawn' },
  es: { k: 'Rey', q: 'Dama', r: 'Torre', b: 'Alfil', n: 'Caballo', p: 'Peón' },
  fr: { k: 'Roi', q: 'Dame', r: 'Tour', b: 'Fou', n: 'Cavalier', p: 'Pion' },
};

const SIDE_NAMES: Record<Locale, Record<ChessColor, string>> = {
  zh: { w: '白方', b: '黑方' },
  en: { w: 'White', b: 'Black' },
  es: { w: 'Blancas', b: 'Negras' },
  fr: { w: 'Blancs', b: 'Noirs' },
};

function formatPieceList(pieces: ReadonlyArray<PieceSquareInfo>, locale: Locale): string {
  const names = PIECE_NAMES[locale];
  const sep = locale === 'zh' ? '、' : ', ';
  return pieces.map((p) => `${names[p.type]}(${p.square})`).join(sep);
}

function formatMoveBadge(plyCount: number, lastMoveSan?: string | null): string | null {
  if (!lastMoveSan || plyCount <= 0) return null;
  const moveNo = Math.ceil(plyCount / 2);
  const isBlack = plyCount % 2 === 0;
  return isBlack ? `${moveNo}... ${lastMoveSan}` : `${moveNo}. ${lastMoveSan}`;
}

/**
 * Generates a localized, position-specific explanation of WHY the game ended
 * (exact checkmate killing piece & escape blockade, stalemate trapped King & cutoff pieces,
 * insufficient material breakdown, repetition, 50-move, timeout, or resignation)
 * alongside board overlay data for visualizing killing/cutoff lines.
 */
export function buildEndgameExplanation(params: {
  fen: string;
  status: GameStatus;
  winner: ChessColor | null;
  locale: Locale;
  lastMoveSan?: string | null;
  plyCount?: number;
}): EndgameExplanation {
  const { fen, status, winner, locale, lastMoveSan = null, plyCount = 0 } = params;
  const finalMoveBadge = formatMoveBadge(plyCount, lastMoveSan);
  const side = SIDE_NAMES[locale];

  if (status === 'active') {
    return {
      title: '',
      finalMoveBadge: null,
      summary: '',
      ruleNote: '',
      hasVisualLines: false,
      overlay: EMPTY_ENDGAME_OVERLAY,
    };
  }

  const geo = analyzeEndgameGeometry(fen, status);
  const hasVisualLines = geo.overlay.arrows.length > 0 || geo.overlay.sealedSquares.length > 0;

  if (status === 'checkmate') {
    const winSide = winner ? side[winner] : side.w;
    const loseColor: ChessColor = winner === 'w' ? 'b' : 'w';
    const loseSide = side[loseColor];
    const kingSq = geo.kingSquare ?? '?';
    const checkers = formatPieceList(geo.directCheckers, locale);
    const sealed = geo.sealedSquares.join(', ');
    const cutoffNames = formatPieceList(geo.cutoffPieces, locale);

    if (locale === 'zh') {
      const escapeClause = sealed
        ? cutoffNames
          ? `周围逃生格(${sealed})被${cutoffNames}等棋子封锁`
          : `周围逃生格(${sealed})均在攻击范围内`
        : '周围已被己方棋子堵死';
      return {
        title: '将杀判定',
        finalMoveBadge,
        summary: checkers
          ? `${winSide}${checkers}直接将军${loseSide}王(${kingSq})，且${escapeClause}，无法逃脱、吃掉攻击子或垫子解将。`
          : `${loseSide}王(${kingSq})处于被将军状态且无任何合法解将走法，${winSide}将杀获胜。`,
        ruleNote: '红线为直接将杀路线，橙线与高亮格显示被封锁的逃生路径。',
        hasVisualLines,
        overlay: geo.overlay,
      };
    }

    if (locale === 'es') {
      return {
        title: 'Explicación del Jaque Mate',
        finalMoveBadge,
        summary: checkers
          ? `${winSide} da jaque al Rey de ${loseSide} (${kingSq}) con ${checkers}${sealed ? ` y sella las casillas de escape (${sealed})` : ''}, sin jugada legal para salvarse.`
          : `El Rey de ${loseSide} (${kingSq}) está en jaque sin ninguna jugada legal de defensa.`,
        ruleNote: 'Las flechas rojas muestran la línea de mate; las ámbar señalan las casillas bloqueadas.',
        hasVisualLines,
        overlay: geo.overlay,
      };
    }

    if (locale === 'fr') {
      return {
        title: 'Explication du Mat',
        finalMoveBadge,
        summary: checkers
          ? `${winSide} attaque le Roi des ${loseSide} (${kingSq}) avec ${checkers}${sealed ? ` et contrôle les cases de fuite (${sealed})` : ''}, sans aucune défense légale.`
          : `Le Roi des ${loseSide} (${kingSq}) est en échec sans aucun coup légal pour parer.`,
        ruleNote: 'Les flèches rouges tracent la ligne de mat ; les ambrées montrent les cases condamnées.',
        hasVisualLines,
        overlay: geo.overlay,
      };
    }

    const escapeEn = sealed
      ? cutoffNames
        ? `escape squares (${sealed}) are cut off by ${cutoffNames}`
        : `escape squares (${sealed}) remain under attack`
      : 'all adjacent squares are blocked by its own pieces';
    return {
      title: 'Checkmate Line',
      finalMoveBadge,
      summary: checkers
        ? `${winSide} checks ${loseSide}'s King (${kingSq}) with ${checkers}, while ${escapeEn} — no legal capture, block, or escape exists.`
        : `${loseSide}'s King (${kingSq}) is in check with zero legal escapes — ${winSide} wins by checkmate.`,
      ruleNote: 'Red arrows mark the direct checkmate line; amber arrows highlight sealed escape squares.',
      hasVisualLines,
      overlay: geo.overlay,
    };
  }

  if (status === 'stalemate') {
    const trappedSide = geo.trappedColor ? side[geo.trappedColor] : side.b;
    const kingSq = geo.kingSquare ?? '?';
    const sealed = geo.sealedSquares.join(', ');
    const cutoffs = formatPieceList(geo.cutoffPieces, locale);

    if (locale === 'zh') {
      const pieceClause = geo.hasBlockedOtherPieces ? '其余棋子也全部被堵住无法移动' : '且场上没有其他可移动的棋子';
      return {
        title: '逼和平局（无子可动）',
        finalMoveBadge,
        summary: `轮到${trappedSide}走棋，${trappedSide}王(${kingSq})并未被将军，但周围逃生格(${sealed || '邻格'})全被${cutoffs || '敌方棋子'}封锁，${pieceClause}。`,
        ruleNote: 'FIDE 规则：未被将军却无任何合法走法时，无论双方子力差距多大，立即判和。',
        hasVisualLines,
        overlay: geo.overlay,
      };
    }

    if (locale === 'es') {
      return {
        title: 'Tablas por Ahogado',
        finalMoveBadge,
        summary: `Es turno de ${trappedSide}: su Rey (${kingSq}) NO está en jaque, pero las casillas (${sealed}) están controladas por ${cutoffs || 'el rival'} y ninguna otra pieza puede moverse.`,
        ruleNote: 'Regla FIDE: sin estar en jaque y sin jugadas legales disponibles, la partida es tablas inmediatas.',
        hasVisualLines,
        overlay: geo.overlay,
      };
    }

    if (locale === 'fr') {
      return {
        title: 'Pat (Aucun Coup Légal)',
        finalMoveBadge,
        summary: `Trait aux ${trappedSide} : leur Roi (${kingSq}) n'est PAS en échec, mais les cases (${sealed}) sont contrôlées par ${cutoffs || "l'adversaire"} et aucune autre pièce ne peut bouger.`,
        ruleNote: 'Règle FIDE : sans échec mais sans aucun coup légal possible, la partie est déclarée nulle.',
        hasVisualLines,
        overlay: geo.overlay,
      };
    }

    return {
      title: 'Draw by Stalemate',
      finalMoveBadge,
      summary: `${trappedSide} to move: the King (${kingSq}) is NOT in check, yet every escape square (${sealed}) is controlled by ${cutoffs || 'enemy pieces'} and no other legal move exists.`,
      ruleNote: 'FIDE Rule: When the side to move is not in check and has zero legal moves, the game is an immediate draw regardless of material.',
      hasVisualLines,
      overlay: geo.overlay,
    };
  }

  if (status === 'draw_insufficient') {
    const mat = geo.materialCode || 'K vs K';
    if (locale === 'zh') {
      return {
        title: '子力不足和棋',
        finalMoveBadge,
        summary: `当前双方剩余子力为 ${mat}，按照国际象棋规则，任何走法组合都无法将杀对方。`,
        ruleNote: 'FIDE 规则：单王、王+单马、王+单象或同色格单象残局自动判和。',
        hasVisualLines: false,
        overlay: EMPTY_ENDGAME_OVERLAY,
      };
    }
    return {
      title: locale === 'es' ? 'Material Insuficiente' : locale === 'fr' ? 'Matériel Insuffisant' : 'Insufficient Material',
      finalMoveBadge,
      summary:
        locale === 'es'
          ? `Material restante (${mat}): ninguna secuencia legal puede producir jaque mate.`
          : locale === 'fr'
            ? `Matériel restant (${mat}) : aucune suite légale ne permet de faire échec et mat.`
            : `Remaining material (${mat}) cannot force checkmate by any legal sequence.`,
      ruleNote:
        locale === 'es'
          ? 'Regla FIDE: Rey solo, Rey+Alfil o Rey+Caballo contra Rey son tablas automáticas.'
          : locale === 'fr'
            ? 'Règle FIDE : Roi seul, Roi+Fou ou Roi+Cavalier contre Roi entraînent la nulle.'
            : 'FIDE Rule: K vs K, K+B vs K, K+N vs K, or same-colored bishops are automatic draws.',
      hasVisualLines: false,
      overlay: EMPTY_ENDGAME_OVERLAY,
    };
  }

  if (status === 'draw_repetition') {
    return {
      title: locale === 'zh' ? '三次重复局面和棋' : locale === 'es' ? 'Triple Repetición' : locale === 'fr' ? 'Triple Répétition' : 'Threefold Repetition',
      finalMoveBadge,
      summary:
        locale === 'zh'
          ? '完全相同的棋盘局面（含行棋方与易位/过路兵权限）已累计出现 3 次，自动判和。'
          : locale === 'es'
            ? 'La misma posición exacta (con mismo turno y derechos) se repitió 3 veces.'
            : locale === 'fr'
              ? 'La même position exacte (même trait et mêmes droits) s’est répétée 3 fois.'
              : 'The exact same board position (including turn and castling rights) occurred 3 times.',
      ruleNote:
        locale === 'zh'
          ? 'FIDE 规则：同一局面重复出现三次即构成和棋。'
          : 'FIDE Rule: Three identical positions trigger a draw by repetition.',
      hasVisualLines: false,
      overlay: EMPTY_ENDGAME_OVERLAY,
    };
  }

  if (status === 'draw_fifty_move') {
    return {
      title: locale === 'zh' ? '50 回合规则和棋' : locale === 'es' ? 'Regla de 50 Jugadas' : locale === 'fr' ? 'Règle des 50 Coups' : '50-Move Rule Draw',
      finalMoveBadge,
      summary:
        locale === 'zh'
          ? '双方已连续 50 回合（100 步）既没有吃子也没有移动任何兵，自动判和。'
          : locale === 'es'
            ? 'Se jugaron 50 movimientos seguidos sin capturas ni avances de peón.'
            : locale === 'fr'
              ? '50 coups consécutifs ont été joués sans prise ni poussée de pion.'
              : '50 consecutive full moves passed with no capture and no pawn move.',
      ruleNote:
        locale === 'zh'
          ? 'FIDE 规则：连续 50 回合无吃子且无动兵即判和。'
          : 'FIDE Rule: 50 moves by each side without a capture or pawn advance ends in a draw.',
      hasVisualLines: false,
      overlay: EMPTY_ENDGAME_OVERLAY,
    };
  }

  if (status === 'draw_agreement') {
    return {
      title: locale === 'zh' ? '双方协议和棋' : locale === 'es' ? 'Tablas por Acuerdo' : locale === 'fr' ? 'Nulle par Accord' : 'Draw by Agreement',
      finalMoveBadge,
      summary:
        locale === 'zh'
          ? '双方均已同意和棋提议，本局平局结束。'
          : locale === 'es'
            ? 'Ambos jugadores aceptaron las tablas.'
            : locale === 'fr'
              ? 'Les deux joueurs ont accepté la partie nulle.'
              : 'Both players mutually agreed to end the match in a draw.',
      ruleNote: '',
      hasVisualLines: false,
      overlay: EMPTY_ENDGAME_OVERLAY,
    };
  }

  if (status === 'timeout') {
    const winSide = winner ? side[winner] : side.w;
    const loseSide = side[winner === 'w' ? 'b' : 'w'];
    return {
      title: locale === 'zh' ? '超时判负' : locale === 'es' ? 'Tiempo Agotado' : locale === 'fr' ? 'Temps Écoulé' : 'Victory on Time',
      finalMoveBadge,
      summary:
        locale === 'zh'
          ? `${loseSide}剩余思考时间耗尽（0:00），${winSide}按计时规则获胜。`
          : locale === 'es'
            ? `El reloj de ${loseSide} llegó a 0:00; ganan ${winSide}.`
            : locale === 'fr'
              ? `Le temps des ${loseSide} est tombé à 0:00 ; les ${winSide} remportent la partie.`
              : `${loseSide}'s clock reached 0:00, awarding victory to ${winSide}.`,
      ruleNote: '',
      hasVisualLines: false,
      overlay: EMPTY_ENDGAME_OVERLAY,
    };
  }

  const winSide = winner ? side[winner] : side.w;
  const loseSide = side[winner === 'w' ? 'b' : 'w'];
  return {
    title: locale === 'zh' ? '认输结束' : locale === 'es' ? 'Rendición' : locale === 'fr' ? 'Abandon' : 'Victory by Resignation',
    finalMoveBadge,
    summary:
      locale === 'zh'
        ? `${loseSide}主动认输，${winSide}获得本局胜利。`
        : locale === 'es'
          ? `${loseSide} se rindió; ganan ${winSide}.`
          : locale === 'fr'
            ? `Les ${loseSide} ont abandonné ; les ${winSide} gagnent la partie.`
            : `${loseSide} resigned the match, awarding victory to ${winSide}.`,
    ruleNote: '',
    hasVisualLines: false,
    overlay: EMPTY_ENDGAME_OVERLAY,
  };
}
