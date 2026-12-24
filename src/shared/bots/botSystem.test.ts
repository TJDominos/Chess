import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  BUILTIN_BOT_PROFILES,
  listBotAlgorithms,
  listBotProfiles,
  registerBotAlgorithm,
  registerBotProfile,
  resolveBotProfile,
  unregisterBotAlgorithm,
  unregisterBotProfile,
} from './botRegistry';
import type { IChessBotAlgorithm } from './botContract';
import { chooseBotMoveUci, evaluateBotDrawDecision } from '../chessBotAi';
import {
  calculatePlayerSettlement,
  DEFAULT_STARTING_ELO,
  getLeagueTierInfo,
  hydratePlayerProfile,
  previewMatchEloStakes,
} from '../league';

function makeTestProfile(elo: number, ratedGamesCount = 5) {
  return hydratePlayerProfile({
    playerId: 'player-elo-test',
    displayName: 'Tester',
    elo,
    peakElo: elo,
    seasonScore: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    currentStreak: 0,
    bestStreak: 0,
    ratedGamesCount,
    updatedAt: 1_760_000_000_000,
  });
}

test('all built-in Level Bots align strictly with LEAGUE_TIERS Elo bands and have distinct algorithms', () => {
  const profiles = listBotProfiles();
  assert.equal(profiles.length, 5);

  const algorithmIds = new Set<string>();
  const displayNames = new Set<string>();

  for (let i = 0; i < profiles.length; i++) {
    const bot = profiles[i];
    assert.equal(bot.level, i);
    assert.equal(bot.levelLabel, `Lv.${i}`);
    const tier = getLeagueTierInfo(bot.elo);
    assert.equal(
      tier.level,
      bot.level,
      `Bot ${bot.id} (${bot.elo} Elo) should fall in Lv.${bot.level} band`
    );
    assert.equal(bot.titleCode, tier.titleCode);
    algorithmIds.add(bot.algorithmId);
    displayNames.add(bot.displayName);
  }

  assert.equal(algorithmIds.size, 5, 'Each built-in Bot level should run a distinct algorithm');
  assert.equal(displayNames.size, 5, 'Each built-in Bot level should have a distinct name');
  assert.ok(listBotAlgorithms().length >= 5);
});

test('legacy Bot IDs resolve cleanly to the Level-based Bot roster', () => {
  assert.equal(resolveBotProfile('novice').id, 'lv0_spark');
  assert.equal(resolveBotProfile('club').id, 'lv2_valkyrie');
  assert.equal(resolveBotProfile('tactician').id, 'lv4_obsidian');
});

test('FIDE Elo stakes scale monotonically with Bot Level and allow progression against higher-level Bots', () => {
  const starter = makeTestProfile(DEFAULT_STARTING_ELO, 2);
  const stakes = BUILTIN_BOT_PROFILES.map((bot) => previewMatchEloStakes(starter, bot.elo, true));

  // Beating a higher-level Bot always yields >= Elo than beating a lower-level Bot
  for (let i = 1; i < stakes.length; i++) {
    assert.ok(
      stakes[i].winDelta >= stakes[i - 1].winDelta,
      `Lv.${i} winDelta (${stakes[i].winDelta}) should be >= Lv.${i - 1} (${stakes[i - 1].winDelta})`
    );
  }
  assert.ok(stakes[4].winDelta > stakes[0].winDelta);

  // A 1600 Elo player beating Lv.4 Obsidian Queen (1650 Elo) can progress beyond old 1600 cap
  const advanced = makeTestProfile(1600, 20);
  const lv4Settlement = calculatePlayerSettlement({
    profile: advanced,
    color: 'w',
    opponentElo: resolveBotProfile('lv4_obsidian').elo,
    score: 1,
    isBotOpponent: true,
    rated: true,
  });
  assert.ok(
    lv4Settlement.summary.eloDelta > 0,
    `Expected positive Elo gain beating Lv.4 (1650) at 1600, got ${lv4Settlement.summary.eloDelta}`
  );
  assert.ok(lv4Settlement.nextProfile.elo <= 1700);
});

test('all Level Bots deterministically find forced Mate-in-1 without noise blundering', () => {
  // White to move: Qh7# is forced mate in 1 (Black king on g8, white queen on e4, white bishop on d3)
  const mateInOneFen = 'r1bq1rk1/ppp2ppp/2n5/8/4Q3/3B4/PPP2PPP/R1B2RK1 w - - 0 12';
  for (const bot of BUILTIN_BOT_PROFILES) {
    const move = chooseBotMoveUci(mateInOneFen, bot.id);
    assert.equal(
      move,
      'e4h7',
      `Bot ${bot.levelLabel} ${bot.displayName} should play forced mate e4h7, got ${move}`
    );
  }
});

