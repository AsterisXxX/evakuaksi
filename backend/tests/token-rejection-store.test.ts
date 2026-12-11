import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtempSync,
  rmSync
} from 'node:fs';

import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  openMagmaDatabase
} from '../src/storage/magma-db.js';

import {
  DurableTokenProvider
} from '../src/magma/token-rejection-store.js';

import {
  MagmaUpstreamClient
} from '../src/magma/upstream-client.js';

const TOKEN = 'synthetic-token-a';

function provider(initial = TOKEN) {

  let token = initial;
  let invalidated = false;

  return {

    getToken() {

      if (invalidated) {
        throw new Error('TOKEN_REJECTED');
      }

      return token;
    },

    invalidate() {
      invalidated = true;
    },

    replace(value: string) {
      token = value;
    }
  };
}

test('valid token is allowed', () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const store = new DurableTokenProvider(
      provider(),
      db
    );

    assert.equal(
      store.getToken(),
      TOKEN
    );

  } finally {
    db.close();
  }
});

test('rejected token cannot be reused', () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const store = new DurableTokenProvider(
      provider(),
      db
    );

    store.getToken();
    store.invalidate();

    assert.throws(
      () => store.getToken(),
      /MAGMA_TOKEN_REJECTED/
    );

  } finally {
    db.close();
  }
});

test('rejection stores fingerprint not raw token', () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const store = new DurableTokenProvider(
      provider(),
      db
    );

    store.getToken();
    store.invalidate();

    const rows = db.prepare(`
      SELECT *
      FROM rejected_magma_tokens
    `).all();

    assert.equal(rows.length, 1);

    assert.match(
      String(rows[0]?.fingerprint),
      /^[a-f0-9]{64}$/
    );

    assert.equal(
      JSON.stringify(rows).includes(TOKEN),
      false
    );

  } finally {
    db.close();
  }
});

test('rejection survives database restart', () => {

  const directory = mkdtempSync(
    join(tmpdir(), 'evakuaksi-rejection-')
  );

  const filename = join(
    directory,
    'test.sqlite'
  );

  try {

    const first = openMagmaDatabase(filename);

    try {

      const store = new DurableTokenProvider(
        provider(),
        first
      );

      store.getToken();
      store.invalidate();

    } finally {
      first.close();
    }

    const second = openMagmaDatabase(filename);

    try {

      const store = new DurableTokenProvider(
        provider(),
        second
      );

      assert.throws(
        () => store.getToken(),
        /MAGMA_TOKEN_REJECTED/
      );

    } finally {
      second.close();
    }

  } finally {

    rmSync(directory, {
      recursive: true,
      force: true
    });
  }
});

test('different token is allowed after restart', () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const first = new DurableTokenProvider(
      provider(),
      db
    );

    first.getToken();
    first.invalidate();

    const second = new DurableTokenProvider(
      provider('synthetic-token-b'),
      db
    );

    assert.equal(
      second.getToken(),
      'synthetic-token-b'
    );

  } finally {
    db.close();
  }
});

test('in-process token rotation requires restart', () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const source = provider();

    const store = new DurableTokenProvider(
      source,
      db
    );

    store.getToken();

    source.replace('synthetic-token-b');

    assert.throws(
      () => store.getToken(),
      /MAGMA_TOKEN_ROTATION_REQUIRES_RESTART/
    );

  } finally {
    db.close();
  }
});

test('rejection storage failure blocks token use', () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const store = new DurableTokenProvider(
      provider(),
      db
    );

    db.exec(`
      DROP TABLE rejected_magma_tokens
    `);

    assert.throws(
      () => store.getToken(),
      /TOKEN_REJECTION_STORAGE_UNAVAILABLE/
    );

  } finally {
    db.close();
  }
});

test('failed persistence still blocks current instance', () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const store = new DurableTokenProvider(
      provider(),
      db
    );

    store.getToken();

    db.exec(`
      DROP TABLE rejected_magma_tokens
    `);

    assert.throws(
      () => store.invalidate(),
      /TOKEN_REJECTION_PERSISTENCE_FAILED/
    );

    assert.throws(
      () => store.getToken(),
      /MAGMA_TOKEN_REJECTED/
    );

  } finally {
    db.close();
  }
});

test('upstream 401 persists rejection and blocks next request', async () => {

  const db = openMagmaDatabase(':memory:');

  let calls = 0;

  try {

    const fetcher: typeof fetch = async () => {
      calls++;

      return new Response(null, {
        status: 401
      });
    };

    const first = new MagmaUpstreamClient(
      new DurableTokenProvider(
        provider(),
        db
      ),
      fetcher
    );

    await assert.rejects(
      first.volcanoes(),
      /AUTH_UNAVAILABLE/
    );

    const second = new MagmaUpstreamClient(
      new DurableTokenProvider(
        provider(),
        db
      ),
      fetcher
    );

    await assert.rejects(
      second.volcanoes(),
      /AUTH_UNAVAILABLE/
    );

    assert.equal(calls, 1);

  } finally {
    db.close();
  }
});

test('rejected token does not block public lookup', async () => {

  const db = openMagmaDatabase(':memory:');

  try {

    const store = new DurableTokenProvider(
      provider(),
      db
    );

    store.getToken();
    store.invalidate();

    let calls = 0;

    const upstream = new MagmaUpstreamClient(
      store,

      async (_input, init) => {

        calls++;

        assert.equal(
          new Headers(init?.headers)
            .has('authorization'),
          false
        );

        return Response.json({
          synthetic: true
        });
      }
    );

    await upstream.location(
      -7.542,
      110.446
    );

    assert.equal(calls, 1);

  } finally {
    db.close();
  }
});
