import type { PlayerProfile, RatingDeltaSummary, ChessColor } from './types';

export interface LeagueTier {
  level: number;
  title: string;
  titleCode: string;
  minElo: number;
  maxElo: number | null;
}

export const LEAGUE_TIERS: LeagueTier[] = [
  { level: 0, title: 'Beginner', titleCode: 'BEG', minElo: 0, maxElo: 999 },
  { level: 1, title: 'Novice', titleCode: 'NOV', minElo: 1000, maxElo: 1199 },
  { level: 2, title: 'Class D', titleCode: 'D', minElo: 1200, maxElo: 1399 },
  { level: 3, title: 'Class C', titleCode: 'C', minElo: 1400, maxElo: 1599 },
  { level: 4, title: 'Class B', titleCode: 'B', minElo: 1600, maxElo: 1799 },
  { level: 5, title: 'Class A', titleCode: 'A', minElo: 1800, maxElo: 1999 },
  { level: 6, title: 'Expert', titleCode: 'EXP', minElo: 2000, maxElo: 2199 },
  { level: 7, title: 'Candidate Master', titleCode: 'CM', minElo: 2200, maxElo: 2299 },
  { level: 8, title: 'FIDE Master', titleCode: 'FM', minElo: 2300, maxElo: 2399 },
  { level: 9, title: 'International Master', titleCode: 'IM', minElo: 2400, maxElo: 2499 },
  { level: 10, title: 'Grandmaster', titleCode: 'GM', minElo: 2500, maxElo: null },
];

export const DEFAULT_STARTING_ELO = 800;
export const BOT_ELO_GAIN_CAP = 1600;
export const MIN_ELO_FLOOR = 400;

/**
 * Challenge eligibility rule:
 * A player may only challenge opponents at the same level (0) or one tier higher (+1).
 */
export function isChallengeLevelAllowed(challengerLevel: number, opponentLevel: number): boolean {
  return opponentLevel === challengerLevel || opponentLevel === challengerLevel + 1;
}

export function getLeagueTierInfo(elo: number): {
  level: number;
  title: string;
  titleCode: string;
  minLevelElo: number;
  nextLevelElo: number | null;
  progressPct: number;
} {
  let matched = LEAGUE_TIERS[0];
  for (const tier of LEAGUE_TIERS) {
    if (elo >= tier.minElo) {
      matched = tier;
    }
  }

  const nextTier = LEAGUE_TIERS.find((t) => t.level === matched.level + 1) ?? null;
  if (!nextTier) {
    return {
      level: matched.level,
      title: matched.title,
      titleCode: matched.titleCode,
      minLevelElo: matched.minElo,
      nextLevelElo: null,
      progressPct: 100,
    };
  }

  const floor = matched.level === 0 ? DEFAULT_STARTING_ELO : matched.minElo;
  const span = Math.max(1, nextTier.minElo - floor);
  const progressPct = Math.max(0, Math.min(100, Math.round(((elo - floor) / span) * 100)));

  return {
    level: matched.level,
    title: matched.title,
    titleCode: matched.titleCode,
    minLevelElo: matched.minElo,
    nextLevelElo: nextTier.minElo,
    progressPct,
  };
}

/**
 * FIDE-calibrated K-factor tiers:
 * - Provisional (< 15 rated games): K = 40
 * - Standard (Elo < 2400): K = 20
 * - Master Stability (Elo >= 2400): K = 10
 */
export function getFideKFactor(elo: number, ratedGamesCount: number): number {
  if (ratedGamesCount < 15) return 40;
  if (elo >= 2400) return 10;
  return 20;
}

export function calculateExpectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export function computeWinRate(wins: number, draws: number, losses: number): number {
  const total = wins + draws + losses;
  if (total === 0) return 0;
  return Math.round((wins / total) * 1000) / 10;
}

export function hydratePlayerProfile(raw: {
  playerId: string;
  displayName: string;
  avatarUrl?: string;
  elo: number;
  peakElo: number;
  seasonScore: number;
  wins: number;
  draws: number;
  losses: number;
  currentStreak: number;
  bestStreak: number;
  ratedGamesCount: number;
  updatedAt: number;
}): PlayerProfile {
  const tier = getLeagueTierInfo(raw.elo);
  return {
    ...raw,
    level: tier.level,
    title: tier.title,
    titleCode: tier.titleCode,
    minLevelElo: tier.minLevelElo,
    nextLevelElo: tier.nextLevelElo,
    progressPct: tier.progressPct,
    winRate: computeWinRate(raw.wins, raw.draws, raw.losses),
  };
}

export interface SettlementInput {
  profile: PlayerProfile;
  color: ChessColor;
  opponentElo: number;
  score: 1 | 0.5 | 0;
  isBotOpponent: boolean;
  rated: boolean;
}

