import { DatabaseSync } from 'node:sqlite';

export function openMagmaDatabase(
  filename: string
): DatabaseSync {
  const db = new DatabaseSync(filename);

  try {
    db.exec('PRAGMA busy_timeout=1000');
    db.exec('PRAGMA journal_mode=WAL');
    db.exec('PRAGMA synchronous=FULL');
    db.exec('PRAGMA foreign_keys=ON');

    db.exec(`
      CREATE TABLE IF NOT EXISTS quota_events (
        id INTEGER PRIMARY KEY,
        scope TEXT NOT NULL
          CHECK(scope IN ('public', 'protected')),
        requested_at_ms INTEGER NOT NULL
          CHECK(requested_at_ms >= 0)
      ) STRICT;

      CREATE INDEX IF NOT EXISTS
        idx_quota_scope_time
      ON quota_events (
        scope,
        requested_at_ms
      );

      CREATE TABLE IF NOT EXISTS upstream_cooldown (
        scope TEXT PRIMARY KEY
          CHECK(scope IN ('public', 'protected')),
        blocked_until_ms INTEGER NOT NULL
          CHECK(blocked_until_ms >= 0)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS quota_clock (
        id INTEGER PRIMARY KEY
          CHECK(id = 1),
        last_seen_ms INTEGER NOT NULL
          CHECK(last_seen_ms >= 0)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS response_cache (
        cache_key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL
          CHECK(json_valid(payload_json)),
        retrieved_at_ms INTEGER NOT NULL,
        expires_at_ms INTEGER NOT NULL,
        stale_until_ms INTEGER NOT NULL,

        CHECK(expires_at_ms > retrieved_at_ms),
        CHECK(stale_until_ms >= expires_at_ms)
      ) STRICT;
    `);

    return db;

  } catch (error) {
    db.close();
    throw error;
  }
}
