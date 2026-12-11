import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtempSync,
  rmSync,
  readFileSync,
  statSync
} from 'node:fs';

import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  SecurityQuarantine
} from '../src/bootstrap/security-quarantine.js';

import {
  MagmaUpstreamClient
} from '../src/magma/upstream-client.js';

import {
  LiveMagmaClient
} from '../src/magma/live-client.js';

import {
  DurableTokenProvider
} from '../src/magma/token-rejection-store.js';

import {
  QuotaGate
} from '../src/storage/quota-gate.js';

import {
  openMagmaDatabase
} from '../src/storage/magma-db.js';

import type {
  TokenProvider
} from '../src/magma/token-store.js';

function tokenProvider(): TokenProvider {
  let invalid = false;

  return {
    getToken() {
      if (invalid) {
        throw new Error('SYNTHETIC_REJECTED_TOKEN');
      }

      return 'synthetic-test-credential';
    },

    invalidate() {
      invalid = true;
    }
  };
}

function sandbox() {
  const root = mkdtempSync(
    join(tmpdir(), 'evakuaksi-security-')
  );

  const filename = join(
    root,
    'security-quarantine.lock'
  );

  return {
    root,
    filename,

    close() {
      rmSync(root, {
        recursive: true,
        force: true
      });
    }
  };
}

test(
  'security quarantine persists without credential data',
  () => {
    const ctx = sandbox();

    try {
      const guard = new SecurityQuarantine(
        ctx.filename
      );

      assert.equal(guard.active, false);

      guard.trip(
        'QUOTA_RESERVATION_FAILED'
      );

      assert.equal(guard.active, true);

      assert.equal(
        statSync(ctx.filename).mode & 0o777,
        0o600
      );

      const raw = readFileSync(
        ctx.filename,
        'utf8'
      );

      const marker = JSON.parse(raw);

      assert.equal(
        marker.reason,
        'QUOTA_RESERVATION_FAILED'
      );

      assert.deepEqual(
        Object.keys(marker).sort(),
        [
          'reason',
          'recordedAt',
          'schemaVersion'
        ]
      );

      assert.equal(
        raw.includes('synthetic-test-credential'),
        false
      );

    } finally {
      ctx.close();
    }
  }
);

test(
  'existing quarantine marker refuses new runtime guard',
  () => {
    const ctx = sandbox();

    try {
      const guard = new SecurityQuarantine(
        ctx.filename
      );

      guard.trip(
        'COOLDOWN_PERSISTENCE_FAILED'
      );

      assert.throws(
        () => new SecurityQuarantine(
          ctx.filename
        ),

        /SECURITY_QUARANTINE_ACTIVE/
      );

    } finally {
      ctx.close();
    }
  }
);

test(
  'quota persistence failure quarantines outbound transport',
  async () => {
    const db = openMagmaDatabase(':memory:');
    const ctx = sandbox();

    let calls = 0;

    try {
      const guard = new SecurityQuarantine(
        ctx.filename
      );

      const quota = new QuotaGate(db);

      const fetcher: typeof fetch = async () => {
        calls++;

        return new Response(null, {
          status: 503
        });
      };

      const upstream = new MagmaUpstreamClient(
        tokenProvider(),
        fetcher,
        10000,
        quota,
        reason => guard.trip(reason)
      );

      db.exec('DROP TABLE quota_events');

      await assert.rejects(
        upstream.volcanoes(),

        /INTERNAL_SECURITY_FAILURE/
      );

      await assert.rejects(
        upstream.location(-7.542, 110.446),

        /INTERNAL_SECURITY_FAILURE/
      );

      assert.equal(calls, 0);
      assert.equal(guard.active, true);

      assert.throws(
        () => new SecurityQuarantine(
          ctx.filename
        ),

        /SECURITY_QUARANTINE_ACTIVE/
      );

    } finally {
      db.close();
      ctx.close();
    }
  }
);

