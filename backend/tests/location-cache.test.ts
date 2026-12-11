import test from 'node:test';
import assert from 'node:assert/strict';

import type {
  Coordinates,
  Envelope,
  HazardContext
} from '@evakuaksi/contracts';

import {
  MemoryLocationCache
} from '../src/storage/location-cache.js';

const START = Date.parse(
  '2026-12-11T12:00:00Z'
);

const A = {
  lat: -7.542,
  lng: 110.446
};

const B = {
  lat: -7.542001,
  lng: 110.446
};

const C = {
  lat: -7.543,
  lng: 110.447
};

function location(
  coords: Coordinates,
  retrievedAt = START
): Envelope<HazardContext> {

  return {
    status: 'fresh',

    data: {
      location: { ...coords },
      province: 'SYNTHETIC',
      city: 'SYNTHETIC',
      hazards: []
    },

    source: {
      provider: 'MAGMA Indonesia, PVMBG',
      endpoint:
        '/api/public/geohazard/my-location',

      retrievedAt:
        new Date(retrievedAt).toISOString(),

      publishedAt: null
    },

    expiresAt:
      new Date(retrievedAt + 300000)
        .toISOString(),

    error: null
  };
}

function setup(capacity = 256) {
  let clock = START;

  return {
    cache: new MemoryLocationCache(
      capacity,
      () => clock
    ),

    advance(ms: number) {
      clock += ms;
    }
  };
}

test('location cache returns fresh data', () => {
  const ctx = setup();

  ctx.cache.put(A, location(A));

  assert.deepEqual(
    ctx.cache.get(A),
    location(A)
  );
});

test('different exact coordinates use different keys', () => {
  const ctx = setup();

  ctx.cache.put(A, location(A));

  assert.equal(ctx.cache.get(B), null);

  ctx.cache.put(B, location(B));

  assert.equal(ctx.cache.size, 2);
});

test('location expires exactly at five minutes', () => {
  const ctx = setup();

  ctx.cache.put(A, location(A));

  ctx.advance(299999);

  assert.equal(
    ctx.cache.get(A)?.status,
    'fresh'
  );

  ctx.advance(1);

  assert.equal(ctx.cache.get(A), null);
  assert.equal(ctx.cache.size, 0);
});

test('coordinate mismatch is rejected', () => {
  const ctx = setup();

  assert.throws(() =>
    ctx.cache.put(A, location(B))
  );
});

test('LRU eviction respects cache capacity', () => {
  const ctx = setup(2);

  ctx.cache.put(A, location(A));
  ctx.cache.put(B, location(B));

  ctx.cache.get(A);

  ctx.cache.put(C, location(C));

  assert.equal(ctx.cache.size, 2);
  assert.equal(ctx.cache.get(B), null);
  assert.ok(ctx.cache.get(A));
  assert.ok(ctx.cache.get(C));
});

test('location cache does not survive new instance', () => {
  const first = setup();

  first.cache.put(A, location(A));

  const second = setup();

  assert.equal(second.cache.get(A), null);
});

test('location cache returns defensive copies', () => {
  const ctx = setup();

  ctx.cache.put(A, location(A));

  const result = ctx.cache.get(A);

  assert.ok(result);

  result.data.city = 'MODIFIED';

  assert.equal(
    ctx.cache.get(A)?.data.city,
    'SYNTHETIC'
  );
});

test('older location response cannot overwrite newer', () => {
  const ctx = setup();

  ctx.advance(1000);

  ctx.cache.put(
    A,
    location(A, START + 1000)
  );

  ctx.cache.put(A, location(A));

  assert.equal(
    ctx.cache.get(A)?.source.retrievedAt,
    new Date(START + 1000).toISOString()
  );
});

test('location pruning removes expired entries', () => {
  const ctx = setup();

  ctx.cache.put(A, location(A));
  ctx.cache.put(B, location(B));

  ctx.advance(300000);

  assert.equal(ctx.cache.prune(), 2);
  assert.equal(ctx.cache.size, 0);
});

test('location clear removes all entries', () => {
  const ctx = setup();

  ctx.cache.put(A, location(A));
  ctx.cache.put(B, location(B));

  ctx.cache.clear();

  assert.equal(ctx.cache.size, 0);
});

test('unsupported coordinates cannot enter cache', () => {
  const ctx = setup();

  const outside = {
    lat: 0,
    lng: 0
  };

  assert.throws(() =>
    ctx.cache.put(
      outside,
      location(outside)
    )
  );
});

test('clock regression does not serve cached location', () => {
  const ctx = setup();

  ctx.cache.put(A, location(A));

  ctx.advance(-1000);

  assert.equal(ctx.cache.get(A), null);
});
