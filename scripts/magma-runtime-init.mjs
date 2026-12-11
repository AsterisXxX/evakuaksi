import assert from 'node:assert/strict';

import {
  lstatSync,
  existsSync
} from 'node:fs';

import { homedir } from 'node:os';
import { join } from 'node:path';

import {
  openMagmaDatabase
} from '../backend/dist/storage/magma-db.js';

import {
  DurableTokenProvider
} from '../backend/dist/magma/token-rejection-store.js';

import {
  PersistentTokenStore
} from '../backend/dist/magma/token-store.js';

process.umask(0o077);

assert.equal(
  process.env.WSL_DISTRO_NAME,
  'EVAKUAKSI'
);

const root = join(
  homedir(),
  'runtime/evakuaksi'
);

const data = join(root, 'data');
const secrets = join(root, 'secrets');

for (const directory of [data, secrets]) {

  const stat = lstatSync(directory);

  assert.ok(stat.isDirectory());
  assert.equal(stat.isSymbolicLink(), false);
  assert.equal(stat.uid, process.getuid());
  assert.equal(stat.mode & 0o777, 0o700);
}

const tokenFile = join(
  secrets,
  'magma-token.json'
);

const tokenStore =
  new PersistentTokenStore(tokenFile);

// Validate without printing or transmitting token.
assert.ok(tokenStore.getToken().length > 0);

console.log('TOKEN_PREFLIGHT=PASS');

const filename = join(
  data,
  'magma.sqlite'
);

for (const file of [
  filename,
  filename + '-wal',
  filename + '-shm'
]) {

  try {

    lstatSync(file);

    throw new Error(
      'DATABASE_ALREADY_EXISTS'
    );

  } catch (error) {

    if (error.code !== 'ENOENT') {
      throw error;
    }
  }
}

const db = openMagmaDatabase(filename);

try {

  new DurableTokenProvider(
    tokenStore,
    db
  );

  db.exec(`
    CREATE TABLE IF NOT EXISTS
      runtime_initialization (

        marker TEXT PRIMARY KEY,
        initialized_at_ms INTEGER NOT NULL,
        reconciled_protected INTEGER NOT NULL

      ) STRICT;
  `);

  const now = Date.now();

  const currentUtcDate =
    new Date(now).toISOString().slice(0, 10);

  const diagnosticUtcDate = '2026-12-11';

  const reconciled =
    currentUtcDate === diagnosticUtcDate
      ? 4
      : 0;

  db.exec('BEGIN IMMEDIATE');

  try {

    db.prepare(`
      INSERT INTO runtime_initialization (
        marker,
        initialized_at_ms,
        reconciled_protected
      )
      VALUES (?, ?, ?)
    `).run(
      'initial-diagnostic-reconciliation-v1',
      now,
      reconciled
    );

    const insert = db.prepare(`
      INSERT INTO quota_events (
        scope,
        requested_at_ms
      )
      VALUES ('protected', ?)
    `);

    for (let i = 0; i < reconciled; i++) {
      insert.run(now);
    }

    db.prepare(`
      INSERT INTO quota_clock (
        id,
        last_seen_ms
      )
      VALUES (1, ?)
    `).run(now);

    db.exec('COMMIT');

  } catch (error) {

    db.exec('ROLLBACK');
    throw error;
  }

  const count = db.prepare(`
    SELECT COUNT(*) AS count
    FROM quota_events
    WHERE scope = 'protected'
  `).get();

  assert.equal(count.count, reconciled);

  const integrity = db.prepare(
    'PRAGMA integrity_check'
  ).get();

  assert.equal(
    integrity.integrity_check,
    'ok'
  );

  for (const file of [
    filename,
    filename + '-wal',
    filename + '-shm'
  ]) {

    if (existsSync(file)) {

      const stat = lstatSync(file);

      assert.ok(stat.isFile());
      assert.equal(stat.mode & 0o777, 0o600);
      assert.equal(stat.uid, process.getuid());
    }
  }

  console.log('CANONICAL_DATABASE_CREATED=YES');
  console.log('UTC_QUOTA_DATE=' + currentUtcDate);
  console.log('RECONCILED_PROTECTED=' + reconciled);
  console.log('INITIALIZATION_MARKER=PASS');
  console.log('DATABASE_PERMISSIONS=PASS');
  console.log('DATABASE_INTEGRITY=PASS');

} finally {

  db.close();
}

console.log('TOKEN_VALUE_PRINTED=NO');
console.log('MAGMA_REQUESTS=0');
console.log('LOGIN_REQUESTS=0');
console.log('CP11H2_DATABASE_INIT=PASS');
