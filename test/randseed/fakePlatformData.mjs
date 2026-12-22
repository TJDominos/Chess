/**
 * Deterministic offline double for RandSeed `platform.data` v1 RPC endpoints
 * (`/schema`, `/get`, `/mutate`, `/query`).
 * Supports programmable read/write failure injection, CAS 409 revision conflicts,
 * idempotency key replay, and deferred read gates for `test/randseed/*.test.mjs`.
 */
export function createFakePlatformData(seed = {}) {
  const collections = new Map();
  const idempotencyReceipts = new Map();
  const deferredReads = new Map();

  let failNextReads = 0;
  let failNextWrites = 0;
  let conflictNextPut = false;
  let readCount = 0;
  let writeCount = 0;

  for (const [col, entries] of Object.entries(seed)) {
    const map = new Map();
    for (const [id, rec] of Object.entries(entries)) {
      map.set(id, structuredClone(rec));
    }
    collections.set(col, map);
  }

  function getCol(name) {
    let map = collections.get(name);
    if (!map) {
      map = new Map();
      collections.set(name, map);
    }
    return map;
  }

  function jsonResp(status, body) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }

  function deferNextRead(collection, id) {
    const key = `${collection}/${id}`;
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const queue = deferredReads.get(key) ?? [];
    queue.push(gate);
    deferredReads.set(key, queue);
    return () => release();
  }

  const fakeFetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const pathname = url.pathname;
    const envelope = init?.body ? JSON.parse(String(init.body)) : {};
    const body = envelope.request ?? {};

    if (pathname.endsWith('/schema')) {
      return jsonResp(200, { success: true, data: { ok: true } });
    }

    if (pathname.endsWith('/get')) {
      readCount += 1;
      const colName = String(body.collection ?? '');
      const id = String(body.id ?? '');
      const gateQueue = deferredReads.get(`${colName}/${id}`);
      if (gateQueue && gateQueue.length > 0) {
        const gate = gateQueue.shift();
        await gate;
      }
      if (failNextReads > 0) {
        failNextReads -= 1;
        return jsonResp(500, { code: 'INTERNAL_ERROR', message: 'Injected read failure' });
      }
      const rec = collections.get(colName)?.get(id);
      if (!rec) {
        return jsonResp(200, { success: true, data: null });
      }
      return jsonResp(200, {
        success: true,
        data: { id, value: structuredClone(rec.value), revision: rec.revision, deleted: Boolean(rec.deleted) },
      });
    }

    if (pathname.endsWith('/query')) {
      readCount += 1;
      if (failNextReads > 0) {
        failNextReads -= 1;
        return jsonResp(500, { code: 'INTERNAL_ERROR', message: 'Injected query failure' });
      }
      const colName = String(body.collection ?? '');
      const col = collections.get(colName);
      const rows = col ? Array.from(col.entries()) : [];
      const orderField = body.orderBy?.field;
      const dir = body.orderBy?.direction === 'asc' ? 1 : -1;
      if (orderField) {
        rows.sort(([, a], [, b]) => {
          const av = Number(a.value?.[orderField] ?? 0);
          const bv = Number(b.value?.[orderField] ?? 0);
          return (av - bv) * dir;
        });
      }
      const items = rows
        .filter(([, rec]) => !rec.deleted)
        .slice(0, Number(body.limit ?? 35))
        .map(([id, rec]) => ({
          id,
          value: structuredClone(rec.value),
          revision: rec.revision,
          deleted: false,
        }));
      return jsonResp(200, { success: true, data: { items, nextCursor: null } });
    }

    if (pathname.endsWith('/mutate')) {
      writeCount += 1;
      if (failNextWrites > 0) {
        failNextWrites -= 1;
        return jsonResp(500, { code: 'INTERNAL_ERROR', message: 'Injected write failure' });
      }
      const idemKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '';
      if (idemKey && idempotencyReceipts.has(idemKey)) {
        return jsonResp(200, structuredClone(idempotencyReceipts.get(idemKey)));
      }
      if (conflictNextPut) {
        conflictNextPut = false;
        return jsonResp(409, { code: 'DATA_REVISION_CONFLICT', message: 'Injected CAS conflict' });
      }

      const items = [];
      for (const m of body.mutations ?? []) {
        const col = getCol(m.collection);
        const existing = col.get(m.id);
        const currentRev = existing ? existing.revision : 0;
        if (typeof m.expectedRevision === 'number' && m.expectedRevision !== currentRev) {
          return jsonResp(409, { code: 'DATA_REVISION_CONFLICT', message: 'Revision mismatch' });
        }
        const nextRev = currentRev + 1;
        col.set(m.id, {
          collection: m.collection,
          id: m.id,
          revision: nextRev,
          deleted: false,
          value: structuredClone(m.value),
        });
        items.push({ collection: m.collection, id: m.id, revision: nextRev, deleted: false });
      }
      const receipt = { success: true, data: { idempotencyKey: idemKey, items } };
      if (idemKey) {
        idempotencyReceipts.set(idemKey, structuredClone(receipt));
      }
      return jsonResp(200, receipt);
    }

    return jsonResp(404, { code: 'UNKNOWN_PATH', pathname });
  };

  return {
    fetch: fakeFetch,
    deferNextRead,
    setFailNextReads(count) { failNextReads = count; },
    setFailNextWrites(count) { failNextWrites = count; },
    setConflictNextPut(flag) { conflictNextPut = flag; },
    getCounts() { return { reads: readCount, writes: writeCount }; },
    resetCounts() { readCount = 0; writeCount = 0; },
    getRecord(collection, id) {
      const rec = collections.get(collection)?.get(id);
      return rec ? structuredClone(rec) : null;
    },
    setRecord(collection, id, record) {
      getCol(collection).set(id, structuredClone(record));
    },
  };
}
