import {
  buildGuardedActionToken,
  CHESS_SEAT_STATS_COLLECTION,
  ChessPlatformDataStore,
  createRandseedChessGameServer,
  RoomEpochGate,
  toSeatStatsKey,
} from '../../build/quality-exports.mjs';
import { createDriver } from './bind-room-driver.mjs';
import { createFakePlatformData } from './fakePlatformData.mjs';
import { verifyRoomConnectionLifecycle } from './support/room-connection.mjs';

function makeStore(fake) {
  return new ChessPlatformDataStore({
    fetch: fake.fetch,
    vhostMap: { 'platform.data': 'http://platform.data.test' },
  });
}

export default async function multiRoomScenario(context) {
  const { assert } = context;

  // 0. Official game-bound Room connection lifecycle check against real LiveChessBackendClient
  await verifyRoomConnectionLifecycle(context, {
    entry: 'on-demand',
    targetProtocol: 2,
    createDriver,
  });

  // 0b. Public Room roster displayName & avatarUrl mapping + stale profile cleanup on leave/denial
  const profileDriver = await createDriver();
  await profileDriver.start();
  await profileDriver.play();
  await profileDriver.emit('current', { type: 'status', status: 'connected' });
  await profileDriver.emit('current', { type: 'snapshot', id: 'prof-1', phase: 'active' });
  await profileDriver.emit('current', {
    type: 'players',
    players: [
      { playerId: 'seat-a', displayName: 'Alice GM', avatarUrl: 'https://cdn.example/alice.png' },
      { playerId: 'seat-b', displayName: 'Guest Bob' },
    ],
  });
  const connectedView = profileDriver.observe();
  assert.equal(connectedView.profile?.displayName, 'Alice GM');
  assert.equal(connectedView.profile?.avatarUrl, 'https://cdn.example/alice.png');
  assert.equal(connectedView.onlineCount, 2);
  assert.equal(connectedView.onlinePlayers[1]?.avatarUrl, undefined);

  await profileDriver.leave();
  const afterLeave = profileDriver.observe();
  assert.equal(afterLeave.onlineCount, null);
  assert.equal(afterLeave.profile?.avatarUrl, undefined);
  assert.equal(afterLeave.snapshotId, null);

  // 1. Order A: connected BEFORE snapshot -> input stays locked until snapshot arrives
  const gate = new RoomEpochGate();
  const epoch1 = gate.nextEpoch();
  assert.equal(gate.onStatusChange(epoch1, 'connected'), true);
  assert.equal(gate.canAcceptInput(epoch1, false), false);
  assert.equal(gate.acceptSnapshot(epoch1), true);
  assert.equal(gate.canAcceptInput(epoch1, false), true);

  // 2. Order B: snapshot arrives BEFORE connected -> input stays locked until connected, then opens
  const epoch2 = gate.nextEpoch();
  assert.equal(gate.onStatusChange(epoch2, 'connecting'), true);
  assert.equal(gate.acceptSnapshot(epoch2), true);
  assert.equal(gate.canAcceptInput(epoch2, false), false);
  assert.equal(gate.onStatusChange(epoch2, 'connected'), true);
  assert.equal(gate.canAcceptInput(epoch2, false), true);

  // 3. Stale events from old epoch1 are discarded
  assert.equal(gate.onStatusChange(epoch1, 'connected'), false);
  assert.equal(gate.acceptSnapshot(epoch1), false);
  assert.equal(gate.canRenderTerminalSnapshot(epoch1), false);

  // 4. Final snapshot after close renders terminal state while input remains locked forever
  assert.equal(gate.onStatusChange(epoch2, 'closed'), true);
  assert.equal(gate.isTerminal, true);
  assert.equal(gate.canAcceptInput(epoch2, false), false);
  assert.equal(gate.acceptSnapshot(epoch2), false);
  assert.equal(gate.canRenderTerminalSnapshot(epoch2), true);
  assert.equal(gate.onStatusChange(epoch2, 'connected'), false);
  assert.equal(gate.canAcceptInput(epoch2, false), false);

  // 5. Cross-room isolation & mid-match reconnect between Room A and Room B
  const fake = createFakePlatformData();
  const roomA = createRandseedChessGameServer(makeStore(fake));
  const roomB = createRandseedChessGameServer(makeStore(fake));

  const initA = await roomA.init({
    matchId: 'multi-room-A',
    players: ['traveler', 'opponent-a'],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true },
  });

  // Traveler plays 1. e4 in Room A then disconnects
  const moveAGuard = buildGuardedActionToken({ type: 'move', uci: 'e2e4' }, initA.state, 'traveler');
  const moveA = roomA.tick(
    {
      tick: 1,
      elapsedSeconds: 1.0,
      serverTimeMs: 1_760_010_000_000,
      inputs: [
        {
          playerId: 'traveler',
          actionId: 'a-e4',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: moveAGuard },
        },
      ],
    },
    initA.state,
    ['traveler', 'opponent-a']
  );
  assert.equal(moveA.actionResults?.[0]?.status, 'applied');
  const fenAfterE4 = moveA.state.fen;
  const leftA = roomA.onPlayerLeave('traveler', moveA.state, ['opponent-a']);

  // Traveler wins a match in Room B and persists updated cloud Elo
  const initB = await roomB.init({
    matchId: 'multi-room-B',
    players: ['traveler', 'opponent-b'],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true },
  });
  const resignBGuard = buildGuardedActionToken({ type: 'resign' }, initB.state, 'opponent-b');
  const winB = roomB.tick(
    {
      tick: 1,
      elapsedSeconds: 1.0,
      serverTimeMs: 1_760_010_005_000,
      inputs: [
        {
          playerId: 'opponent-b',
          actionId: 'b-resign',
          data: { type: 'resign', action: 'resign', actionGuard: resignBGuard },
        },
      ],
    },
    initB.state,
    ['traveler', 'opponent-b']
  );
  assert.equal(winB.actionResults?.[0]?.status, 'applied');
  assert.deepEqual(
    winB.resultUnits?.[0]?.participants.map((p) => p.playerId).sort(),
    ['opponent-b', 'traveler']
  );
  await roomB.flushBackgroundJobs();
  const cloudTraveler = fake.getRecord(CHESS_SEAT_STATS_COLLECTION, toSeatStatsKey('traveler'));
  assert.ok(cloudTraveler && cloudTraveler.value.wins === 1);
  assert.ok(cloudTraveler.value.elo > 800);

  // Room A ticks while traveler is away: must NOT overwrite Room B's cloud record
  fake.resetCounts();
  const awayTickA = roomA.tick(
    { tick: 2, elapsedSeconds: 2.0, serverTimeMs: 1_760_010_006_000, inputs: [] },
    leftA.state,
    ['opponent-a']
  );
  await roomA.flushBackgroundJobs();
  assert.equal(fake.getCounts().writes, 0);

  // Traveler rejoins Room A: preserves mid-match FEN and refreshes latest Room B cloud Elo
  const rejoinA = roomA.onPlayerJoin('traveler', awayTickA.state, ['traveler', 'opponent-a']);
  await roomA.flushBackgroundJobs();
  const postRejoinTick = roomA.tick(
    { tick: 3, elapsedSeconds: 2.2, serverTimeMs: 1_760_010_006_200, inputs: [] },
    rejoinA.state,
    ['traveler', 'opponent-a']
  );
  assert.equal(postRejoinTick.state.fen, fenAfterE4);
  assert.equal(postRejoinTick.state.seats.w.elo, cloudTraveler.value.elo);
  assert.equal(postRejoinTick.state.seatStats['traveler']?.wins, 1);
}
