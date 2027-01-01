// Keeps one Songbook library the same on every device. Runs on Cloudflare Workers with a D1 database.
// There is no sign-up: a library exists only if its hashed code was put in `libs` by hand (see README.md).
const MAX_BODY = 1_500_000, MAX_CHANGES = 100, MAX_ITEMS = 5000;

const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const good = (c) => c && (c.kind === 'songs' || c.kind === 'sets') && typeof c.id === 'string' && c.id.length > 0 && c.id.length <= 120
  && Number.isSafeInteger(c.base) && c.base >= 0 && c.data && typeof c.data === 'object' && !Array.isArray(c.data) && c.data.id === c.id;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', ok = (env.ORIGINS || '').split(',').includes(origin);
    const headers = { Vary: 'Origin', 'Cache-Control': 'no-store', ...(ok && { 'Access-Control-Allow-Origin': origin }) };
    const say = (status, body) => Response.json(body, { status, headers });
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Max-Age': '86400' } });
    }
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/sync') return say(404, { error: 'not found' });
    try {
      const code = /^Bearer ([0-9A-Z]{16})$/.exec(req.headers.get('Authorization') || '')?.[1];
      if (!code) return say(401, { error: 'unknown code' });
      const lib = await hash(code);
      const row = await env.DB.prepare('SELECT rev FROM libs WHERE lib = ?1').bind(lib).first();
      if (!row) return say(401, { error: 'unknown code' });

      const text = await req.text();
      if (text.length > MAX_BODY) return say(413, { error: 'too large' });
      let body;
      try { body = JSON.parse(text); } catch { return say(400, { error: 'bad request' }); }
      const { since, changes } = body || {};
      if (!Number.isSafeInteger(since) || since < 0 || !Array.isArray(changes) || changes.length > MAX_CHANGES || !changes.every(good)) return say(400, { error: 'bad request' });
      // The device has seen more than this database holds, so the database was replaced. It should start afresh.
      if (since > row.rev) return say(200, { reset: true });
      if (!changes.length && since === row.rev) return say(200, { rev: row.rev, mine: 0, items: [] });

      const sql = (q, ...a) => env.DB.prepare(q).bind(...a), list = JSON.stringify(changes), steps = [];
      if (changes.some((c) => !c.base)) {
        const { n } = await sql('SELECT count(*) AS n FROM items WHERE lib = ?1', lib).first();
        if (n + changes.length > MAX_ITEMS) return say(413, { error: 'library full' });
      }
      // A batch is one transaction. A change only lands if the sender had seen the current version;
      // otherwise the current version goes back in the reply, to be merged on the device and sent again.
      if (changes.length) {
        steps.push(
          sql('UPDATE libs SET rev = rev + 1 WHERE lib = ?1', lib),
          sql(`INSERT INTO history (lib, kind, id, rev, data) SELECT i.lib, i.kind, i.id, i.rev, i.data FROM json_each(?2) c
            JOIN items i ON i.lib = ?1 AND i.kind = c.value ->> '$.kind' AND i.id = c.value ->> '$.id' AND i.rev = c.value ->> '$.base' WHERE i.deleted = 0`, lib, list),
          sql(`INSERT INTO items (lib, kind, id, rev, base, deleted, data)
            SELECT ?1, value ->> '$.kind', value ->> '$.id', (SELECT rev FROM libs WHERE lib = ?1), value ->> '$.base', iif(value ->> '$.deleted', 1, 0), value -> '$.data' FROM json_each(?2) WHERE true
            ON CONFLICT (lib, kind, id) DO UPDATE SET rev = excluded.rev, base = excluded.base, deleted = excluded.deleted, data = excluded.data WHERE items.rev = excluded.base`, lib, list)
        );
      }
      steps.push(
        sql('SELECT kind, id, rev, deleted, data FROM items WHERE lib = ?1 AND rev > ?2', lib, since),
        sql(`SELECT i.kind, i.id, i.rev, i.deleted, i.data FROM json_each(?2) c
          JOIN items i ON i.lib = ?1 AND i.kind = c.value ->> '$.kind' AND i.id = c.value ->> '$.id' WHERE i.rev <= ?3`, lib, list, since),
        sql('SELECT rev FROM libs WHERE lib = ?1', lib)
      );
      const out = await env.DB.batch(steps), [fresh, older, now] = out.slice(-3).map((r) => r.results);
      return say(200, { rev: now[0].rev, mine: changes.length ? now[0].rev : 0, items: [...fresh, ...older].map((r) => ({ kind: r.kind, id: r.id, rev: r.rev, deleted: !!r.deleted, data: JSON.parse(r.data) })) });
    } catch (e) {
      console.error(e);
      return say(500, { error: 'server error' });
    }
  }
};
