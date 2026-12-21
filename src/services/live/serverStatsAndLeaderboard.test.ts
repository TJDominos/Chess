import test from 'node:test';
import assert from 'node:assert/strict';
import type { RoomPlayer, RoomSnapshot } from '@randseed/game-sdk';
import { INITIAL_FEN } from '../../shared/chessEngine';
import { toSeatStatsKey } from '../../shared/seatKey';
import {
  CHESS_SEAT_STATS_COLLECTION,
  ChessPlatformDataStore,
  type ChessSeatStatsDoc,
} from '../../../server/game/chessDataStore';
import { createRandseedChessGameServer } from '../../../server/game/randseedGameServer';
import {
  projectRoomPlayersToOnlineSummaries,
  projectRoomSnapshotToTable,
  projectServerLeaderboard,
} from './liveRoomProjector';
import type { AuthoritativeWireState } from './randseedRoomAdapter';

/**
 * In-memory stub implementing RandSeed `platform.data` HTTP v1 protocol so we can test
 * real `ChessPlatformDataStore` + `createRandseedChessGameServer` round-trips deterministically.
 */
function createFakePlatformDataFetch(initialSeats: ChessSeatStatsDoc[] = []): typeof fetch {
  const collections = new Map<string, Map<string, { value: Record<string, unknown>; revision: number }>>();
  const seatMap = new Map<string, { value: Record<string, unknown>; revision: number }>();
  for (const doc of initialSeats) {
    seatMap.set(doc.seatKey, { value: { ...doc }, revision: 1 });
  }
  collections.set(CHESS_SEAT_STATS_COLLECTION, seatMap);

  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const path = new URL(url).pathname;
    const envelope = init?.body ? JSON.parse(String(init.body)) : {};
    const body = envelope.request ?? {};

    if (path.endsWith('/schema')) {
      return new Response(JSON.stringify({ success: true, data: { ok: true } }), { status: 200 });
    }

    if (path.endsWith('/get')) {
      const col = collections.get(body.collection);
      const rec = col?.get(body.id);
      if (!rec) {
        return new Response(JSON.stringify({ success: true, data: null }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { id: body.id, value: rec.value, revision: rec.revision, deleted: false },
        }),
        { status: 200 }
      );
    }

    if (path.endsWith('/mutate')) {
      const items: Array<{ collection: string; id: string; revision: number; deleted: boolean }> = [];
      for (const m of body.mutations ?? []) {
        let col = collections.get(m.collection);
        if (!col) {
          col = new Map();
          collections.set(m.collection, col);
        }
        const existing = col.get(m.id);
        const currentRev = existing?.revision ?? 0;
        if (m.expectedRevision !== currentRev) {
          return new Response(JSON.stringify({ code: 'DATA_REVISION_CONFLICT' }), { status: 409 });
        }
        const nextRev = currentRev + 1;
        col.set(m.id, { value: m.value, revision: nextRev });
        items.push({ collection: m.collection, id: m.id, revision: nextRev, deleted: false });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { idempotencyKey: body.idempotencyKey, items },
        }),
        { status: 200 }
      );
    }

    if (path.endsWith('/query')) {
      const col = collections.get(body.collection);
      const rows = col ? Array.from(col.entries()) : [];
      const orderField = body.orderBy?.field;
      const dir = body.orderBy?.direction === 'asc' ? 1 : -1;
      if (orderField) {
        rows.sort(([, a], [, b]) => {
          const av = Number(a.value[orderField] ?? 0);
          const bv = Number(b.value[orderField] ?? 0);
          return (av - bv) * dir;
        });
      }
      const limited = rows.slice(0, body.limit ?? 20).map(([id, rec]) => ({
        id,
        value: rec.value,
        revision: rec.revision,
        deleted: false,
      }));
      return new Response(
        JSON.stringify({ success: true, data: { items: limited, nextCursor: null } }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ code: 'UNKNOWN_PATH', path }), { status: 404 });
  }) as typeof fetch;
}

