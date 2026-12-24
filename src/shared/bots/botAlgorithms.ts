import { Chess } from 'chess.js';
import { moveToUci, seededRandom } from '../chessEngine';
import type { IChessBotAlgorithm } from './botContract';
import {
  evaluatePositionCp,
  evaluateStandardBotDrawOffer,
  MATE_SCORE,
} from './botEvaluator';
import {
  runIterativeSearchAsync,
  runIterativeSearchSync,
  type SearchOptions,
} from './botSearchCore';

export const greedyExplorerAlgorithm: IChessBotAlgorithm = {
  id: 'greedy_explorer',
  version: '1.0.0',
  name: {
    zh: '启发式探索',
    en: 'Heuristic Explorer',
    es: 'Explorador Heurístico',
    fr: 'Explorateur Heuristique',
  },
  description: {
    zh: '1层局面评分叠加拟人化随机度，适合新手熟悉规则与开局。',
    en: '1-ply material evaluation with human-like exploration noise.',
    es: 'Evaluación de 1 jugada con variación natural para aprender.',
    fr: 'Évaluation à 1 coup avec variance naturelle pour débuter.',
  },
  chooseMove(ctx) {
    const chess = new Chess(ctx.fen);
    const moves = chess.moves({ verbose: true });
    if (moves.length === 0) return null;
    if (moves.length === 1) return { uci: moveToUci(moves[0]), depthReached: 1, nodes: 1 };

    const rng = seededRandom(ctx.seed);
    const maximizingWhite = chess.turn() === 'w';
    const scored = moves.map((m) => {
      chess.move(m);
      const raw = evaluatePositionCp(chess, ctx.params, 1);
      chess.undo();
      const oriented = maximizingWhite ? raw : -raw;
      const noise = Math.abs(oriented) >= MATE_SCORE - 500 ? 0 : (rng() - 0.5) * ctx.params.noiseCp;
      return { m, raw: oriented, score: oriented + noise };
    });
    scored.sort((a, b) => b.score - a.score);
    const pick =
      scored[0].raw >= MATE_SCORE - 500
        ? scored[0]
        : scored[Math.floor(rng() * Math.min(scored.length, 3))];
    return { uci: moveToUci(pick.m), scoreCp: pick.raw, depthReached: 1, nodes: moves.length };
  },
  evaluateDrawOffer: evaluateStandardBotDrawOffer,
};

function makeAlphaBetaAlgorithm(config: {
  id: string;
  name: IChessBotAlgorithm['name'];
  description: IChessBotAlgorithm['description'];
  opts: SearchOptions;
}): IChessBotAlgorithm {
  return {
    id: config.id,
    version: '1.0.0',
    name: config.name,
    description: config.description,
    chooseMove: (ctx) => runIterativeSearchSync(ctx, config.opts),
    chooseMoveAsync: (ctx) => runIterativeSearchAsync(ctx, config.opts),
    evaluateDrawOffer: evaluateStandardBotDrawOffer,
  };
}

export const positionalMinimaxAlgorithm = makeAlphaBetaAlgorithm({
  id: 'positional_minimax',
  name: {
    zh: '阵地剪枝搜索',
    en: 'Positional Alpha-Beta',
    es: 'Minimax Posicional',
    fr: 'Minimax Positionnel',
  },
  description: {
    zh: '偏重中心控制、兵型与双象协调的稳健 Alpha-Beta 算法。',
    en: 'Steady Alpha-Beta search prioritizing center control and piece harmony.',
    es: 'Búsqueda Alpha-Beta enfocada en control central y estructura.',
    fr: 'Recherche Alpha-Beta axée sur le contrôle du centre et la structure.',
  },
  opts: { useQuiescence: false, useKillerAndTt: false },
});

export const tacticalQuiescenceAlgorithm = makeAlphaBetaAlgorithm({
  id: 'tactical_quiescence',
  name: {
    zh: '静态战术延伸',
    en: 'Quiescence Tactician',
    es: 'Táctico Quiescence',
    fr: 'Tacticien Quiescence',
  },
  description: {
    zh: '结合静态吃子延伸（Quiescence），消除浅层吃子交换误判。',
    en: 'Alpha-Beta with quiescence capture extensions to avoid horizon blunders.',
    es: 'Alpha-Beta con extensión de capturas para evitar errores de horizonte.',
    fr: 'Alpha-Beta avec extension des captures pour éviter l’effet d’horizon.',
  },
  opts: { useQuiescence: true, useKillerAndTt: false },
});

export const endgamePrecisionAlgorithm = makeAlphaBetaAlgorithm({
  id: 'endgame_precision',
  name: {
    zh: '残局杀王引擎',
    en: 'Endgame Mop-Up Engine',
    es: 'Motor de Finales',
    fr: 'Moteur de Finales',
  },
  description: {
    zh: '强化残局追杀、通路兵推进与防逼和剪枝，擅长转化优势胜局。',
    en: 'Amplifies endgame King mop-up, passed-pawn conversion, and anti-stalemate play.',
    es: 'Especializado en finales, peones pasados y evitar tablas por ahogado.',
    fr: 'Spécialisé en finales, pions passés et conversion sans pat.',
  },
  opts: { useQuiescence: true, useKillerAndTt: true },
});

export const masterKillerTtAlgorithm = makeAlphaBetaAlgorithm({
  id: 'master_tt_killer',
  name: {
    zh: '杀手启发置换搜索',
    en: 'Master TT + Killer',
    es: 'Maestro TT + Killer',
    fr: 'Maître TT + Killer',
  },
  description: {
    zh: '迭代加深 + 置换表缓存 + 杀手走法排序 + 静态战术延伸。',
    en: 'Iterative deepening with transposition cache, killer-move ordering, and quiescence.',
    es: 'Profundización iterativa con tabla de transposición, killer moves y quiescence.',
    fr: 'Approfondissement itératif avec table de transposition, coups tueurs et quiescence.',
  },
  opts: { useQuiescence: true, useKillerAndTt: true },
});

export const BUILTIN_BOT_ALGORITHMS: readonly IChessBotAlgorithm[] = [
  greedyExplorerAlgorithm,
  positionalMinimaxAlgorithm,
  tacticalQuiescenceAlgorithm,
  endgamePrecisionAlgorithm,
  masterKillerTtAlgorithm,
];
