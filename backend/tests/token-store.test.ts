import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtempSync,
  writeFileSync,
  chmodSync,
  rmSync,
  symlinkSync
} from 'node:fs';

import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  PersistentTokenStore
} from '../src/magma/token-store.js';

const payload = {
  token: 'synthetic-test-token',
  type: 'Bearer',
  days_remaining: 2,
  expired_at: '2026-12-13 00:00:00',
  acquiredAt: '2026-12-11T12:28:28.433Z'
};

const beforeExpiry = () =>
  Date.parse('2026-12-12T12:00:00Z');

function setup() {
  const directory = mkdtempSync(
    join(tmpdir(), 'evakuaksi-token-test-')
  );

  const filename = join(directory, 'token.json');

  writeFileSync(
    filename,
    JSON.stringify(payload),
    { mode: 0o600 }
  );

  return {
    filename,
    directory,
    cleanup: () =>
      rmSync(directory, {
        recursive: true,
        force: true
      })
  };
}

test('valid persistent token is loaded', () => {
  const ctx = setup();

  try {
    const store = new PersistentTokenStore(
      ctx.filename,
      beforeExpiry
    );

    assert.equal(
      store.getToken(),
      payload.token
    );
  } finally {
    ctx.cleanup();
  }
});

test('new store reuses persisted token', () => {
  const ctx = setup();

  try {
    const first = new PersistentTokenStore(
      ctx.filename,
      beforeExpiry
    );

    const second = new PersistentTokenStore(
      ctx.filename,
      beforeExpiry
    );

    assert.equal(
      first.getToken(),
      second.getToken()
    );
  } finally {
    ctx.cleanup();
  }
});

test('expired token is rejected', () => {
  const ctx = setup();

  try {
    const store = new PersistentTokenStore(
      ctx.filename,
      () => Date.parse('2026-12-14T00:00:00Z')
    );

    assert.throws(
      () => store.getToken(),
      /MAGMA_TOKEN_EXPIRED/
    );
  } finally {
    ctx.cleanup();
  }
});

test('unsafe permissions are rejected', () => {
  const ctx = setup();

  try {
    chmodSync(ctx.filename, 0o644);

    const store = new PersistentTokenStore(
      ctx.filename,
      beforeExpiry
    );

    assert.throws(
      () => store.getToken(),
      /UNSAFE_TOKEN_FILE/
    );
  } finally {
    ctx.cleanup();
  }
});

test('missing token file fails closed', () => {
  const ctx = setup();

  try {
    const store = new PersistentTokenStore(
      ctx.filename + '.missing',
      beforeExpiry
    );

    assert.throws(
      () => store.getToken(),
      /TOKEN_STORAGE_UNAVAILABLE/
    );
  } finally {
    ctx.cleanup();
  }
});

test('malformed token JSON fails closed', () => {
  const ctx = setup();

  try {
    writeFileSync(ctx.filename, '{invalid');

    const store = new PersistentTokenStore(
      ctx.filename,
      beforeExpiry
    );

    assert.throws(
      () => store.getToken(),
      /TOKEN_STORAGE_UNAVAILABLE/
    );
  } finally {
    ctx.cleanup();
  }
});

test('invalidated token cannot be reused', () => {
  const ctx = setup();

  try {
    const store = new PersistentTokenStore(
      ctx.filename,
      beforeExpiry
    );

    store.invalidate();

    assert.throws(
      () => store.getToken(),
      /MAGMA_TOKEN_REJECTED/
    );
  } finally {
    ctx.cleanup();
  }
});

test('symlink token file is rejected', () => {
  const ctx = setup();

  try {
    const link = join(ctx.directory, 'link.json');

    symlinkSync(ctx.filename, link);

    const store = new PersistentTokenStore(
      link,
      beforeExpiry
    );

    assert.throws(
      () => store.getToken(),
      /TOKEN_STORAGE_UNAVAILABLE/
    );
  } finally {
    ctx.cleanup();
  }
});

test('invalid calendar date is rejected', () => {
  const ctx = setup();

  try {
    writeFileSync(
      ctx.filename,
      JSON.stringify({
        ...payload,
        expired_at: '2026-02-30 00:00:00'
      })
    );

    const store = new PersistentTokenStore(
      ctx.filename,
      beforeExpiry
    );

    assert.throws(
      () => store.getToken(),
      /INVALID_TOKEN_EXPIRY/
    );
  } finally {
    ctx.cleanup();
  }
});


test('token remains valid at beginning of expiry date', () => {
  const ctx = setup();

  try {
    const store = new PersistentTokenStore(
      ctx.filename,
      () => Date.parse('2026-12-13T00:00:00Z')
    );

    assert.equal(
      store.getToken(),
      payload.token
    );
  } finally {
    ctx.cleanup();
  }
});

test('token remains valid until final millisecond of expiry date', () => {
  const ctx = setup();

  try {
    const store = new PersistentTokenStore(
      ctx.filename,
      () => Date.parse('2026-12-13T23:59:59.999Z')
    );

    assert.equal(
      store.getToken(),
      payload.token
    );
  } finally {
    ctx.cleanup();
  }
});

test('upstream rejection takes precedence over valid expiry date', () => {
  const ctx = setup();

  try {
    const store = new PersistentTokenStore(
      ctx.filename,
      () => Date.parse('2026-12-13T16:00:00Z')
    );

    assert.equal(
      store.getToken(),
      payload.token
    );

    store.invalidate();

    assert.throws(
      () => store.getToken(),
      /MAGMA_TOKEN_REJECTED/
    );
  } finally {
    ctx.cleanup();
  }
});
