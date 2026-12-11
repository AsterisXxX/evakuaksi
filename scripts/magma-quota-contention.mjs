import assert from 'node:assert/strict';

import {
  mkdtempSync,
  rmSync
} from 'node:fs';

import {
  tmpdir
} from 'node:os';

import {
  join
} from 'node:path';

import {
  fork
} from 'node:child_process';

import {
  once
} from 'node:events';

import {
  fileURLToPath
} from 'node:url';

import {
  openMagmaDatabase
} from '../backend/dist/storage/magma-db.js';

import {
  QuotaGate
} from '../backend/dist/storage/quota-gate.js';

process.umask(0o077);

const WORKERS = 8;
const ATTEMPTS = 10;

const CLOCK = Date.parse(
  '2026-12-11T12:00:00Z'
);

const policy = {
  protectedMinute: 50,
  protectedDaily: 4500,
  publicSecond: 10
};

async function worker() {

  const filename = process.argv[3];

  const db = openMagmaDatabase(filename);

  try {
    const gate = new QuotaGate(
      db,
      policy,
      () => CLOCK
    );

    const start = once(process, 'message');

    process.send({ type: 'ready' });

    const [message] = await start;

    assert.equal(message.type, 'start');

    let allowed = 0;
    let denied = 0;

    for (let i = 0; i < ATTEMPTS; i++) {

      const result =
        gate.reserve('protected');

      if (result.allowed) {
        allowed++;
      } else {
        assert.equal(
          result.reason,
          'ROLLING_LIMIT'
        );

        denied++;
      }
    }

    await new Promise((resolve, reject) => {

      process.send({
        type: 'result',
        allowed,
        denied
      }, error => {
        if (error) reject(error);
        else resolve();
      });
    });

  } finally {
    db.close();
  }

  process.disconnect();
}

async function parent() {

  console.log('=== CP-10G MULTIPROCESS CONTENTION ===');

  assert.equal(
    process.env.WSL_DISTRO_NAME,
    'EVAKUAKSI'
  );

  const directory = mkdtempSync(
    join(tmpdir(), 'evakuaksi-contention-')
  );

  const filename = join(
    directory,
    'quota.sqlite'
  );

  const children = [];

  try {
    const initial = openMagmaDatabase(filename);
    initial.close();

    for (let i = 0; i < WORKERS; i++) {

      const child = fork(
        fileURLToPath(import.meta.url),
        ['worker', filename],
        {
          stdio: [
            'ignore',
            'ignore',
            'inherit',
            'ipc'
          ]
        }
      );

      const ready = once(child, 'message')
        .then(([message]) => {
          assert.equal(message.type, 'ready');
        });

      const exited = once(child, 'exit')
        .then(([code, signal]) => {
          assert.equal(code, 0);
          assert.equal(signal, null);
        });

      children.push({
        child,
        ready,
        exited
      });
    }

    const results = await Promise.race([

      (async () => {

        await Promise.all(
          children.map(item => item.ready)
        );

        console.log('WORKERS_READY=' + WORKERS);

        const pending = children.map(
          item => once(item.child, 'message')
        );

        for (const item of children) {
          item.child.send({ type: 'start' });
        }

        const messages =
          await Promise.all(pending);

        await Promise.all(
          children.map(item => item.exited)
        );

        return messages.map(([message]) => {

          assert.equal(
            message.type,
            'result'
          );

          assert.equal(
            message.allowed + message.denied,
            ATTEMPTS
          );

          return message;
        });
      })(),

      new Promise((_, reject) => {
        setTimeout(() => {
          reject(
            new Error('CONTENTION_TEST_TIMEOUT')
          );
        }, 30000).unref();
      })

    ]);

    const allowed = results.reduce(
      (total, result) => total + result.allowed,
      0
    );

    const denied = results.reduce(
      (total, result) => total + result.denied,
      0
    );

    console.log('TOTAL_ATTEMPTS=' +
      WORKERS * ATTEMPTS);

    console.log('ALLOWED=' + allowed);
    console.log('DENIED=' + denied);

    assert.equal(allowed, 50);
    assert.equal(denied, 30);

    console.log('ATOMIC_RESERVATION=PASS');

    const db = openMagmaDatabase(filename);

    try {
      const row = db.prepare(`
        SELECT COUNT(*) AS count
        FROM quota_events
        WHERE scope = 'protected'
      `).get();

      assert.equal(row.count, 50);

      console.log('PERSISTED_RESERVATIONS=' +
        row.count);

      const gate = new QuotaGate(
        db,
        policy,
        () => CLOCK
      );

      assert.equal(
        gate.reserve('protected').allowed,
        false
      );

      console.log('POST_RESTART_QUOTA=PASS');

      const integrity = db.prepare(
        'PRAGMA integrity_check'
      ).get();

      assert.equal(
        integrity.integrity_check,
        'ok'
      );

      console.log('DATABASE_INTEGRITY=PASS');

      gate.block('protected', 120);

    } finally {
      db.close();
    }

    const reopened = openMagmaDatabase(filename);

    try {
      const gate = new QuotaGate(
        reopened,
        policy,
        () => CLOCK + 60000
      );

      assert.deepEqual(
        gate.reserve('protected'),
        {
          allowed: false,
          reason: 'COOLDOWN',
          retryAfterSeconds: 60
        }
      );

      assert.equal(
        gate.reserve('public').allowed,
        true
      );

      console.log('PERSISTENT_COOLDOWN=PASS');
      console.log('SCOPE_ISOLATION=PASS');

    } finally {
      reopened.close();
    }

    console.log('MAGMA_REQUESTS=0');
    console.log('LOGIN_REQUESTS=0');
    console.log('PRODUCTION_DATABASE_USED=NO');
    console.log('CP10G_CONTENTION=PASS');

  } finally {

    for (const item of children) {
      if (
        item.child.exitCode === null &&
        item.child.signalCode === null
      ) {
        item.child.kill();
      }
    }

    await Promise.allSettled(
      children.map(item => item.exited)
    );

    rmSync(directory, {
      recursive: true,
      force: true
    });
  }
}

try {
  if (process.argv[2] === 'worker') {
    await worker();
  } else {
    await parent();
  }

} catch (error) {
  console.error(
    'CONTENTION_TEST_FAILED=' +
    error.message
  );

  process.exitCode = 1;

  if (process.connected) {
    process.disconnect();
  }
}