export function calculatePlayerSettlement(input: SettlementInput): {
  nextProfile: PlayerProfile;
  summary: RatingDeltaSummary;
} {
  const { profile, color, opponentElo, score, isBotOpponent, rated } = input;
  const levelBefore = profile.level;

  const wins = profile.wins + (score === 1 ? 1 : 0);
  const draws = profile.draws + (score === 0.5 ? 1 : 0);
  const losses = profile.losses + (score === 0 ? 1 : 0);
  const currentStreak = score === 1 ? profile.currentStreak + 1 : 0;
  const bestStreak = Math.max(profile.bestStreak, currentStreak);

  let eloDelta = 0;
  let seasonPointsDelta = 0;
  let upsetBonus = 0;
  let streakBonus = 0;
  let ratedGamesCount = profile.ratedGamesCount;

  if (rated) {
    ratedGamesCount += 1;
    const baseK = getFideKFactor(profile.elo, profile.ratedGamesCount);
    const effectiveK = isBotOpponent ? baseK * 0.5 : baseK;
    const expected = calculateExpectedScore(profile.elo, opponentElo);
    let rawDelta = Math.round(effectiveK * (score - expected));

    // Cap upward Elo progression from bot-only matches at max(BOT_ELO_GAIN_CAP, opponentElo + 50)
    // so higher-level & custom owner-registered bots reward Elo proportional to their tier.
    if (isBotOpponent && rawDelta > 0) {
      const effectiveBotCap = Math.max(BOT_ELO_GAIN_CAP, opponentElo + 50);
      if (profile.elo >= effectiveBotCap) {
        rawDelta = 0;
      } else if (profile.elo + rawDelta > effectiveBotCap) {
        rawDelta = effectiveBotCap - profile.elo;
      }
    }

    eloDelta = rawDelta;

    // World League Season Points: Win +30, Draw +10, Loss +0
    const basePoints = score === 1 ? 30 : score === 0.5 ? 10 : 0;
    if (score === 1 && opponentElo > profile.elo) {
      upsetBonus = Math.min(25, Math.floor((opponentElo - profile.elo) / 50) * 5);
    }
    if (score === 1 && currentStreak >= 3) {
      streakBonus = Math.min(20, (currentStreak - 2) * 5);
    }
    seasonPointsDelta = basePoints + upsetBonus + streakBonus;
  }

  const eloAfter = Math.max(MIN_ELO_FLOOR, profile.elo + eloDelta);
  const peakElo = Math.max(profile.peakElo, eloAfter);
  const seasonScore = profile.seasonScore + seasonPointsDelta;

  const nextProfile = hydratePlayerProfile({
    playerId: profile.playerId,
    displayName: profile.displayName,
    elo: eloAfter,
    peakElo,
    seasonScore,
    wins,
    draws,
    losses,
    currentStreak,
    bestStreak,
    ratedGamesCount,
    updatedAt: Date.now(),
  });

  const summary: RatingDeltaSummary = {
    playerId: profile.playerId,
    color,
    eloBefore: profile.elo,
    eloAfter: nextProfile.elo,
    eloDelta: nextProfile.elo - profile.elo,
    seasonPointsDelta,
    upsetBonus,
    streakBonus,
    levelBefore,
    levelAfter: nextProfile.level,
    promoted: nextProfile.level > levelBefore,
    titleAfter: nextProfile.title,
    winRateAfter: nextProfile.winRate,
  };

  return { nextProfile, summary };
}

export interface MatchEloStakesPreview {
  winDelta: number;
  drawDelta: number;
  lossDelta: number;
}

/**
 * Pure preview of FIDE Elo gain/loss for Win, Draw, and Loss against an opponent rating.
 * Uses the exact same `calculatePlayerSettlement` engine so UI previews never drift from settlement.
 */
export function previewMatchEloStakes(
  profile: PlayerProfile,
  opponentElo: number,
  isBotOpponent = true
): MatchEloStakesPreview {
  const win = calculatePlayerSettlement({
    profile,
    color: 'w',
    opponentElo,
    score: 1,
    isBotOpponent,
    rated: true,
  });
  const draw = calculatePlayerSettlement({
    profile,
    color: 'w',
    opponentElo,
    score: 0.5,
    isBotOpponent,
    rated: true,
  });
  const loss = calculatePlayerSettlement({
    profile,
    color: 'w',
    opponentElo,
    score: 0,
    isBotOpponent,
    rated: true,
  });
  return {
    winDelta: win.summary.eloDelta,
    drawDelta: draw.summary.eloDelta,
    lossDelta: loss.summary.eloDelta,
  };
}