test('tactical quiescence and master algorithms avoid losing the Queen on a defended pawn at depth horizon', () => {
  // White to move: Black has a pawn on d5 defended by Black's queen on d8; White's Queen is on d4,
  // and White also has a clean safe developing move or free capture (Nxc6? No, simple: free rook vs defended pawn).
  // Position: White Q on a4, Black pawn on d4 defended by Black pawn on e5 (wait: black pawn e5 defends d4!).
  // White also has a completely undefended Black rook on a7!
  // FEN: 6k1/r4ppp/8/4p3/Q2p4/8/5PPP/6K1 w - - 0 30
  // Wait: Qa4xe8# is even mate if back rank! Let's prevent back-rank mate with h6.
  const tacticalFen = '6k1/r4pp1/7p/4p3/Q2p4/8/5PPP/6K1 w - - 0 30';
  for (const botId of ['lv2_valkyrie', 'lv3_endgame', 'lv4_obsidian'] as const) {
    const move = chooseBotMoveUci(tacticalFen, botId);
    assert.equal(move, 'a4a7', `${botId} should capture the undefended rook a4a7, got ${move}`);
  }
});

test('position-aware Bot draw judgment refuses draws when winning and accepts when badly losing', () => {
  const blackWinningFen = '6k1/5ppp/8/8/3q4/8/5PPP/6K1 w - - 0 27';
  const declineWinning = evaluateBotDrawDecision({
    fen: blackWinningFen,
    botColor: 'b',
    botLevel: 'lv2_valkyrie',
    plyCount: 52,
  });
  assert.equal(declineWinning.accept, false);

  const blackLosingFen = '6k1/5ppp/8/8/3Q4/8/5PPP/6K1 w - - 0 13';
  const acceptLosing = evaluateBotDrawDecision({
    fen: blackLosingFen,
    botColor: 'b',
    botLevel: 'lv2_valkyrie',
    plyCount: 24,
  });
  assert.equal(acceptLosing.accept, true);

  const equalEndgameFen = '6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 24';
  const acceptEqualLate = evaluateBotDrawDecision({
    fen: equalEndgameFen,
    botColor: 'b',
    botLevel: 'lv2_valkyrie',
    plyCount: 46,
  });
  assert.equal(acceptEqualLate.accept, true);
});

test('game owners can plug in a custom standard IChessBotAlgorithm and BotProfileDefinition cleanly', () => {
  const customAlgoId = 'owner_custom_center_v1';
  const customBotId = 'lv5_owner_grand_test';

  const customAlgo: IChessBotAlgorithm = {
    id: customAlgoId,
    version: '1.0.0',
    name: {
      zh: '自定义中局测试算法',
      en: 'Custom Center Test Engine',
      es: 'Motor de Prueba Personalizado',
      fr: 'Moteur de Test Personnalisé',
    },
    description: {
      zh: '演示标准可扩展接口：优先走 e2e4',
      en: 'Demonstrates standard pluggable Bot interface',
      es: 'Demuestra la interfaz estándar extensible',
      fr: 'Démontre l’interface standard extensible',
    },
    chooseMove(ctx) {
      const chess = new Chess(ctx.fen);
      const legalMoves = chess.moves({ verbose: true });
      const preferred = legalMoves.find((m) => m.from === 'e2' && m.to === 'e4');
      const chosen = preferred ?? legalMoves[0];
      if (!chosen) return null;
      return {
        uci: `${chosen.from}${chosen.to}${chosen.promotion ?? ''}`,
        scoreCp: 35,
        depthReached: 1,
        nodes: legalMoves.length,
      };
    },
    evaluateDrawOffer: () => ({ accept: false, scoreCp: 0, reason: 'early_game' }),
  };

  try {
    registerBotAlgorithm(customAlgo);
    registerBotProfile({
      id: customBotId,
      level: 5,
      levelLabel: 'Lv.5',
      displayName: 'Aurora Grand',
      elo: 1850,
      titleCode: 'A',
      accent: { text: 'text-[#6D271C]', fill: 'bg-[#6D271C]', border: 'border-[#6D271C]' },
      algorithmId: customAlgoId,
      algorithmParams: {
        maxDepth: 1,
        quiescenceDepth: 0,
        maxNodes: 100,
        maxMs: 10,
        noiseCp: 0,
        aggression: 1,
        positionalWeight: 1,
        endgameWeight: 1,
        drawDeclineAboveCp: 50,
        drawAcceptBelowCp: -250,
      },
      tagline: {
        zh: '自定义扩展 Bot 示例',
        en: 'Owner-extended custom Bot profile',
        es: 'Bot personalizado extendido',
        fr: 'Bot personnalisé étendu',
      },
    });

    assert.equal(resolveBotProfile(customBotId).displayName, 'Aurora Grand');
    assert.equal(resolveBotProfile(customBotId).elo, 1850);

    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    assert.equal(chooseBotMoveUci(startFen, customBotId), 'e2e4');
  } finally {
    unregisterBotProfile(customBotId);
    unregisterBotAlgorithm(customAlgoId);
  }

  assert.equal(listBotProfiles().length, 5);
});
