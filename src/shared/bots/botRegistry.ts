import type {
  BotProfileDefinition,
  BuiltinBotId,
  IChessBotAlgorithm,
  LegacyBotId,
} from './botContract';
import { BUILTIN_BOT_ALGORITHMS } from './botAlgorithms';

const algorithmRegistry = new Map<string, IChessBotAlgorithm>();
const profileRegistry = new Map<string, BotProfileDefinition>();

/**
 * Legacy Bot ID aliases kept so older room configs, tests, and archived matches
 * continue resolving seamlessly onto the upgraded Level-based Bot roster.
 */
const LEGACY_BOT_ALIASES: Record<LegacyBotId, BuiltinBotId> = {
  novice: 'lv0_spark',
  club: 'lv2_valkyrie',
  tactician: 'lv4_obsidian',
};

export const BUILTIN_BOT_PROFILES: readonly BotProfileDefinition[] = [
  {
    id: 'lv0_spark',
    level: 0,
    levelLabel: 'Lv.0',
    displayName: 'Pawn Spark',
    elo: 800,
    titleCode: 'BEG',
    accent: { text: 'text-[#1E6A5E]', fill: 'bg-[#267D6F]', border: 'border-[#267D6F]' },
    algorithmId: 'greedy_explorer',
    algorithmParams: {
      maxDepth: 1,
      quiescenceDepth: 0,
      maxNodes: 240,
      maxMs: 12,
      noiseCp: 260,
      aggression: 0.6,
      positionalWeight: 0.7,
      endgameWeight: 0.7,
      drawDeclineAboveCp: 160,
      drawAcceptBelowCp: -180,
    },
    tagline: {
      zh: '启发式探索 · 温和开局，适合入门练习',
      en: 'Heuristic Explorer · Forgiving openings for beginners',
      es: 'Explorador Heurístico · Ideal para comenzar',
      fr: 'Explorateur Heuristique · Idéal pour débuter',
    },
  },
  {
    id: 'lv1_sentinel',
    level: 1,
    levelLabel: 'Lv.1',
    displayName: 'Amber Rook',
    elo: 1050,
    titleCode: 'NOV',
    accent: { text: 'text-[#2C6B43]', fill: 'bg-[#368252]', border: 'border-[#368252]' },
    algorithmId: 'positional_minimax',
    algorithmParams: {
      maxDepth: 2,
      quiescenceDepth: 0,
      maxNodes: 900,
      maxMs: 24,
      noiseCp: 42,
      aggression: 0.85,
      positionalWeight: 1.25,
      endgameWeight: 1.0,
      drawDeclineAboveCp: 110,
      drawAcceptBelowCp: -200,
    },
    tagline: {
      zh: '阵地剪枝 · 注重中心控制与稳健布子',
      en: 'Positional Alpha-Beta · Solid center & structure',
      es: 'Minimax Posicional · Centro sólido y estructura',
      fr: 'Minimax Positionnel · Contrôle central solide',
    },
  },
  {
    id: 'lv2_valkyrie',
    level: 2,
    levelLabel: 'Lv.2',
    displayName: 'Crimson Knight',
    elo: 1250,
    titleCode: 'D',
    accent: { text: 'text-[#A6600F]', fill: 'bg-[#C87A19]', border: 'border-[#C87A19]' },
    algorithmId: 'tactical_quiescence',
    algorithmParams: {
      maxDepth: 2,
      quiescenceDepth: 3,
      maxNodes: 1500,
      maxMs: 36,
      noiseCp: 18,
      aggression: 1.35,
      positionalWeight: 1.0,
      endgameWeight: 1.15,
      drawDeclineAboveCp: 85,
      drawAcceptBelowCp: -220,
    },
    tagline: {
      zh: '静态战术延伸 · 精准捕捉吃子与战术反击',
      en: 'Quiescence Tactician · Sharp capture & tactical vision',
      es: 'Táctico Quiescence · Capturas y táctica precisa',
      fr: 'Tacticien Quiescence · Tactique et échanges précis',
    },
  },
  {
    id: 'lv3_endgame',
    level: 3,
    levelLabel: 'Lv.3',
    displayName: 'Ivory Bishop',
    elo: 1450,
    titleCode: 'C',
    accent: { text: 'text-[#8F4312]', fill: 'bg-[#B25418]', border: 'border-[#B25418]' },
    algorithmId: 'endgame_precision',
    algorithmParams: {
      maxDepth: 3,
      quiescenceDepth: 3,
      maxNodes: 2200,
      maxMs: 50,
      noiseCp: 10,
      aggression: 1.05,
      positionalWeight: 1.2,
      endgameWeight: 1.6,
      drawDeclineAboveCp: 65,
      drawAcceptBelowCp: -240,
    },
    tagline: {
      zh: '残局杀王引擎 · 擅长通路兵推进与优势转化',
      en: 'Endgame Mop-Up · Excels at endgames & passed pawns',
      es: 'Motor de Finales · Domina finales y peones pasados',
      fr: 'Moteur de Finales · Conversion propre en finale',
    },
  },
  {
    id: 'lv4_obsidian',
    level: 4,
    levelLabel: 'Lv.4',
    displayName: 'Obsidian Queen',
    elo: 1650,
    titleCode: 'B',
    accent: { text: 'text-[#9A252A]', fill: 'bg-[#A82C31]', border: 'border-[#A82C31]' },
    algorithmId: 'master_tt_killer',
    algorithmParams: {
      maxDepth: 3,
      quiescenceDepth: 4,
      maxNodes: 3000,
      maxMs: 65,
      noiseCp: 4,
      aggression: 1.25,
      positionalWeight: 1.25,
      endgameWeight: 1.5,
      drawDeclineAboveCp: 50,
      drawAcceptBelowCp: -280,
    },
    tagline: {
      zh: '杀手置换搜索 · 全阶段高强度计算与精准将杀',
      en: 'Master TT + Killer · Deep search & ruthless conversion',
      es: 'Maestro TT + Killer · Cálculo profundo y remate',
      fr: 'Maître TT + Killer · Calcul profond et mat précis',
    },
  },
];

