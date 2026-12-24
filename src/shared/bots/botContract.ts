import type { Locale } from '../../i18n/types';
import type { ChessColor } from '../types';

export type BuiltinBotId =
  | 'lv0_spark'
  | 'lv1_sentinel'
  | 'lv2_valkyrie'
  | 'lv3_endgame'
  | 'lv4_obsidian';

export type LegacyBotId = 'novice' | 'club' | 'tactician';

export type LocalizedText = Record<Locale, string>;

export interface BotAccentStyle {
  text: string;
  fill: string;
  border: string;
}

/**
 * Standardized tuning parameters shared across pluggable chess bot algorithms.
 * Game owners can adjust these declaratively when registering new bot profiles
 * without writing a new algorithm from scratch.
 */
export interface BotAlgorithmParams {
  maxDepth: number;
  quiescenceDepth: number;
  maxNodes: number;
  maxMs: number;
  /** Random jitter (centipawns) applied at the root for human-like variety. */
  noiseCp: number;
  /** Weight multiplier for checks & tactical aggression (0.0 - 2.0). */
  aggression: number;
  /** Weight multiplier for mobility / bishop pair / center control (0.0 - 2.0). */
  positionalWeight: number;
  /** Weight multiplier for endgame King mop-up & passed pawns (0.0 - 2.0). */
  endgameWeight: number;
  /** Bot declines human draw offers whenever its score exceeds this threshold (cp). */
  drawDeclineAboveCp: number;
  /** Bot accepts human draw offers when losing worse than this threshold (cp). */
  drawAcceptBelowCp: number;
}

export interface BotMoveContext {
  fen: string;
  seed: number;
  params: BotAlgorithmParams;
  plyCount?: number;
}

export interface BotMoveDecision {
  uci: string;
  scoreCp?: number;
  depthReached?: number;
  nodes?: number;
}

export interface BotDrawContext {
  fen: string;
  botColor: ChessColor;
  plyCount: number;
  params: BotAlgorithmParams;
}

export interface BotDrawDecision {
  accept: boolean;
  scoreCp: number;
  reason: 'winning' | 'losing' | 'equal_late' | 'early_game';
}

/**
 * Standard pluggable Bot Algorithm contract.
 * Any game owner can implement this interface and register it via `registerBotAlgorithm(...)`.
 */
export interface IChessBotAlgorithm {
  readonly id: string;
  readonly version: string;
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  chooseMove(ctx: BotMoveContext): BotMoveDecision | null;
  chooseMoveAsync?(ctx: BotMoveContext): Promise<BotMoveDecision | null>;
  evaluateDrawOffer(ctx: BotDrawContext): BotDrawDecision;
}

/**
 * Standard declarative Bot Profile binding a Level, Name, Elo, and Algorithm together.
 * Game owners can register new Bots via `registerBotProfile(...)`.
 */
export interface BotProfileDefinition {
  readonly id: string;
  readonly level: number;
  readonly levelLabel: string;
  readonly displayName: string;
  readonly elo: number;
  readonly titleCode: string;
  readonly accent: BotAccentStyle;
  readonly algorithmId: string;
  readonly algorithmParams: BotAlgorithmParams;
  readonly tagline: LocalizedText;
}