test('server init hydrates durable seatStats and leaderboard from platform.data, settles match, and updates both', async () => {
  const aliceId = 'player-alice-01';
  const bobId = 'player-bob-02';
  const carolId = 'player-carol-03';

  const seeded: ChessSeatStatsDoc[] = [
    {
      seatKey: toSeatStatsKey(carolId),
      elo: 1850,
      peakElo: 1880,
      seasonScore: 620,
      wins: 14,
      draws: 2,
      losses: 3,
      ratedGames: 19,
      currentStreak: 4,
      bestStreak: 6,
      lastMatchId: 'prev-m1',
      updatedAtMs: 1700000001000,
    },
    {
      seatKey: toSeatStatsKey(aliceId),
      elo: 1420,
      peakElo: 1450,
      seasonScore: 910,
      wins: 9,
      draws: 1,
      losses: 4,
      ratedGames: 14,
      currentStreak: 2,
      bestStreak: 5,
      lastMatchId: 'prev-m2',
      updatedAtMs: 1700000002000,
    },
  ];

  const store = new ChessPlatformDataStore({
    fetch: createFakePlatformDataFetch(seeded),
    vhostMap: { 'platform.data': 'http://platform.data.test' },
  });
  const server = createRandseedChessGameServer(store);

  // 1. init() hydrates persisted seatStats & Elo-sorted leaderboard
  const initRes = await server.init({
    matchId: 'match-live-99',
    players: [aliceId, bobId],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true, rated: true },
  });

  assert.equal(initRes.state.seats.w.elo, 1420);
  assert.equal(initRes.state.seatStats[aliceId]?.wins, 9);
  assert.equal(initRes.state.seatStats[aliceId]?.seasonScore, 910);
  assert.equal(initRes.state.seatStats[bobId]?.elo, 800);
  assert.equal(initRes.state.leaderboard.length, 2);
  assert.equal(initRes.state.leaderboard[0].seatKey, toSeatStatsKey(carolId));
  assert.equal(initRes.state.leaderboard[1].seatKey, toSeatStatsKey(aliceId));

  // 2. request_leaderboard action re-queries platform.data sorted by seasonScore
  const sortTick = await server.tick(
    {
      tick: 1,
      elapsedSeconds: 0.2,
      inputs: [
        {
          playerId: aliceId,
          actionId: 'act-lb-1',
          data: { type: 'request_leaderboard', sortBy: 'seasonScore' },
        },
      ],
    },
    initRes.state
  );
  assert.equal(sortTick.state.leaderboardSortBy, 'seasonScore');
  assert.equal(sortTick.state.leaderboard[0].seatKey, toSeatStatsKey(aliceId));
  assert.equal(sortTick.actionResults?.[0]?.status, 'applied');

  // 3. Bob resigns -> server settles both players to platform.data, updates seatStats, settlement, & leaderboard
  const endTick = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 1.0,
      serverTimeMs: 1700000100000,
      inputs: [{ playerId: bobId, actionId: 'act-resign-1', data: { type: 'resign' } }],
    },
    sortTick.state
  );

  assert.equal(endTick.state.status, 'resigned');
  assert.equal(endTick.state.winner, 'w');
  assert.equal(endTick.state.persistence.durableSaved, true);
  assert.equal(endTick.state.seatStats[aliceId].wins, 10);
  assert.equal(endTick.state.seatStats[bobId].losses, 1);
  assert.ok(endTick.state.ratingSettlement && endTick.state.ratingSettlement.length === 2);
  assert.equal(endTick.state.leaderboard.length, 3);

  // 4. Project authoritative RoomSnapshot into UI personal profile, online roster, & Ranks standings
  const roster: RoomPlayer[] = [
    { playerId: aliceId, joinedAt: 1700000000000, displayName: 'Alice GM' },
    { playerId: bobId, joinedAt: 1700000005000, displayName: 'Bob Club' },
  ];
  const wire = endTick.state as unknown as AuthoritativeWireState;
  const snapshot: RoomSnapshot = {
    type: 'snapshot',
    scope: { gameId: 'game-chess', environment: 'dev', versionId: 'v1' },
    matchId: endTick.state.matchId,
    matchSeq: 1,
    tick: 2,
    state: wire,
    broadcasts: [],
    gameResult: { over: true },
    players: roster,
  };

  const projected = projectRoomSnapshotToTable(wire, snapshot, 'room-99', aliceId, roster);
  assert.ok(projected.profile);
  assert.equal(projected.profile.displayName, 'Alice GM');
  assert.equal(projected.profile.wins, 10);
  assert.equal(projected.profile.draws, 1);
  assert.equal(projected.profile.losses, 4);
  assert.ok(projected.profile.seasonScore > 910);
  assert.ok(projected.table.ratingSettlement && projected.table.ratingSettlement.length === 2);

  assert.ok(projected.leaderboard);
  assert.equal(projected.leaderboard.length, 3);
  const aliceRow = projected.leaderboard.find((p) => p.playerId === aliceId);
  assert.ok(aliceRow, 'Current player row must map seatKey back to playerId so Ranks highlights You');
  assert.equal(aliceRow.displayName, 'Alice GM');
  assert.equal(aliceRow.wins, 10);

  const carolRow = projected.leaderboard.find((p) => p.elo === 1850);
  assert.ok(carolRow);
  assert.equal(carolRow.wins, 14);
  assert.ok(carolRow.displayName.startsWith('Player '));

  const online = projectRoomPlayersToOnlineSummaries(roster, projected.table, wire.seatStats);
  assert.equal(online[0].wins, 10);
  assert.ok(online[0].winRate > 60);
});

test('projectServerLeaderboard returns empty array cleanly when server has no standings yet', () => {
  const empty = projectServerLeaderboard([], 'p-1', []);
  assert.deepEqual(empty, []);

  const wire: AuthoritativeWireState = {
    version: 1,
    matchId: 'm-empty',
    fen: INITIAL_FEN,
    turn: 'w',
    status: 'active',
    leaderboard: [],
  };
  const snapshot: RoomSnapshot = {
    type: 'snapshot',
    scope: { gameId: 'game-chess', environment: 'dev', versionId: 'v1' },
    matchId: 'm-empty',
    matchSeq: 1,
    tick: 1,
    state: wire,
    broadcasts: [],
    gameResult: { over: false },
  };
  const projected = projectRoomSnapshotToTable(wire, snapshot, 'room-1', 'p-1', []);
  assert.deepEqual(projected.leaderboard, []);
});
