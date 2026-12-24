import { Chess, type Move } from 'chess.js';
import { moveToUci, seededRandom } from '../chessEngine';
import type { BotAlgorithmParams, BotMoveContext, BotMoveDecision } from './botContract';
import { evaluatePositionCp, MATE_SCORE, scoreMoveOrdering } from './botEvaluator';

export interface SearchOptions {
  useQuiescence: boolean;
  useKillerAndTt: boolean;
}

interface SearchBudget {
  deadlineMs: number;
  nodes: number;
  maxNodes: number;
  aborted: boolean;
}

const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

function checkBudget(budget: SearchBudget): boolean {
  budget.nodes += 1;
  if ((budget.nodes & 31) === 0) {
    if (budget.nodes >= budget.maxNodes || performance.now() >= budget.deadlineMs) {
      budget.aborted = true;
      return true;
    }
  }
  return false;
}

function quiescence(
  chess: Chess,
  qDepth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean,
  plyFromRoot: number,
  params: BotAlgorithmParams,
  budget: SearchBudget
): number {
  if (checkBudget(budget) || chess.isGameOver()) {
    return evaluatePositionCp(chess, params, plyFromRoot);
  }

  const standPat = evaluatePositionCp(chess, params, plyFromRoot);
  if (qDepth <= 0) return standPat;

  if (maximizingWhite) {
    if (standPat >= beta) return standPat;
    if (standPat > alpha) alpha = standPat;
  } else {
    if (standPat <= alpha) return standPat;
    if (standPat < beta) beta = standPat;
  }

  const tacticalMoves = chess
    .moves({ verbose: true })
    .filter((m) => Boolean(m.captured || m.promotion));
  if (tacticalMoves.length === 0) return standPat;

  tacticalMoves.sort(
    (a, b) => scoreMoveOrdering(b, params.aggression) - scoreMoveOrdering(a, params.aggression)
  );

  if (maximizingWhite) {
    let best = standPat;
    for (const m of tacticalMoves) {
      chess.move(m);
      const val = quiescence(chess, qDepth - 1, alpha, beta, false, plyFromRoot + 1, params, budget);
      chess.undo();
      if (budget.aborted) break;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  let best = standPat;
  for (const m of tacticalMoves) {
    chess.move(m);
    const val = quiescence(chess, qDepth - 1, alpha, beta, true, plyFromRoot + 1, params, budget);
    chess.undo();
    if (budget.aborted) break;
    if (val < best) best = val;
    if (best < beta) beta = best;
    if (alpha >= beta) break;
  }
  return best;
}

function alphaBetaSearch(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean,
  plyFromRoot: number,
  params: BotAlgorithmParams,
  budget: SearchBudget,
  opts: SearchOptions,
  killers: Map<number, [string, string]>,
  tt: Map<string, { depth: number; score: number }>
): number {
  if (checkBudget(budget) || chess.isGameOver()) {
    return evaluatePositionCp(chess, params, plyFromRoot);
  }
  if (depth <= 0) {
    return opts.useQuiescence && params.quiescenceDepth > 0
      ? quiescence(
          chess,
          params.quiescenceDepth,
          alpha,
          beta,
          maximizingWhite,
          plyFromRoot,
          params,
          budget
        )
      : evaluatePositionCp(chess, params, plyFromRoot);
  }

  const ttKey = opts.useKillerAndTt ? chess.fen() : '';
  if (opts.useKillerAndTt) {
    const cached = tt.get(ttKey);
    if (cached && cached.depth >= depth) {
      return cached.score;
    }
  }

  const moves = chess.moves({ verbose: true });
  const pair = opts.useKillerAndTt ? killers.get(plyFromRoot) : undefined;
  moves.sort(
    (a, b) =>
      scoreMoveOrdering(b, params.aggression, pair?.[0], pair?.[1]) -
      scoreMoveOrdering(a, params.aggression, pair?.[0], pair?.[1])
  );

  const recordKiller = (m: Move) => {
    if (!opts.useKillerAndTt || m.captured || m.promotion) return;
    const uci = moveToUci(m);
    const prev = killers.get(plyFromRoot);
    if (!prev) killers.set(plyFromRoot, [uci, '']);
    else if (prev[0] !== uci) killers.set(plyFromRoot, [uci, prev[0]]);
  };

  if (maximizingWhite) {
    let value = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const next = alphaBetaSearch(
        chess, depth - 1, alpha, beta, false, plyFromRoot + 1, params, budget, opts, killers, tt
      );
      chess.undo();
      if (budget.aborted) break;
      if (next > value) value = next;
      if (value > alpha) alpha = value;
      if (alpha >= beta) {
        recordKiller(m);
        break;
      }
    }
    if (opts.useKillerAndTt && !budget.aborted && tt.size < 4000) {
      tt.set(ttKey, { depth, score: value });
    }
    return value;
  }

  let value = Infinity;
  for (const m of moves) {
    chess.move(m);
    const next = alphaBetaSearch(
      chess, depth - 1, alpha, beta, true, plyFromRoot + 1, params, budget, opts, killers, tt
    );
    chess.undo();
    if (budget.aborted) break;
    if (next < value) value = next;
    if (value < beta) beta = value;
    if (alpha >= beta) {
      recordKiller(m);
      break;
    }
  }
  if (opts.useKillerAndTt && !budget.aborted && tt.size < 4000) {
    tt.set(ttKey, { depth, score: value });
  }
  return value;
}

export function runIterativeSearchSync(
  ctx: BotMoveContext,
  opts: SearchOptions
): BotMoveDecision | null {
  const chess = new Chess(ctx.fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (moves.length === 1) return { uci: moveToUci(moves[0]), depthReached: 1, nodes: 1 };

  const rng = seededRandom(ctx.seed);
  const maximizingWhite = chess.turn() === 'w';
  moves.sort(
    (a, b) => scoreMoveOrdering(b, ctx.params.aggression) - scoreMoveOrdering(a, ctx.params.aggression)
  );

  const moveJitter = new Map<string, number>();
  for (const m of moves) moveJitter.set(moveToUci(m), (rng() - 0.5) * ctx.params.noiseCp);

  const budget: SearchBudget = {
    deadlineMs: performance.now() + ctx.params.maxMs,
    nodes: 0,
    maxNodes: ctx.params.maxNodes,
    aborted: false,
  };
  const killers = new Map<number, [string, string]>();
  const tt = new Map<string, { depth: number; score: number }>();

  let bestMove: Move = moves[0];
  let bestScoreCp = 0;
  let depthReached = 1;
  const noiseMargin = Math.ceil(ctx.params.noiseCp) + 1;

  for (let targetDepth = 1; targetDepth <= ctx.params.maxDepth; targetDepth++) {
    let iterBestMove = bestMove;
    let iterBestScore = maximizingWhite ? -Infinity : Infinity;
    let iterBestRaw = maximizingWhite ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;
    const scoredRoot: Array<{ m: Move; score: number }> = [];

    for (const m of moves) {
      chess.move(m);
      const val = alphaBetaSearch(
        chess, targetDepth - 1, alpha, beta, !maximizingWhite, 1, ctx.params, budget, opts, killers, tt
      );
      chess.undo();
      if (budget.aborted && targetDepth > 1) break;
      if (budget.aborted && targetDepth === 1) budget.aborted = false;

      const isMate = Math.abs(val) >= MATE_SCORE - 500;
      const failedLow = maximizingWhite ? val <= alpha : val >= beta;
      const jitter = isMate || failedLow ? 0 : (moveJitter.get(moveToUci(m)) ?? 0);
      const score = val + jitter;
      scoredRoot.push({ m, score });

      if (maximizingWhite) {
        if (val > iterBestRaw) {
          iterBestRaw = val;
          alpha = Math.max(alpha, iterBestRaw - noiseMargin);
        }
        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
      } else {
        if (val < iterBestRaw) {
          iterBestRaw = val;
          beta = Math.min(beta, iterBestRaw + noiseMargin);
        }
        if (score < iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
      }
    }

    if (!budget.aborted && scoredRoot.length > 0) {
      bestMove = iterBestMove;
      bestScoreCp = maximizingWhite ? iterBestRaw : -iterBestRaw;
      depthReached = targetDepth;
      scoredRoot.sort((a, b) => (maximizingWhite ? b.score - a.score : a.score - b.score));
      for (let i = 0; i < scoredRoot.length; i++) moves[i] = scoredRoot[i].m;
      if (Math.abs(iterBestRaw) >= MATE_SCORE - 500) break;
    } else {
      break;
    }
  }

  return { uci: moveToUci(bestMove), scoreCp: bestScoreCp, depthReached, nodes: budget.nodes };
}

export async function runIterativeSearchAsync(
  ctx: BotMoveContext,
  opts: SearchOptions
): Promise<BotMoveDecision | null> {
  const chess = new Chess(ctx.fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  if (moves.length === 1) return { uci: moveToUci(moves[0]), depthReached: 1, nodes: 1 };

  const rng = seededRandom(ctx.seed);
  const maximizingWhite = chess.turn() === 'w';
  moves.sort(
    (a, b) => scoreMoveOrdering(b, ctx.params.aggression) - scoreMoveOrdering(a, ctx.params.aggression)
  );

  const moveJitter = new Map<string, number>();
  for (const m of moves) moveJitter.set(moveToUci(m), (rng() - 0.5) * ctx.params.noiseCp);

  const budget: SearchBudget = {
    deadlineMs: performance.now() + ctx.params.maxMs + 25,
    nodes: 0,
    maxNodes: ctx.params.maxNodes,
    aborted: false,
  };
  const killers = new Map<number, [string, string]>();
  const tt = new Map<string, { depth: number; score: number }>();

  let bestMove: Move = moves[0];
  let bestScoreCp = 0;
  let depthReached = 1;
  let sliceStartMs = performance.now();
  const noiseMargin = Math.ceil(ctx.params.noiseCp) + 1;

  for (let targetDepth = 1; targetDepth <= ctx.params.maxDepth; targetDepth++) {
    let iterBestMove = bestMove;
    let iterBestScore = maximizingWhite ? -Infinity : Infinity;
    let iterBestRaw = maximizingWhite ? -Infinity : Infinity;
    let alpha = -Infinity;
    let beta = Infinity;
    const scoredRoot: Array<{ m: Move; score: number }> = [];

    for (const m of moves) {
      if (performance.now() - sliceStartMs >= 8) {
        await yieldToEventLoop();
        sliceStartMs = performance.now();
      }
      chess.move(m);
      const val = alphaBetaSearch(
        chess, targetDepth - 1, alpha, beta, !maximizingWhite, 1, ctx.params, budget, opts, killers, tt
      );
      chess.undo();
      if (budget.aborted && targetDepth > 1) break;
      if (budget.aborted && targetDepth === 1) budget.aborted = false;

      const isMate = Math.abs(val) >= MATE_SCORE - 500;
      const failedLow = maximizingWhite ? val <= alpha : val >= beta;
      const jitter = isMate || failedLow ? 0 : (moveJitter.get(moveToUci(m)) ?? 0);
      const score = val + jitter;
      scoredRoot.push({ m, score });

      if (maximizingWhite) {
        if (val > iterBestRaw) {
          iterBestRaw = val;
          alpha = Math.max(alpha, iterBestRaw - noiseMargin);
        }
        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
      } else {
        if (val < iterBestRaw) {
          iterBestRaw = val;
          beta = Math.min(beta, iterBestRaw + noiseMargin);
        }
        if (score < iterBestScore) {
          iterBestScore = score;
          iterBestMove = m;
        }
      }
    }

    if (!budget.aborted && scoredRoot.length > 0) {
      bestMove = iterBestMove;
      bestScoreCp = maximizingWhite ? iterBestRaw : -iterBestRaw;
      depthReached = targetDepth;
      scoredRoot.sort((a, b) => (maximizingWhite ? b.score - a.score : a.score - b.score));
      for (let i = 0; i < scoredRoot.length; i++) moves[i] = scoredRoot[i].m;
      if (Math.abs(iterBestRaw) >= MATE_SCORE - 500) break;
    } else {
      break;
    }
  }

  return { uci: moveToUci(bestMove), scoreCp: bestScoreCp, depthReached, nodes: budget.nodes };
}