/**
 * Standard extension point for game owners: register a custom Bot algorithm.
 */
export function registerBotAlgorithm(algorithm: IChessBotAlgorithm): void {
  algorithmRegistry.set(algorithm.id, algorithm);
}

/**
 * Standard extension point for game owners: register or override a Bot profile.
 */
export function registerBotProfile(profile: BotProfileDefinition): void {
  profileRegistry.set(profile.id, profile);
}

export function unregisterBotAlgorithm(algorithmId: string): boolean {
  return algorithmRegistry.delete(algorithmId);
}

export function unregisterBotProfile(profileId: string): boolean {
  return profileRegistry.delete(profileId);
}

// Bootstrap built-in algorithms & profiles
for (const algo of BUILTIN_BOT_ALGORITHMS) registerBotAlgorithm(algo);
for (const profile of BUILTIN_BOT_PROFILES) registerBotProfile(profile);

export function getBotAlgorithm(algorithmId: string): IChessBotAlgorithm | undefined {
  return algorithmRegistry.get(algorithmId);
}

export function listBotAlgorithms(): readonly IChessBotAlgorithm[] {
  return Array.from(algorithmRegistry.values());
}

export function listBotProfiles(): readonly BotProfileDefinition[] {
  return Array.from(profileRegistry.values()).sort((a, b) => a.level - b.level || a.elo - b.elo);
}

export function normalizeBotId(idOrLegacy?: string | null): string {
  if (!idOrLegacy) return 'lv2_valkyrie';
  if (idOrLegacy in LEGACY_BOT_ALIASES) {
    return LEGACY_BOT_ALIASES[idOrLegacy as LegacyBotId];
  }
  return profileRegistry.has(idOrLegacy) ? idOrLegacy : 'lv2_valkyrie';
}

export function resolveBotProfile(idOrLegacy?: string | null): BotProfileDefinition {
  const canonicalId = normalizeBotId(idOrLegacy);
  return profileRegistry.get(canonicalId) ?? BUILTIN_BOT_PROFILES[2];
}

export function isRegisteredBotId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return profileRegistry.has(value) || value in LEGACY_BOT_ALIASES;
}
