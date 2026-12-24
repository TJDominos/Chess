import type { BotLevel, ChessColor } from './types';
import {
  getBotAlgorithm,
  isRegisteredBotId,
  listBotAlgorithms,
  listBotProfiles,
  normalizeBotId,
  registerBotAlgorithm,
  registerBotProfile,
  resolveBotProfile,
} from './bots/botRegistry';
import { evaluateStandardBotDrawOffer } from './bots/botEvaluator';
import type { BotDrawDecision } from './bots/botContract';

export {
  getBotAlgorithm,
  isRegisteredBotId,
  listBotAlgorithms,
  listBotProfiles,
  normalizeBotId,
  registerBotAlgorithm,
  registerBotProfile,
  resolveBotProfile,
};

export type {
  BotAlgorithmParams,
  BotDrawContext,
  BotDrawDecision,
  BotMoveContext,
  BotMoveDecision,
  BotProfileDefinition,
  BuiltinBotId,
  IChessBotAlgorithm,
  LegacyBotId,
} from './bots/botContract';

/**
 * Synchronous, strictly budgeted Bot move selection delegating to the
 * registered `IChessBotAlgorithm` for the chosen Bot Level profile.
 */
export function chooseBotMoveUci(fen: string, level: BotLevel, seed?: number): string | null {
  const profile = resolveBotProfile(level);
  const algo = getBotAlgorithm(profile.algorithmId);
  if (!algo) return null;
  const decision = algo.chooseMove({
    fen,
    seed: seed ?? (Date.now() & 0xffffffff),
    params: profile.algorithmParams,
  });
  return decision?.uci ?? null;
}

/**
 * Cooperative non-blocking async Bot move selection for browser / Node.js rooms.
 */
export async function chooseBotMoveUciAsync(
  fen: string,
  level: BotLevel,
  seed?: number
): Promise<string | null> {
  const profile = resolveBotProfile(level);
  const algo = getBotAlgorithm(profile.algorithmId);
  if (!algo) return null;
  const ctx = {
    fen,
    seed: seed ?? (Date.now() & 0xffffffff),
    params: profile.algorithmParams,
  };
  const decision = algo.chooseMoveAsync
    ? await algo.chooseMoveAsync(ctx)
    : algo.chooseMove(ctx);
  return decision?.uci ?? null;
}

/**
 * Position-aware draw decision for Bots (replaces naive ply-only acceptance).
 */
export function evaluateBotDrawDecision(params: {
  fen: string;
  botLevel: BotLevel | null | undefined;
  botColor: ChessColor;
  plyCount: number;
}): BotDrawDecision {
  const profile = resolveBotProfile(params.botLevel);
  const algo = getBotAlgorithm(profile.algorithmId);
  const ctx = {
    fen: params.fen,
    botColor: params.botColor,
    plyCount: params.plyCount,
    params: profile.algorithmParams,
  };
  return algo ? algo.evaluateDrawOffer(ctx) : evaluateStandardBotDrawOffer(ctx);
}
