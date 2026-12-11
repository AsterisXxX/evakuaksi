import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mkdtempSync,
  rmSync
} from 'node:fs';

import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type {
  Envelope,
  VolcanoSummary,
  OfficialDisasterReport
} from '@evakuaksi/contracts';

import {
  openMagmaDatabase
} from '../src/storage/magma-db.js';

import {
  PersistentResponseCache
} from '../src/storage/response-cache.js';

import {
  createRevisionKey
} from '../src/magma/revision.js';

const START = Date.parse(
  '2026-12-11T12:00:00Z'
);

function fresh<T>(
  data: T,
  endpoint: string,
  ttl: number,
  retrievedAt = START
): Envelope<T> {

  return {
    status: 'fresh',
    data,

    source: {
      provider: 'MAGMA Indonesia, PVMBG',
      endpoint,

      retrievedAt:
        new Date(retrievedAt).toISOString(),

      publishedAt: null
    },

    expiresAt:
      new Date(retrievedAt + ttl * 1000)
        .toISOString(),

    error: null
  };
}

function volcanoes(
  retrievedAt = START
): Envelope<VolcanoSummary[]> {

  return fresh([
    {
      code: 'MER',
      name: 'Merapi',
      officialStatus: '3'
    }
  ], '/api/v2/volcano/list', 3600, retrievedAt);
}

function activity(
  recommendation = 'Synthetic A',
  retrievedAt = START
): Envelope<OfficialDisasterReport> {

  return fresh({
    volcanoCode: 'MER',
    volcanoName: 'Merapi',
    officialStatus: '3',
    noticeNumber: 'SYNTHETIC',
    officialRecommendation: recommendation,
    publishedAt: null,

    revisionKey: createRevisionKey(
      'MER',
      '3',
      recommendation
    )
  }, '/api/v2/volcano/var/MER', 300, retrievedAt);
}

function setup() {
  const db = openMagmaDatabase(':memory:');

  let clock = START;

  const cache = new PersistentResponseCache(
    db,
    () => clock
  );

  return {
    db,
    cache,

    advance(ms: number) {
      clock += ms;
    },

    close() {
      db.close();
    }
  };
}

test('persistent cache miss returns null', () => {
  const ctx = setup();

  try {
    assert.equal(ctx.cache.getVolcanoes(), null);
  } finally {
    ctx.close();
  }
});

test('volcano cache serves fresh data', () => {
  const ctx = setup();

  try {
    ctx.cache.putVolcanoes(volcanoes());

    assert.deepEqual(
      ctx.cache.getVolcanoes(),
      volcanoes()
    );
  } finally {
    ctx.close();
  }
});

test('activity becomes stale at exact TTL', () => {
  const ctx = setup();

  try {
    ctx.cache.putActivity('MER', activity());

    ctx.advance(300000);

    assert.equal(
      ctx.cache.getActivity('MER')?.status,
      'stale'
    );
  } finally {
    ctx.close();
  }
});

test('volcano list becomes stale after one hour', () => {
  const ctx = setup();

  try {
    ctx.cache.putVolcanoes(volcanoes());

    ctx.advance(3600000);

    assert.equal(
      ctx.cache.getVolcanoes()?.status,
      'stale'
    );
  } finally {
    ctx.close();
  }
});

test('stale read preserves original timestamps', () => {
  const ctx = setup();

  try {
    const original = activity();

    ctx.cache.putActivity('MER', original);

    ctx.advance(600000);

    const cached = ctx.cache.getActivity('MER');

    assert.equal(
      cached?.source.retrievedAt,
      original.source?.retrievedAt
    );

    assert.equal(
      cached?.expiresAt,
      original.expiresAt
    );
  } finally {
    ctx.close();
  }
});

test('cache is unavailable after maximum age', () => {
  const ctx = setup();

  try {
    ctx.cache.putActivity('MER', activity());

    ctx.advance(86400000);

    assert.equal(
      ctx.cache.getActivity('MER'),
      null
    );
  } finally {
    ctx.close();
  }
});