test(
  'failed cooldown persistence blocks subsequent fetch',
  async () => {
    const db = openMagmaDatabase(':memory:');
    const ctx = sandbox();

    let calls = 0;

    try {
      const guard = new SecurityQuarantine(
        ctx.filename
      );

      const quota = new QuotaGate(db);

      const fetcher: typeof fetch = async () => {
        calls++;

        // Inject failure after reservation,
        // immediately before 429 handling.
        db.exec('DROP TABLE upstream_cooldown');

        return new Response(null, {
          status: 429,

          headers: {
            'Retry-After': '60'
          }
        });
      };

      const upstream = new MagmaUpstreamClient(
        tokenProvider(),
        fetcher,
        10000,
        quota,
        reason => guard.trip(reason)
      );

      await assert.rejects(
        upstream.volcanoes(),

        /INTERNAL_SECURITY_FAILURE/
      );

      await assert.rejects(
        upstream.volcanoes(),

        /INTERNAL_SECURITY_FAILURE/
      );

      assert.equal(calls, 1);
      assert.equal(guard.active, true);

      const marker = JSON.parse(
        readFileSync(ctx.filename, 'utf8')
      );

      assert.equal(
        marker.reason,
        'COOLDOWN_PERSISTENCE_FAILED'
      );

    } finally {
      db.close();
      ctx.close();
    }
  }
);

test(
  'failed token rejection persistence quarantines runtime',
  async () => {
    const db = openMagmaDatabase(':memory:');
    const ctx = sandbox();

    let calls = 0;

    try {
      const guard = new SecurityQuarantine(
        ctx.filename
      );

      const tokens = new DurableTokenProvider(
        tokenProvider(),
        db
      );

      const quota = new QuotaGate(db);

      const fetcher: typeof fetch = async () => {
        calls++;

        db.exec(
          'DROP TABLE rejected_magma_tokens'
        );

        return new Response(null, {
          status: 401
        });
      };

      const upstream = new MagmaUpstreamClient(
        tokens,
        fetcher,
        10000,
        quota,
        reason => guard.trip(reason)
      );

      await assert.rejects(
        upstream.volcanoes(),

        /INTERNAL_SECURITY_FAILURE/
      );

      await assert.rejects(
        upstream.location(-7.542, 110.446),

        /INTERNAL_SECURITY_FAILURE/
      );

      assert.equal(calls, 1);

      assert.throws(
        () => tokens.getToken(),

        /MAGMA_TOKEN_REJECTED/
      );

      const marker = JSON.parse(
        readFileSync(ctx.filename, 'utf8')
      );

      assert.equal(
        marker.reason,
        'TOKEN_REJECTION_PERSISTENCE_FAILED'
      );

    } finally {
      db.close();
      ctx.close();
    }
  }
);

test(
  'security storage failure maps to internal error',
  async () => {
    const db = openMagmaDatabase(':memory:');

    let calls = 0;

    try {
      const quota = new QuotaGate(db);

      const fetcher: typeof fetch = async () => {
        calls++;

        return new Response(null, {
          status: 503
        });
      };

      const upstream = new MagmaUpstreamClient(
        tokenProvider(),
        fetcher,
        10000,
        quota
      );

      const live = new LiveMagmaClient(
        upstream
      );

      db.exec('DROP TABLE quota_events');

      const result = await live.volcanoes();

      assert.equal(
        result.status,
        'unavailable'
      );

      if (result.status !== 'unavailable') {
        throw new Error(
          'EXPECTED_INTERNAL_ERROR'
        );
      }

      assert.equal(
        result.error.code,
        'INTERNAL_ERROR'
      );

      assert.equal(calls, 0);

    } finally {
      db.close();
    }
  }
);

test(
  'failed quarantine persistence retains process containment',
  async () => {
    const db = openMagmaDatabase(':memory:');

    let calls = 0;

    try {
      const quota = new QuotaGate(db);

      const fetcher: typeof fetch = async () => {
        calls++;

        return new Response(null, {
          status: 503
        });
      };

      const upstream = new MagmaUpstreamClient(
        tokenProvider(),
        fetcher,
        10000,
        quota,

        () => {
          throw new Error(
            'SYNTHETIC_MARKER_WRITE_FAILURE'
          );
        }
      );

      db.exec('DROP TABLE quota_events');

      await assert.rejects(
        upstream.volcanoes(),

        /INTERNAL_SECURITY_FAILURE/
      );

      await assert.rejects(
        upstream.location(-7.542, 110.446),

        /INTERNAL_SECURITY_FAILURE/
      );

      assert.equal(calls, 0);

    } finally {
      db.close();
    }
  }
);
