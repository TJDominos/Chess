import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { RoomClientError } from '@randseed/game-sdk';
import { createGameServer } from '@randseed/server-sdk';
import { buildMatchControlActionGuard, buildMoveActionGuard } from '../../shared/actionGuard';
import { INITIAL_FEN } from '../../shared/chessEngine';
import {
  calculatePlayerSettlement,
  DEFAULT_STARTING_ELO,
  hydratePlayerProfile,
} from '../../shared/league';
import type { MatchHistoryRecord } from '../../shared/types';
import { ChessPlatformDataStore } from '../../../server/game/chessDataStore';
import { projectStateForPlayer } from '../../../server/game/playerViewProjector';
import { createRandseedChessGameServer } from '../../../server/game/randseedGameServer';
import {
  mergeAndDeduplicateMatchHistory,
  resolveRoomBaseUrl,
  RoomEpochGate,
  shouldRetryRoomConnectOnce,
} from './roomLifecycleGuard';
import { createFakePlatformDataHarness } from './testPlatformDataHarness';

/**
 * Pre-Launch Suite 4: Protocol, Lifecycle & Clock Determinism
 */
test('Suite 4a: Room Host serves /health, /manifest (private + roster v1), and live WebSocket /stream', async () => {
  const prevGameId = process.env.RANDSEED_GAME_ID;
  process.env.RANDSEED_GAME_ID = 'local-chess-test';
  const harness = createFakePlatformDataHarness();
  const gameServer = createRandseedChessGameServer(
    new ChessPlatformDataStore({
      fetch: harness.fetch,
      vhostMap: { 'platform.data': 'http://platform.data.test' },
    })
  );
  const httpServer = createGameServer(gameServer, 0);

  await new Promise<void>((resolve) => {
    if (httpServer.listening) return resolve();
    httpServer.once('listening', () => resolve());
  });

  try {
    const addr = httpServer.address() as AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    const healthRes = await fetch(`${base}/health`);
    assert.equal(healthRes.status, 200);

    const manifestRes = await fetch(`${base}/manifest`);
    assert.equal(manifestRes.status, 200);
    const manifest = (await manifestRes.json()) as Record<string, unknown>;
    assert.equal(manifest.playerViewMode, 'private');
    assert.equal(manifest.playerViewSchemaVersion, 1);
    assert.equal(manifest.activeRosterVersion, 1);

    const wsOpened = await new Promise<boolean>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/stream`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS /stream timeout'));
      }, 3000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        ws.close();
        resolve(true);
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    assert.equal(wsOpened, true);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (prevGameId === undefined) delete process.env.RANDSEED_GAME_ID;
    else process.env.RANDSEED_GAME_ID = prevGameId;
  }
});

test('Suite 4b: RoomEpochGate enforces epoch isolation, terminal closed/error latch, fresh-snapshot Input Gate, and restrained connect retry', () => {
  const gate = new RoomEpochGate();
  const epoch1 = gate.nextEpoch();

  assert.equal(gate.onStatusChange(epoch1, 'connected'), true);
  assert.equal(gate.canAcceptInput(epoch1, false), false);
  assert.equal(gate.acceptSnapshot(epoch1), true);
  assert.equal(gate.canAcceptInput(epoch1, false), true);
  assert.equal(gate.canAcceptInput(epoch1, true), false, 'Pending action locks input');

  assert.equal(gate.onStatusChange(epoch1, 'reconnecting'), true);
  assert.equal(gate.canAcceptInput(epoch1, false), false);
  assert.equal(gate.onStatusChange(epoch1, 'connected'), true);
  assert.equal(gate.canAcceptInput(epoch1, false), false, 'Must wait for fresh snapshot after reconnect');
  assert.equal(gate.acceptSnapshot(epoch1), true);
  assert.equal(gate.canAcceptInput(epoch1, false), true);

  gate.onStatusChange(epoch1, 'closed');
  assert.equal(gate.isTerminal, true);
  assert.equal(gate.acceptSnapshot(epoch1), false);
  assert.equal(gate.onStatusChange(epoch1, 'connected'), false);
  assert.equal(gate.canAcceptInput(epoch1, false), false);

  const epoch2 = gate.nextEpoch();
  assert.equal(gate.onStatusChange(epoch1, 'connected'), false);
  assert.equal(gate.acceptSnapshot(epoch1), false);
  assert.equal(gate.onStatusChange(epoch2, 'connected'), true);
  assert.equal(gate.acceptSnapshot(epoch2), true);
  assert.equal(gate.canAcceptInput(epoch2, false), true);

  assert.equal(
    resolveRoomBaseUrl('https://play.randseed.io/games/chess-pro/v2/index.html?lang=zh'),
    'https://play.randseed.io/games/chess-pro/v2/'
  );
  assert.equal(
    resolveRoomBaseUrl('https://play.randseed.io/tenant/app/chess/'),
    'https://play.randseed.io/tenant/app/chess/'
  );

  assert.equal(
    shouldRetryRoomConnectOnce(new RoomClientError('ROOM_SCOPE_CHANGED', 'scope', 409), 0),
    true
  );
  assert.equal(
    shouldRetryRoomConnectOnce(new RoomClientError('ROOM_SCOPE_CHANGED', 'scope', 409), 1),
    false,
    'Max 1 retry'
  );
  assert.equal(
    shouldRetryRoomConnectOnce(new RoomClientError('ROOM_FORBIDDEN', 'forbidden', 403), 0),
    false,
    'Never retry permanent 4xx'
  );
  assert.equal(
    shouldRetryRoomConnectOnce(new RoomClientError('ROOM_TIMEOUT', 'timeout', 408), 0),
    false,
    'Never retry timeout'
  );
});

test('Suite 4c: serverTimeMs timeout settles BEFORE action validation with atomic zero mutation on rejection', async () => {
  const harness = createFakePlatformDataHarness();
  const server = createRandseedChessGameServer(
    new ChessPlatformDataStore({
      fetch: harness.fetch,
      vhostMap: { 'platform.data': 'http://platform.data.test' },
    })
  );

  const initRes = await server.init({
    matchId: 'clock-det-1',
    players: ['w-player', 'b-player'],
    options: { mode: 'pvp', timeControlId: '1+0', sidePreference: 'white', skipCountdown: true },
  });

  const t0 = 1_760_000_000_000;
  const anchorTick = await server.tick(
    { tick: 1, elapsedSeconds: 0.2, serverTimeMs: t0, inputs: [] },
    initRes.state,
    ['w-player', 'b-player']
  );

  const missingGuardTick = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 0.3,
      serverTimeMs: t0 + 100,
      inputs: [
        { playerId: 'w-player', actionId: 'a-no-guard', data: { type: 'move', uci: 'e2e4' } },
        { playerId: 'guest-p', actionId: 'a-join-no-guard', data: { type: 'join_seat', seat: 'b' } },
      ],
    },
    anchorTick.state,
    ['w-player', 'b-player']
  );
  assert.equal(missingGuardTick.actionResults?.[0]?.status, 'rejected');
  assert.equal(missingGuardTick.actionResults?.[0]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(missingGuardTick.actionResults?.[1]?.status, 'rejected');
  assert.equal(missingGuardTick.actionResults?.[1]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(missingGuardTick.state.fen, INITIAL_FEN, 'Missing actionGuard must cause zero mutation');

  const validGuard = buildMoveActionGuard({
    matchId: anchorTick.state.matchId,
    ply: anchorTick.state.history.length,
    fen: anchorTick.state.fen,
    turn: anchorTick.state.turn,
    seatPlayerId: 'w-player',
  });

  const missingClockTick = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 0.4,
      inputs: [
        {
          playerId: 'w-player',
          actionId: 'a-no-clk',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: validGuard },
        },
      ],
    },
    anchorTick.state,
    ['w-player', 'b-player']
  );
  assert.equal(missingClockTick.actionResults?.[0]?.status, 'rejected');
  assert.equal(missingClockTick.actionResults?.[0]?.code, 'MISSING_SERVER_TIME');
  assert.equal(missingClockTick.state.fen, INITIAL_FEN, 'Rejected action must cause zero board mutation');

  const timeoutTick = await server.tick(
    {
      tick: 3,
      elapsedSeconds: 61.0,
      serverTimeMs: t0 + 61_000,
      inputs: [
        {
          playerId: 'w-player',
          actionId: 'a-late-move',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: validGuard },
        },
      ],
    },
    anchorTick.state,
    ['w-player', 'b-player']
  );
  assert.equal(timeoutTick.state.status, 'timeout', 'Timeout must settle before action validation');
  assert.equal(timeoutTick.state.winner, 'b');
  assert.equal(timeoutTick.state.fen, INITIAL_FEN, 'Late move must not mutate board after timeout');
  assert.equal(timeoutTick.actionResults?.[0]?.status, 'rejected');
  assert.equal(timeoutTick.actionResults?.[0]?.code, 'MATCH_ALREADY_ENDED');

  const botInit = await server.init({
    matchId: 'bot-draw-atomic',
    players: ['human-1'],
    options: { mode: 'bot', botLevel: 'novice', sidePreference: 'white', skipCountdown: true },
  });
  const drawGuard = buildMatchControlActionGuard({
    matchId: botInit.state.matchId,
    action: 'offer_draw',
    ply: botInit.state.history.length,
    status: botInit.state.status,
    drawOfferBy: botInit.state.drawOfferBy,
    seatPlayerId: 'human-1',
  });
  const drawTick = await server.tick(
    {
      tick: 1,
      elapsedSeconds: 0.2,
      serverTimeMs: t0,
      inputs: [
        {
          playerId: 'human-1',
          actionId: 'a-draw',
          data: { type: 'offer_draw', action: 'offer_draw', actionGuard: drawGuard },
        },
      ],
    },
    botInit.state,
    ['human-1']
  );
  assert.equal(drawTick.actionResults?.[0]?.status, 'rejected');
  assert.equal(drawTick.actionResults?.[0]?.code, 'BOT_DECLINED_DRAW');
  assert.equal(drawTick.state.drawOfferBy, null, 'Rejected draw offer must leave drawOfferBy null');
  assert.equal(drawTick.state.fen, botInit.state.fen);
});

/**
 * Pre-Launch Suite 5: Rating & Stats Conservation (120 matches + multi-page dedup + legacy null-safe projection)
 */
test('Suite 5: 120-match stats conservation, dual-source multi-page deduplication, and legacy snapshot projection safety', () => {
  let profile = hydratePlayerProfile({
    playerId: 'p1',
    displayName: 'Hero',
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
    const score: 1 | 0.5 | 0 = i % 3 === 0 ? 1 : i % 3 === 1 ? 0 : 0.5;
    const rated = i % 5 !== 0;
    const oppElo = 800 + (i % 8) * 120;
    const prevPeak = profile.peakElo;

    const settled = calculatePlayerSettlement({
      profile,
      color: i % 2 === 0 ? 'w' : 'b',
      opponentElo: oppElo,
      score,
      isBotOpponent: i % 4 === 0,
      rated,
    });
    profile = settled.nextProfile;

    if (score === 1) expectedWins += 1;
    else if (score === 0.5) expectedDraws += 1;
    else expectedLosses += 1;
    if (rated) expectedRated += 1;

    assert.ok(Number.isFinite(profile.elo) && profile.elo >= 400);
    assert.ok(profile.peakElo >= prevPeak, 'peakElo must be monotonically non-decreasing');
  }

  assert.equal(profile.wins, expectedWins);
  assert.equal(profile.draws, expectedDraws);
  assert.equal(profile.losses, expectedLosses);
  assert.equal(profile.wins + profile.draws + profile.losses, 120);
  assert.equal(profile.ratedGamesCount, expectedRated);

  const makeRec = (idx: number, withMoves: boolean): MatchHistoryRecord => ({
    tableId: `match-${String(idx).padStart(3, '0')}`,
    roomDoId: `room-${String(idx).padStart(3, '0')}`,
    mode: 'pvp',
    rated: true,
    timeControlId: '5+0',
    playedAt: 1_760_000_060_000 + idx * 1000,
    status: 'checkmate',
    winner: idx % 2 === 0 ? 'w' : 'b',
    white: {
      playerId: 'p1',
      displayName: 'Hero',
      kind: 'human',
      elo: 1200,
      level: 3,
      titleCode: 'C',
      connected: true,
    },
    black: {
      playerId: 'p2',
      displayName: 'Rival',
      kind: 'human',
      elo: 1200,
      level: 3,
      titleCode: 'C',
      connected: true,
    },
    initialFen: INITIAL_FEN,
    finalFen: INITIAL_FEN,
    plyCount: withMoves ? 1 : 0,
    moves: withMoves
      ? [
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
        ]
      : [],
    settlement: [],
  });

  let merged: MatchHistoryRecord[] = [];
  for (let page = 0; page < 6; page++) {
    const pageSlice = Array.from({ length: 20 }, (_, j) => makeRec(page * 20 + j, false));
    merged = mergeAndDeduplicateMatchHistory(merged, pageSlice);
  }
  const liveOverlap = Array.from({ length: 15 }, (_, j) => makeRec(105 + j, true));
  merged = mergeAndDeduplicateMatchHistory(liveOverlap, merged);

  assert.equal(merged.length, 120, 'Overlapping live + archive records must deduplicate cleanly');
  const overlapCheck = merged.find((r) => r.tableId === 'match-119');
  assert.equal(overlapCheck?.moves.length, 1, 'Richer live replay moves must not be overwritten by thin archive entry');
  assert.ok(merged[0].playedAt >= merged[merged.length - 1].playedAt, 'Sorted newest-first');

  const legacyPartial = {
    version: 1,
    matchId: 'legacy-m1',
    fen: INITIAL_FEN,
    turn: 'w',
    status: 'active',
  } as unknown as Parameters<typeof projectStateForPlayer>[0];

  const projected = projectStateForPlayer(legacyPartial, 'viewer-1') as Record<string, unknown>;
  assert.equal(projected.matchId, 'legacy-m1');
  assert.equal(projected.viewerPlayerId, 'viewer-1');
  assert.deepEqual(projected.leaderboard, []);
  assert.deepEqual(projected.history, []);
});

/**
 * Pre-Launch Suite 6: Version Sync & Build Artifact Assertions
 */
test('Suite 6: package.json / package-lock.json SDK parity and built artifacts contain Room Host transport', () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

  assert.equal(pkg.dependencies['@randseed/game-sdk'], '0.18.0');
  assert.equal(lock.packages['node_modules/@randseed/game-sdk']?.version, '0.18.0');

  const expectedServerCommit = 'f1d8c8c80166d2416580834d2f7575bcbc2a3404';
  const pkgServerSpec = String(pkg.dependencies['@randseed/server-sdk'] ?? '');
  const lockServerResolved = String(
    lock.packages['node_modules/@randseed/server-sdk']?.resolved ?? ''
  );
  assert.ok(
    pkgServerSpec.includes(expectedServerCommit),
    `package.json server-sdk must pin commit ${expectedServerCommit}`
  );
  assert.ok(
    lockServerResolved.includes(expectedServerCommit),
    `package-lock.json server-sdk resolved must pin commit ${expectedServerCommit}`
  );

  const distDir = path.join(root, 'dist');
  const distHtml = path.join(distDir, 'index.html');
  const serverBundle = path.join(root, 'build/server.mjs');
  assert.ok(fs.existsSync(distHtml) && fs.statSync(distHtml).size > 0, 'dist/index.html must exist and be non-empty');
  assert.ok(
    fs.existsSync(serverBundle) && fs.statSync(serverBundle).size > 0,
    'build/server.mjs must exist and be non-empty'
  );

  const indexHtmlSource = fs.readFileSync(distHtml, 'utf8');
  const entryAndPreloadRefs = [
    ...indexHtmlSource.matchAll(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/gi),
    ...indexHtmlSource.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["']([^"']+)["']/gi),
  ].map((match) => match[1]);
  assert.ok(entryAndPreloadRefs.length >= 1, 'dist/index.html must reference an entry module script');

  const combinedEntryJs = entryAndPreloadRefs
    .map((ref) => {
      const target = path.join(distDir, ref.replace(/^\/+/, ''));
      assert.ok(fs.existsSync(target), `referenced entry/preloaded script must exist: ${ref}`);
      return fs.readFileSync(target, 'utf8');
    })
    .join('\n');
  assert.ok(
    combinedEntryJs.includes('X-RandSeed-Room-Membership-V1') &&
      combinedEntryJs.includes('membershipRevision'),
    'entry or modulepreloaded JS must include real Room membership transport'
  );
  assert.equal(
    combinedEntryJs.includes('MockChessBackendClient'),
    false,
    'production entry bundle must exclude MockChessBackendClient'
  );

  const serverBundleSource = fs.readFileSync(serverBundle, 'utf8');
  assert.ok(serverBundleSource.includes('/health'), 'build/server.mjs must contain /health route');
  assert.ok(serverBundleSource.includes('/manifest'), 'build/server.mjs must contain /manifest route');
  assert.ok(serverBundleSource.includes('/stream'), 'build/server.mjs must contain WS /stream transport');
});