test('stale envelope cannot be written as new data', () => {
  const ctx = setup();

  try {
    ctx.cache.putActivity('MER', activity());

    ctx.advance(300000);

    const stale = ctx.cache.getActivity('MER');

    assert.ok(stale);

    assert.throws(() =>
      ctx.cache.putActivity('MER', stale)
    );
  } finally {
    ctx.close();
  }
});

test('unavailable envelope cannot enter cache', () => {
  const ctx = setup();

  try {
    assert.throws(() =>
      ctx.cache.putVolcanoes({
        status: 'unavailable',
        data: null,
        source: null,
        expiresAt: null,

        error: {
          code: 'UPSTREAM_UNAVAILABLE',
          message: 'Synthetic failure'
        }
      })
    );
  } finally {
    ctx.close();
  }
});

test('older response cannot overwrite newer data', () => {
  const ctx = setup();

  try {
    ctx.advance(1000);

    ctx.cache.putActivity(
      'MER',
      activity('New', START + 1000)
    );

    ctx.cache.putActivity(
      'MER',
      activity('Old', START)
    );

    assert.equal(
      ctx.cache.getActivity('MER')
        ?.data.officialRecommendation,
      'New'
    );
  } finally {
    ctx.close();
  }
});

test('cross-volcano cache write is rejected', () => {
  const ctx = setup();

  try {
    assert.throws(() =>
      ctx.cache.putActivity(
        'SMR',
        activity()
      )
    );
  } finally {
    ctx.close();
  }
});

test('corrupt payload becomes cache miss', () => {
  const ctx = setup();

  try {
    ctx.cache.putActivity('MER', activity());

    ctx.db.prepare(`
      UPDATE response_cache
      SET payload_json = ?
      WHERE cache_key = ?
    `).run('{}', 'activity:MER');

    assert.equal(
      ctx.cache.getActivity('MER'),
      null
    );
  } finally {
    ctx.close();
  }
});

test('modified revision key is rejected on read', () => {
  const ctx = setup();

  try {
    ctx.cache.putActivity('MER', activity());

    ctx.db.exec(`
      UPDATE response_cache

      SET payload_json = json_set(
        payload_json,
        '$.data.officialRecommendation',
        'Modified text'
      )

      WHERE cache_key = 'activity:MER';
    `);

    assert.equal(
      ctx.cache.getActivity('MER'),
      null
    );
  } finally {
    ctx.close();
  }
});

test('mismatched timestamp metadata becomes miss', () => {
  const ctx = setup();

  try {
    ctx.cache.putActivity('MER', activity());

    ctx.db.exec(`
      UPDATE response_cache
      SET stale_until_ms = stale_until_ms + 1000
      WHERE cache_key = 'activity:MER';
    `);

    assert.equal(
      ctx.cache.getActivity('MER'),
      null
    );
  } finally {
    ctx.close();
  }
});

test('future-retrieved cache record is rejected', () => {
  const ctx = setup();

  try {
    assert.throws(() =>
      ctx.cache.putActivity(
        'MER',
        activity('A', START + 1000)
      )
    );
  } finally {
    ctx.close();
  }
});

test('prune removes expired records', () => {
  const ctx = setup();

  try {
    ctx.cache.putActivity('MER', activity());
    ctx.cache.putVolcanoes(volcanoes());

    ctx.advance(86400000);

    assert.equal(ctx.cache.prune(), 2);

    const row = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM response_cache
    `).get();

    assert.equal(row?.count, 0);
  } finally {
    ctx.close();
  }
});

test('response cache survives database restart', () => {

  const dir = mkdtempSync(
    join(tmpdir(), 'evakuaksi-cache-')
  );

  const filename = join(dir, 'cache.sqlite');

  try {
    const first = openMagmaDatabase(filename);

    try {
      const cache = new PersistentResponseCache(
        first,
        () => START
      );

      cache.putActivity('MER', activity());
    } finally {
      first.close();
    }

    const second = openMagmaDatabase(filename);

    try {
      const cache = new PersistentResponseCache(
        second,
        () => START + 600000
      );

      assert.equal(
        cache.getActivity('MER')?.status,
        'stale'
      );

      assert.equal(
        cache.getActivity('MER')
          ?.data.officialRecommendation,
        'Synthetic A'
      );
    } finally {
      second.close();
    }

  } finally {
    rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});
