import { INITIAL_FEN } from '../shared/chessEngine';
import { DEFAULT_STARTING_ELO, getLeagueTierInfo, hydratePlayerProfile } from '../shared/league';
import type {
  LiveTableSummary,
  LobbyChallenge,
  OnlinePlayerSummary,
  PlayerProfile,
} from '../shared/types';

/**
 * Isolated Mock Fixture Data exclusively for `VITE_BACKEND_MODE=mock` Static UI mode.
 * Never imported by live client or live server modules; all IDs are prefixed with `mock-`.
 */
export function buildMockInitialProfile(playerId: string, savedName?: string): PlayerProfile {
  return hydratePlayerProfile({
    playerId,
    displayName: savedName || `Mock Player ${playerId.slice(-4).toUpperCase()}`,
    elo: DEFAULT_STARTING_ELO,
    peakElo: DEFAULT_STARTING_ELO,
    seasonScore: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    currentStreak: 0,
    bestStreak: 0,
    ratedGamesCount: 0,
    updatedAt: Date.now(),
  });
}

export function buildMockLeaderboard(selfProfile: PlayerProfile): PlayerProfile[] {
  const now = Date.now();
  const seeds: PlayerProfile[] = [
    hydratePlayerProfile({
      playerId: 'mock-gm-solberg',
      displayName: 'Henrik Solberg',
      elo: 2465,
      peakElo: 2492,
      seasonScore: 1480,
      wins: 41,
      draws: 11,
      losses: 6,
      currentStreak: 4,
      bestStreak: 9,
      ratedGamesCount: 58,
      updatedAt: now - 120_000,
    }),
    hydratePlayerProfile({
      playerId: 'mock-im-zhou',
      displayName: 'Mei-Ling Zhou',
      elo: 2338,
      peakElo: 2360,
      seasonScore: 1210,
      wins: 34,
      draws: 10,
      losses: 9,
      currentStreak: 2,
      bestStreak: 7,
      ratedGamesCount: 53,
      updatedAt: now - 240_000,
    }),
    hydratePlayerProfile({
      playerId: 'mock-fm-kovacs',
      displayName: 'Lukas Kovacs',
      elo: 2214,
      peakElo: 2248,
      seasonScore: 985,
      wins: 28,
      draws: 8,
      losses: 11,
      currentStreak: 1,
      bestStreak: 6,
      ratedGamesCount: 47,
      updatedAt: now - 360_000,
    }),
    hydratePlayerProfile({
      playerId: 'mock-cm-patel',
      displayName: 'Arjun Patel',
      elo: 2042,
      peakElo: 2065,
      seasonScore: 830,
      wins: 24,
      draws: 7,
      losses: 12,
      currentStreak: 3,
      bestStreak: 5,
      ratedGamesCount: 43,
      updatedAt: now - 480_000,
    }),
    selfProfile,
  ];

  return seeds.sort((a, b) => b.elo - a.elo);
}

export function buildMockOnlinePlayers(selfProfile: PlayerProfile): OnlinePlayerSummary[] {
  const now = Date.now();
  const tierZhou = getLeagueTierInfo(2338);
  const tierPatel = getLeagueTierInfo(2042);

  return [
    {
      playerId: selfProfile.playerId,
      displayName: selfProfile.displayName,
      elo: selfProfile.elo,
      level: selfProfile.level,
      titleCode: selfProfile.titleCode,
      wins: selfProfile.wins,
      draws: selfProfile.draws,
      losses: selfProfile.losses,
      winRate: selfProfile.winRate,
      seasonScore: selfProfile.seasonScore,
      connectedAt: now,
      inMatch: false,
    },
    {
      playerId: 'mock-im-zhou',
      displayName: 'Mei-Ling Zhou',
      elo: 2338,
      level: tierZhou.level,
      titleCode: tierZhou.titleCode,
      wins: 34,
      draws: 10,
      losses: 9,
      winRate: 64.2,
      seasonScore: 1210,
      connectedAt: now - 40_000,
      inMatch: false,
    },
    {
      playerId: 'mock-cm-patel',
      displayName: 'Arjun Patel',
      elo: 2042,
      level: tierPatel.level,
      titleCode: tierPatel.titleCode,
      wins: 24,
      draws: 7,
      losses: 12,
      winRate: 55.8,
      seasonScore: 830,
      connectedAt: now - 90_000,
      inMatch: true,
    },
  ];
}

export function buildMockChallenges(): LobbyChallenge[] {
  const tierZhou = getLeagueTierInfo(2338);
  return [
    {
      challengeId: 'mock-chal-1',
      creatorId: 'mock-im-zhou',
      creatorName: 'Mei-Ling Zhou',
      creatorElo: 2338,
      creatorLevel: tierZhou.level,
      creatorTitleCode: tierZhou.titleCode,
      creatorWins: 34,
      creatorDraws: 10,
      creatorLosses: 9,
      creatorWinRate: 64.2,
      creatorOnline: true,
      timeControlId: '5+0',
      sidePreference: 'random',
      opponentMode: 'human',
      rated: true,
      allowSpectators: true,
      createdAt: Date.now() - 30_000,
    },
  ];
}

export function buildMockLiveTables(): LiveTableSummary[] {
  const tierPatel = getLeagueTierInfo(2042);
  const tierKovacs = getLeagueTierInfo(2214);
  return [
    {
      tableId: 'mock-tbl-spectate-1',
      roomDoId: 'mock-roomdo-1',
      mode: 'pvp',
      rated: true,
      allowSpectators: true,
      timeControlId: '3+2',
      white: {
        playerId: 'mock-cm-patel',
        displayName: 'Arjun Patel',
        kind: 'human',
        elo: 2042,
        level: tierPatel.level,
        titleCode: tierPatel.titleCode,
        connected: true,
      },
      black: {
        playerId: 'mock-fm-kovacs',
        displayName: 'Lukas Kovacs',
        kind: 'human',
        elo: 2214,
        level: tierKovacs.level,
        titleCode: tierKovacs.titleCode,
        connected: true,
      },
      plyCount: 12,
      status: 'active',
      spectatorCount: 2,
      fen: INITIAL_FEN,
      createdAt: Date.now() - 80_000,
    },
  ];
}
