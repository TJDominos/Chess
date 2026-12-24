import { gameplayManifest } from '@randseed/server-sdk';
import gameplayProfile from '../../randseed.gameplay.json' with { type: 'json' };
import type { ChessColor } from '../../src/shared/types.ts';
import type {
  AuthoritativeChessState,
  RandseedGameManifest,
  RandseedResultUnit,
} from './types.ts';

export function buildChessGameManifest(): RandseedGameManifest {
  return {
    title: 'Chess Pro',
    version: '1.0.0',
    minPlayers: 1,
    maxPlayers: 2,
    tickRateHz: 10,
    persistentTable: false,
    playerViewMode: 'private',
    playerViewSchemaVersion: 1,
    activeRosterVersion: 1,
    ...gameplayManifest(gameplayProfile),
    optionsSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['pvp', 'bot'] },
        timeControlId: {
          type: 'string',
          enum: ['1+0', '2+1', '3+0', '3+2', '5+0', '10+0', '15+10', 'unlimited'],
        },
        botLevel: {
          type: 'string',
          enum: [
            'lv0_spark',
            'lv1_sentinel',
            'lv2_valkyrie',
            'lv3_endgame',
            'lv4_obsidian',
            'novice',
            'club',
            'tactician',
          ],
        },
        sidePreference: { type: 'string', enum: ['white', 'black', 'random'] },
        rated: { type: 'boolean' },
      },
      additionalProperties: true,
    },
    resultDefinition: {
      version: '1.0.0',
      unitTypes: ['match'],
      metrics: [
        {
          id: 'wins',
          scope: 'participant',
          unit: 'count',
          unitTypes: ['match'],
          aggregation: 'sum',
        },
        {
          id: 'draws',
          scope: 'participant',
          unit: 'count',
          unitTypes: ['match'],
          aggregation: 'sum',
        },
        {
          id: 'losses',
          scope: 'participant',
          unit: 'count',
          unitTypes: ['match'],
          aggregation: 'sum',
        },
        {
          id: 'pliesPlayed',
          scope: 'participant',
          unit: 'count',
          unitTypes: ['match'],
          aggregation: 'sum',
        },
      ],
    },
  };
}

export function buildMatchResultUnits(
  state: AuthoritativeChessState,
  assignedRoster?: readonly string[]
): RandseedResultUnit[] {
  const assignedRosterSet =
    assignedRoster && assignedRoster.length > 0 ? new Set(assignedRoster) : null;
  const seenPlayers = new Set<string>();
  const participants = (['w', 'b'] as ChessColor[]).flatMap((color) => {
    const seat = state.seats[color];
    if (seat.kind !== 'human') return [];
    if (assignedRosterSet && !assignedRosterSet.has(seat.playerId)) return [];
    if (seenPlayers.has(seat.playerId)) return [];
    seenPlayers.add(seat.playerId);
    const outcome: 'win' | 'loss' | 'draw' =
      state.winner === null ? 'draw' : state.winner === color ? 'win' : 'loss';
    const rank = outcome === 'win' ? 1 : outcome === 'draw' ? 1 : 2;
    return [
      {
        playerId: seat.playerId,
        outcome,
        rank,
        metrics: {
          wins: outcome === 'win' ? 1 : 0,
          draws: outcome === 'draw' ? 1 : 0,
          losses: outcome === 'loss' ? 1 : 0,
          pliesPlayed: state.history.length,
        },
      },
    ];
  });

  if (participants.length === 0) {
    return [];
  }

  return [
    {
      schemaVersion: 1,
      eventId: `match-result:${state.matchId}`,
      matchId: state.matchId,
      unitId: 'final',
      unitType: 'match',
      rulesVersion: '1.0.0',
      definitionVersion: '1.0.0',
      participants,
    },
  ];
}
