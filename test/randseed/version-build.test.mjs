import fs from 'node:fs';
import path from 'node:path';
import {
  buildGuardedActionToken,
  canRetryStaleTickAction,
  INITIAL_FEN,
  inspectRandseedPlatform,
  RANDSEED_GAME_SDK_VERSION,
  resolveRoomBaseUrl,
  RoomClientError,
  shouldRetryRoomConnectOnce,
} from '../../build/quality-exports.mjs';

const BLOCKED_SHELL_ESCAPES = ['window.top', 'top.location', 'parent.location', 'window.parent'];
const BROWSER_CODE_EXTS = new Set(['.html', '.htm', '.js', '.mjs', '.cjs']);

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full));
    else if (entry.isFile()) results.push(full);
  }
  return results;
}

export default async function versionBuildScenario({ assert }) {
  // 1. Multi-segment URL prefix preservation
  assert.equal(
    resolveRoomBaseUrl('https://play.randseed.org/sandbox/games/chess-pro/v2/index.html?lang=en#top'),
    'https://play.randseed.org/sandbox/games/chess-pro/v2/'
  );
  assert.equal(
    resolveRoomBaseUrl('https://play.randseed.org/tenant/app/chess'),
    'https://play.randseed.org/tenant/app/chess/'
  );

  // 2. Bounded single retry on ROOM_SCOPE_CHANGED; zero retry on 4xx or timeout
  const scopeErr = new RoomClientError('ROOM_SCOPE_CHANGED', 'scope rotated', 409);
  assert.equal(shouldRetryRoomConnectOnce(scopeErr, 0), true);
  assert.equal(shouldRetryRoomConnectOnce(scopeErr, 1), false);
  assert.equal(
    shouldRetryRoomConnectOnce(new RoomClientError('ROOM_FORBIDDEN', 'forbidden', 403), 0),
    false
  );
  assert.equal(
    shouldRetryRoomConnectOnce(new RoomClientError('ROOM_START_TIMEOUT', 'timeout', 408), 0),
    false
  );

  // 3. Stale-tick guard reconciliation rejects mismatched room or non-advancing tick
  const wire = {
    version: 1,
    matchId: 'vb-m1',
    fen: INITIAL_FEN,
    turn: 'w',
    status: 'active',
    history: [],
  };
  const action = { type: 'move', uci: 'e2e4' };
  const guard = buildGuardedActionToken(action, wire, 'p-white');
  const staleTickErr = new RoomClientError('ROOM_CONFLICT', 'stale', 409, undefined, undefined, 'stale_tick');

  assert.equal(
    canRetryStaleTickAction({
      error: staleTickErr,
      action,
      initialGuard: guard,
      initialRoomId: 'room-1',
      initialMatchId: 'vb-m1',
      initialPlayerId: 'p-white',
      initialTick: 5,
      status: 'connected',
      currentRoomId: 'room-1',
      currentPlayerId: 'p-white',
      latestSnapshot: { matchId: 'vb-m1', tick: 6 },
      latestState: wire,
    }),
    guard
  );
  assert.equal(
    canRetryStaleTickAction({
      error: staleTickErr,
      action,
      initialGuard: guard,
      initialRoomId: 'room-1',
      initialMatchId: 'vb-m1',
      initialPlayerId: 'p-white',
      initialTick: 5,
      status: 'connected',
      currentRoomId: 'room-2',
      currentPlayerId: 'p-white',
      latestSnapshot: { matchId: 'vb-m1', tick: 6 },
      latestState: wire,
    }),
    null
  );

  // 4. Pinned runtime SDK version & package.json / package-lock.json lock parity
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(RANDSEED_GAME_SDK_VERSION, '0.17.0');
  assert.equal(inspectRandseedPlatform().sdkVersion, '0.17.0');
  assert.equal(pkg.dependencies['@randseed/game-sdk'], '0.17.0');
  assert.equal(lock.packages['node_modules/@randseed/game-sdk']?.version, '0.17.0');

  const expectedSha = '7224e6c56ab4339c998539ac93709d30d8db5dc0';
  assert.ok(String(pkg.dependencies['@randseed/server-sdk']).includes(expectedSha));
  assert.ok(
    String(lock.packages['node_modules/@randseed/server-sdk']?.resolved ?? '').includes(expectedSha)
  );

  // 5. Verify production browser output (including SDK, vendor, and lazy chunks) has zero shell escapes
  const distDir = path.join(root, 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  assert.ok(fs.existsSync(indexHtmlPath));
  const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  const distCodeFiles = walkFiles(distDir).filter((f) =>
    BROWSER_CODE_EXTS.has(path.extname(f).toLowerCase())
  );
  assert.ok(distCodeFiles.length >= 2);
  for (const filePath of distCodeFiles) {
    const lowered = fs.readFileSync(filePath, 'utf8').toLowerCase();
    for (const pattern of BLOCKED_SHELL_ESCAPES) {
      assert.equal(lowered.includes(pattern), false);
    }
  }

  // 6. Verify Open Room requirement: Room membership transport ships in an entry module
  //    or a `<link rel="modulepreload">` preloaded JS chunk referenced by `dist/index.html`,
  //    and MockChessBackendClient is strictly excluded from production output.
  const entryAndPreloadRefs = [
    ...indexHtml.matchAll(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/gi),
    ...indexHtml.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["']([^"']+)["']/gi),
  ].map((match) => match[1]);
  assert.ok(entryAndPreloadRefs.length >= 1);

  let foundMembershipHeader = false;
  let foundMembershipRevision = false;
  let foundRoomProtocolHeader = false;
  for (const ref of entryAndPreloadRefs) {
    const relPath = ref.replace(/^\/+/, '');
    const chunkPath = path.join(distDir, relPath);
    assert.ok(fs.existsSync(chunkPath));
    const chunkCode = fs.readFileSync(chunkPath, 'utf8');
    if (chunkCode.includes('X-RandSeed-Room-Membership-V1')) {
      foundMembershipHeader = true;
    }
    if (chunkCode.includes('membershipRevision')) {
      foundMembershipRevision = true;
    }
    if (chunkCode.includes('X-RandSeed-Room-Protocol')) {
      foundRoomProtocolHeader = true;
    }
    assert.equal(chunkCode.includes('MockChessBackendClient'), false);
  }
  assert.equal(foundMembershipHeader, true);
  assert.equal(foundMembershipRevision, true);
  assert.equal(foundRoomProtocolHeader, true);
}
