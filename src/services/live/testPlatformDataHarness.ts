import {
  CHESS_SEAT_STATS_COLLECTION,
  type ChessSeatStatsDoc,
} from '../../../server/game/chessDataStore';

export interface FakePlatformDataHarness {
  fetch: typeof fetch;
  stats: {
    getCalls: number;
    queryCalls: number;
    mutateCalls: number;
    schemaCalls: number;
  };
  setDelayMs: (ms: number) => void;
  getSeatDoc: (seatKey: string) => ChessSeatStatsDoc | null;
  resetCounts: () => void;
}

/**
 * Deterministic in-memory RandSeed `platform.data` HTTP v1 test harness with
 * optional latency injection and call counters for pre-launch regression tests.
 */
export function createFakePlatformDataHarness(
  initialSeats: ChessSeatStatsDoc[] = [],
  initialDelayMs = 0
): FakePlatformDataHarness {
  const collections = new Map<
    string,
    Map<string, { value: Record<string, unknown>; revision: number }>
  >();
  const seatMap = new Map<string, { value: Record<string, unknown>; revision: number }>();
  for (const doc of initialSeats) {
    seatMap.set(doc.seatKey, { value: { ...doc }, revision: 1 });
  }
  collections.set(CHESS_SEAT_STATS_COLLECTION, seatMap);

  let delayMs = initialDelayMs;
  const stats = { getCalls: 0, queryCalls: 0, mutateCalls: 0, schemaCalls: 0 };

  const waitDelay = async () => {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  };

  const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const path = new URL(url).pathname;
    const envelope = init?.body ? JSON.parse(String(init.body)) : {};
    const body = envelope.request ?? {};

    if (path.endsWith('/schema')) {
      stats.schemaCalls += 1;
      return new Response(JSON.stringify({ success: true, data: { ok: true } }), { status: 200 });
    }

    await waitDelay();

    if (path.endsWith('/get')) {
      stats.getCalls += 1;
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
      stats.mutateCalls += 1;
      const items: Array<{ collection: string; id: string; revision: number; deleted: boolean }> =
        [];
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
      stats.queryCalls += 1;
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

  return {
    fetch: fakeFetch,
    stats,
    setDelayMs: (ms: number) => {
      delayMs = ms;
    },
    getSeatDoc: (seatKey: string) => {
      const rec = collections.get(CHESS_SEAT_STATS_COLLECTION)?.get(seatKey);
      return rec ? ({ ...rec.value } as unknown as ChessSeatStatsDoc) : null;
    },
    resetCounts: () => {
      stats.getCalls = 0;
      stats.queryCalls = 0;
      stats.mutateCalls = 0;
      stats.schemaCalls = 0;
    },
  };
}
