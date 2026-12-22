import {
  calculatePlayerSettlement,
  DEFAULT_STARTING_ELO,
  hydratePlayerProfile,
  INITIAL_FEN,
  mapArchiveHistoryToRecords,
  mergeAndDeduplicateMatchHistory,
} from '../../build/quality-exports.mjs';

function makeLiveRecord(idx) {
  return {
    tableId: `match-${String(idx).padStart(3, '0')}`,
    roomDoId: `room-${String(idx).padStart(3, '0')}`,
    mode: 'pvp',
    rated: true,
    timeControlId: '5+0',
    playedAt: 1_760_040_000_000 + idx * 1000,
    status: 'checkmate',
    winner: 'w',
    white: {
      playerId: 'stat-hero',
      displayName: 'Hero GM',
      kind: 'human',
      elo: 1350,
      level: 4,
      titleCode: 'CLB',
      connected: true,
    },
    black: {
      playerId: 'stat-rival',
      displayName: 'Rival IM',
      kind: 'human',
      elo: 1320,
      level: 4,
      titleCode: 'CLB',
      connected: true,
    },
    initialFen: INITIAL_FEN,
    finalFen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3',
    plyCount: 4,
    moves: [
      {
        ply: 1,
        san: 'e4',
        uci: 'e2e4',
        from: 'e2',
        to: 'e4',
        color: 'w',
        piece: 'p',
        fenAfter: INITIAL_FEN,
        whiteClockMs: 299000,
        blackClockMs: 300000,
      },
    ],
    settlement: [
      {
        playerId: 'stat-hero',
        color: 'w',
        eloBefore: 1350,
        eloAfter: 1364,
        eloDelta: 14,
        seasonScoreDelta: 22,
        newPeakElo: 1364,
      },
    ],
  };
}

export default async function assetsScenario({ assert }) {
  // 1. 120-match aggregate Elo, W/D/L, rated count, and monotonic peakElo conservation
  let profile = hydratePlayerProfile({
    playerId: 'stat-hero',
    displayName: 'Hero GM',
    elo: DEFAULT_STARTING_ELO,
    peakElo: DEFAULT_STARTING_ELO,
    seasonScore: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    currentStreak: 0,
    bestStreak: 0,
    ratedGamesCount: 0,
    updatedAt: 1_760_000_000_000,
  });

  let expectedWins = 0;
  let expectedDraws = 0;
  let expectedLosses = 0;
  let expectedRated = 0;

  for (let i = 0; i < 120; i++) {
    const score = i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : 0.5;
    const rated = i % 4 !== 0;
    const prevPeak = profile.peakElo;
    const { nextProfile } = calculatePlayerSettlement({
      profile,
      color: i % 2 === 0 ? 'w' : 'b',
      opponentElo: 1000 + (i % 6) * 80,
      score,
      isBotOpponent: i % 5 === 0,
      rated,
    });
    profile = nextProfile;
    if (score === 1) expectedWins += 1;
    else if (score === 0.5) expectedDraws += 1;
    else expectedLosses += 1;
    if (rated) expectedRated += 1;
    assert.ok(profile.peakElo >= prevPeak);
  }

  assert.equal(profile.wins, expectedWins);
  assert.equal(profile.draws, expectedDraws);
  assert.equal(profile.losses, expectedLosses);
  assert.equal(profile.wins + profile.draws + profile.losses, 120);
  assert.equal(profile.ratedGamesCount, expectedRated);

  // 2. Paginated sparse archive entries overlapping richer live results in BOTH arrival orders
  const archiveEntries = Array.from({ length: 120 }, (_, i) => ({
    matchId: `match-${String(i).padStart(3, '0')}`,
    gameId: 'local-game',
    startTime: 1_760_040_000_000 + i * 1000,
    endTime: 1_760_040_000_000 + i * 1000,
    durationSeconds: 90,
    playerCount: 2,
    winnerPlayerId: null,
    summary: { extra: { status: 'draw', plyCount: 0 } },
    hasReplay: false,
    rank: null,
    score: null,
    stats: {},
  }));

  let pagedArchive = [];
  for (let page = 0; page < 6; page++) {
    const mapped = mapArchiveHistoryToRecords(
      archiveEntries.slice(page * 20, (page + 1) * 20),
      'stat-hero'
    );
    pagedArchive = mergeAndDeduplicateMatchHistory(pagedArchive, mapped);
  }
  const liveOverlap = Array.from({ length: 10 }, (_, j) => makeLiveRecord(110 + j));

  // Order A: live arrives first, sparse archive arrives second
  const liveThenArchive = mergeAndDeduplicateMatchHistory(liveOverlap, pagedArchive);
  // Order B: sparse archive arrives first, live arrives second
  const archiveThenLive = mergeAndDeduplicateMatchHistory(pagedArchive, liveOverlap);

  assert.equal(liveThenArchive.length, 120);
  assert.equal(archiveThenLive.length, 120);

  const overlapA = liveThenArchive.find((r) => r.tableId === 'match-115');
  const overlapB = archiveThenLive.find((r) => r.tableId === 'match-115');
  assert.equal(overlapA?.moves.length, 1);
  assert.equal(overlapA?.settlement.length, 1);
  assert.equal(overlapA?.status, 'checkmate');
  assert.equal(overlapA?.winner, 'w');
  assert.equal(overlapB?.moves.length, 1);
  assert.equal(overlapB?.status, 'checkmate');
  assert.equal(overlapB?.winner, 'w');
}
