import type { JsonValue } from '@randseed/game-sdk';
import { DEFAULT_STARTING_ELO, hydratePlayerProfile } from '../../shared/league';
import type { PlayerProfile } from '../../shared/types';
import { loadRandseedProgress, saveRandseedProgress } from './randseedSdkRuntime';

const CLOUD_CACHE_SCHEMA_VERSION = 1;

interface SerializedProfileCache {
  [key: string]: JsonValue;
  playerId: string;
  displayName: string;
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
}

interface ChessCloudServerSnapshot {
  [key: string]: JsonValue;
  profile: SerializedProfileCache | null;
  leaderboard: SerializedProfileCache[];
  syncedAtMs: number;
}

function serializeProfile(profile: PlayerProfile): SerializedProfileCache {
  return {
    playerId: profile.playerId,
    displayName: profile.displayName,
    elo: profile.elo,
    peakElo: profile.peakElo,
    seasonScore: profile.seasonScore,
    wins: profile.wins,
    draws: profile.draws,
    losses: profile.losses,
    currentStreak: profile.currentStreak,
    bestStreak: profile.bestStreak,
    ratedGamesCount: profile.ratedGamesCount,
    updatedAt: profile.updatedAt,
  };
}

function parseSerializedProfile(raw: JsonValue | undefined): PlayerProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, JsonValue>;
  if (typeof obj.playerId !== 'string' || !obj.playerId) return null;
  const num = (key: string, fallback: number): number =>
    typeof obj[key] === 'number' && Number.isFinite(obj[key]) ? (obj[key] as number) : fallback;

  return hydratePlayerProfile({
    playerId: obj.playerId,
    displayName:
      typeof obj.displayName === 'string' && obj.displayName.trim()
        ? obj.displayName.trim()
        : `Player ${obj.playerId.slice(-4).toUpperCase()}`,
    elo: num('elo', DEFAULT_STARTING_ELO),
    peakElo: num('peakElo', num('elo', DEFAULT_STARTING_ELO)),
    seasonScore: num('seasonScore', 0),
    wins: num('wins', 0),
    draws: num('draws', 0),
    losses: num('losses', 0),
    currentStreak: num('currentStreak', 0),
    bestStreak: num('bestStreak', 0),
    ratedGamesCount: num('ratedGamesCount', 0),
    updatedAt: num('updatedAt', Date.now()),
  });
}

/**
 * Loads the last server-verified profile and leaderboard snapshot from RandSeed Player Shell
 * cloud storage (`RuntimeClient.storage.getProgress`) so the Lobby displays server stats
 * immediately before opening a Room. Returns `null` when unavailable (e.g. Sandbox).
 */
export async function loadServerSyncedCloudSnapshot(): Promise<{
  profile: PlayerProfile | null;
  leaderboard: PlayerProfile[];
  revision?: number;
} | null> {
  try {
    const envelope = await loadRandseedProgress<ChessCloudServerSnapshot>('auto');
    if (!envelope || envelope.schemaVersion !== CLOUD_CACHE_SCHEMA_VERSION) {
      return null;
    }
    const payload = envelope.data;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }
    const profile = parseSerializedProfile(payload.profile ?? undefined);
    const leaderboard = Array.isArray(payload.leaderboard)
      ? payload.leaderboard
          .map((item) => parseSerializedProfile(item))
          .filter((item): item is PlayerProfile => item !== null)
      : [];
    return {
      profile,
      leaderboard,
      revision: envelope.revision,
    };
  } catch {
    return null;
  }
}

/**
 * Mirrors server-authoritative `platform.data` profile and standings into RandSeed cloud storage
 * (`RuntimeClient.storage.saveProgress`) when advertised by the Player Shell.
 */
export async function saveServerSyncedCloudSnapshot(params: {
  profile: PlayerProfile;
  leaderboard: PlayerProfile[];
  baseRevision?: number;
}): Promise<number | undefined> {
  try {
    const data: ChessCloudServerSnapshot = {
      profile: serializeProfile(params.profile),
      leaderboard: params.leaderboard.slice(0, 35).map(serializeProfile),
      syncedAtMs: Date.now(),
    };
    const result = await saveRandseedProgress<ChessCloudServerSnapshot>({
      schemaVersion: CLOUD_CACHE_SCHEMA_VERSION,
      slotId: 'auto',
      ...(params.baseRevision !== undefined ? { baseRevision: params.baseRevision } : {}),
      summary: {
        level: Math.max(0, Math.trunc(params.profile.level)),
        score: Math.max(0, Math.trunc(params.profile.elo)),
        playTimeSec: Math.max(0, (params.profile.wins + params.profile.draws + params.profile.losses) * 60),
        milestones: params.profile.wins > 0 ? ['first_win'] : [],
        leaderboards: [],
      },
      data,
    });
    return result?.revision ?? params.baseRevision;
  } catch {
    return params.baseRevision;
  }
}

export class LiveCloudProgressSyncer {
  private revision: number | undefined;
  private lastSyncKey = '';

  async hydrate(
    isActive: () => boolean,
    onLoaded: (payload: { profile: PlayerProfile | null; leaderboard: PlayerProfile[] }) => void
  ): Promise<void> {
    const saved = await loadServerSyncedCloudSnapshot();
    if (!isActive() || !saved) return;
    this.revision = saved.revision;
    onLoaded({ profile: saved.profile, leaderboard: saved.leaderboard });
  }

  sync(isActive: () => boolean, profile: PlayerProfile, leaderboard: PlayerProfile[]): void {
    const key = `${profile.playerId}:${profile.elo}:${profile.wins}:${profile.draws}:${profile.losses}:${profile.seasonScore}:${leaderboard.length}`;
    if (key === this.lastSyncKey) return;
    this.lastSyncKey = key;
    void saveServerSyncedCloudSnapshot({
      profile,
      leaderboard,
      baseRevision: this.revision,
    }).then((rev) => {
      if (isActive() && rev !== undefined) {
        this.revision = rev;
      }
    });
  }

  reset(): void {
    this.lastSyncKey = '';
  }
}
