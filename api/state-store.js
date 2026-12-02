/* state-store.js — where each profile's state document lives.
 *
 * Default (STORAGE unset, or anything but 'sqlite'): one state-<uid>.json per profile under
 * DATA_DIR, exactly as the server has kept them since v1.3.6. STORAGE=sqlite stores the same
 * documents in DATA_DIR/state.db instead (node:sqlite, WAL): the thesis benchmark
 * (scripts/thesis-benchmark.mjs) measured an order of magnitude faster queries and incremental
 * writes for large profiles against one JSON blob per user.
 *
 * Both backends expose the same synchronous surface the server already used on the files, so
 * request handlers never learn which one is underneath. The JSON files are left alone when the
 * database takes over (migrated once at boot, never deleted), so switching back to STORAGE=json
 * picks them up where they left off, and a backup of ./data still covers everything.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { atomicWrite } from './durable.js';

// null = no document; UNREADABLE = one exists but cannot be read (a corrupt file, a torn row) —
// the distinction GET/PUT /api/data answer on (503 instead of adopting or replacing a profile).
export const UNREADABLE = Symbol('unreadable');

const sanitise = uid => String(uid).replace(/[^a-zA-Z0-9_-]/g, '');

const jsonStat = file => {
  try { const st = fs.statSync(file); return { mtimeMs: st.mtimeMs, size: st.size }; }
  catch { return null; }
};

function jsonBackend(dataDir) {
  const file = uid => path.join(dataDir, 'state-' + sanitise(uid) + '.json');
  return {
    file,
    read(uid) {
      try { return JSON.parse(fs.readFileSync(file(uid), 'utf8')); } catch { return null; }
    },
    readStrict(uid) {
      let raw;
      try { raw = fs.readFileSync(file(uid), 'utf8'); }
      catch (e) { return e.code === 'ENOENT' ? null : UNREADABLE; }
      try { return JSON.parse(raw); } catch { return UNREADABLE; }
    },
    stat(uid) { return jsonStat(file(uid)); },
    write(uid, text) { atomicWrite(file(uid), text); },
    remove(uid) { try { fs.unlinkSync(file(uid)); } catch { /* already gone */ } },
    list() {
      try {
        return fs.readdirSync(dataDir).filter(f => /^state-[a-zA-Z0-9_-]+\.json$/.test(f)).map(f => f.slice(6, -5));
      } catch { return []; }
    }
  };
}

function sqliteBackend(dataDir) {
  const dbFile = path.join(dataDir, 'state.db');
  // The one table: one row per profile, the document as the server writes it (JSON text), plus
  // the (mtimeMs, size) pair the state cache and the reminder summaries key on.
  const db = new DatabaseSync(dbFile);
  try {
    db.exec(`PRAGMA journal_mode = WAL;
             PRAGMA synchronous = FULL;
             CREATE TABLE IF NOT EXISTS states (
               uid TEXT PRIMARY KEY,
               mtime_ms INTEGER NOT NULL,
               size INTEGER NOT NULL,
               doc TEXT NOT NULL
             )`);
  } catch (e) {
    throw new Error('cannot open the state database ' + dbFile + ': ' + e.message);
  }

  const getRow = uid => {
    try { return db.prepare('SELECT mtime_ms AS mtimeMs, size, doc FROM states WHERE uid = ?').get(uid) ?? null; }
    catch { return UNREADABLE; }
  };

  // One-time, idempotent: an instance that ran with the default storage has a state-<uid>.json
  // per profile. Fold them in (row wins when it already exists), and leave the files on disk —
  // the ROADMAP's promise that the old format stays until the admin removes it.
  let imported = 0;
  let files;
  try { files = fs.readdirSync(dataDir); } catch { files = []; }
  for (const f of files) {
    const m = /^state-([a-zA-Z0-9_-]+)\.json$/.exec(f);
    if (!m) continue;
    const uid = m[1];
    const exists = db.prepare('SELECT 1 FROM states WHERE uid = ?').get(uid);
    if (exists) continue;
    let doc, st;
    try { doc = fs.readFileSync(path.join(dataDir, f), 'utf8'); st = fs.statSync(path.join(dataDir, f)); }
    catch { continue; }
    try {
      db.prepare('INSERT INTO states (uid, mtime_ms, size, doc) VALUES (?, ?, ?, ?)')
        .run(uid, Math.ceil(st.mtimeMs), Buffer.byteLength(doc), doc);
      imported++;
    } catch { /* a torn file, or a uid another import already took — leave the file for a restore */ }
  }
  if (imported > 0) console.log('state storage: sqlite — imported ' + imported + ' profile(s) from state-*.json into ' + dbFile);

  return {
    file: uid => path.join(dataDir, 'state-' + sanitise(uid) + '.json'),
    read(uid) {
      const row = getRow(uid);
      if (!row || row === UNREADABLE) return null;
      try { return JSON.parse(row.doc); } catch { return null; }
    },
    readStrict(uid) {
      const row = getRow(uid);
      if (row === UNREADABLE) return UNREADABLE;
      if (!row) return null;
      try { return JSON.parse(row.doc); } catch { return UNREADABLE; }
    },
    stat(uid) {
      const row = getRow(uid);
      if (!row || row === UNREADABLE) return null;
      return { mtimeMs: Number(row.mtimeMs), size: row.size };
    },
    write(uid, text) {
      const size = Buffer.byteLength(text);
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = db.prepare('SELECT mtime_ms FROM states WHERE uid = ?').get(uid);
        // Strictly newer than every earlier version of this document, even two writes inside one
        // millisecond (the file cache compares mtimeMs exactly; a same-ms, same-size write on the
        // JSON backend once read back the old revision — see commitState in server.js).
        const mtime = Math.max(Date.now(), (row ? Number(row.mtime_ms) : 0) + 1);
        db.prepare('INSERT INTO states (uid, mtime_ms, size, doc) VALUES (?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET mtime_ms = excluded.mtime_ms, size = excluded.size, doc = excluded.doc')
          .run(uid, mtime, size, text);
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch { /* nothing to roll back */ }
        throw e;
      }
    },
    remove(uid) {
      try { db.prepare('DELETE FROM states WHERE uid = ?').run(uid); } catch { /* nothing stored */ }
      // A migrated instance still has the pre-migration file; deleting the profile must not keep it.
      try { fs.unlinkSync(path.join(dataDir, 'state-' + sanitise(uid) + '.json')); } catch { /* already gone */ }
    },
    list() {
      let uids = [];
      try {
        uids = db.prepare('SELECT uid FROM states').all().map(r => r.uid);
      } catch { /* a database we cannot read yet: the files below still answer */ }
      try {
        for (const f of fs.readdirSync(dataDir)) {
          const m = /^state-([a-zA-Z0-9_-]+)\.json$/.exec(f);
          if (m && !uids.includes(m[1])) uids.push(m[1]);
        }
      } catch { /* no directory to list */ }
      return uids;
    }
  };
}

/** One store per process, chosen once by the env the server started with. */
export function createStateStore({ dataDir, storage }) {
  if (storage === 'sqlite') return sqliteBackend(dataDir);
  return jsonBackend(dataDir);
}
