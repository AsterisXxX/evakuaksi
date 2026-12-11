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
  QuotaGate
} from '../src/storage/quota-gate.js';

const START = Date.parse(
  '2026-12-11T12:00:00.000Z'
);

const policy = {
  protectedMinute: 3,
  protectedDaily: 5,
  publicSecond: 2
};

function setup(initialTime = START) {

  const db = openMagmaDatabase(':memory:');

  let clock = initialTime;

  const gate = new QuotaGate(
    db,
    policy,
    () => clock
  );

  return {
    db,
    gate,

    advance(ms: number) {
      clock += ms;
    },

    close() {
      db.close();
    }
  };
}

test('first quota reservation is allowed', () => {
  const ctx = setup();

  try {
    assert.deepEqual(
      ctx.gate.reserve('protected'),
      { allowed: true }
    );
  } finally {
    ctx.close();
  }
});

test('protected rolling limit is enforced', () => {
  const ctx = setup();

  try {
    for (let i = 0; i < 3; i++) {
      assert.equal(
        ctx.gate.reserve('protected').allowed,
        true
      );
    }

    assert.deepEqual(
      ctx.gate.reserve('protected'),
      {
        allowed: false,
        reason: 'ROLLING_LIMIT',
        retryAfterSeconds: 60
      }
    );
  } finally {
    ctx.close();
  }
});

test('rolling window opens at exact boundary', () => {
  const ctx = setup();

  try {
    for (let i = 0; i < 3; i++) {
      ctx.gate.reserve('protected');
    }

    ctx.advance(59999);

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      false
    );

    ctx.advance(1);

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      true
    );
  } finally {
    ctx.close();
  }
});

test('public quota is enforced independently', () => {
  const ctx = setup();

  try {
    assert.equal(
      ctx.gate.reserve('public').allowed,
      true
    );

    assert.equal(
      ctx.gate.reserve('public').allowed,
      true
    );

    assert.deepEqual(
      ctx.gate.reserve('public'),
      {
        allowed: false,
        reason: 'ROLLING_LIMIT',
        retryAfterSeconds: 1
      }
    );

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      true
    );
  } finally {
    ctx.close();
  }
});

test('public rolling window resets after one second', () => {
  const ctx = setup();

  try {
    ctx.gate.reserve('public');
    ctx.gate.reserve('public');

    ctx.advance(999);

    assert.equal(
      ctx.gate.reserve('public').allowed,
      false
    );

    ctx.advance(1);

    assert.equal(
      ctx.gate.reserve('public').allowed,
      true
    );
  } finally {
    ctx.close();
  }
});

test('daily protected quota is enforced', () => {
  const ctx = setup();

  try {
    for (let i = 0; i < 5; i++) {
      assert.equal(
        ctx.gate.reserve('protected').allowed,
        true
      );

      ctx.advance(60000);
    }

    const result =
      ctx.gate.reserve('protected');

    assert.equal(result.allowed, false);

    if (!result.allowed) {
      assert.equal(
        result.reason,
        'DAILY_LIMIT'
      );
    }
  } finally {
    ctx.close();
  }
});

test('daily quota resets at UTC midnight', () => {

  const ctx = setup(
    Date.parse('2026-12-11T23:50:00Z')
  );

  try {
    for (let i = 0; i < 5; i++) {
      ctx.gate.reserve('protected');
      ctx.advance(60000);
    }

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      false
    );

    ctx.advance(300000);

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      true
    );
  } finally {
    ctx.close();
  }
});

test('rolling quota survives midnight boundary', () => {

  const ctx = setup(
    Date.parse('2026-12-11T23:59:50Z')
  );

  try {
    for (let i = 0; i < 3; i++) {
      ctx.gate.reserve('protected');
    }

    ctx.advance(10000);

    const result =
      ctx.gate.reserve('protected');

    assert.deepEqual(result, {
      allowed: false,
      reason: 'ROLLING_LIMIT',
      retryAfterSeconds: 50
    });
  } finally {
    ctx.close();
  }
});

test('denied reservations do not consume quota', () => {
  const ctx = setup();

  try {
    for (let i = 0; i < 10; i++) {
      ctx.gate.reserve('protected');
    }

    const row = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
    `).get();

    assert.equal(row?.count, 3);
  } finally {
    ctx.close();
  }
});

test('cooldown blocks protected requests', () => {
  const ctx = setup();

  try {
    ctx.gate.block('protected', 120);

    assert.deepEqual(
      ctx.gate.reserve('protected'),
      {
        allowed: false,
        reason: 'COOLDOWN',
        retryAfterSeconds: 120
      }
    );
  } finally {
    ctx.close();
  }
});

test('cooldown is scoped independently', () => {
  const ctx = setup();

  try {
    ctx.gate.block('protected', 120);

    assert.equal(
      ctx.gate.reserve('public').allowed,
      true
    );
  } finally {
    ctx.close();
  }
});

test('shorter cooldown cannot shorten existing block', () => {
  const ctx = setup();

  try {
    ctx.gate.block('protected', 120);
    ctx.gate.block('protected', 10);

    assert.deepEqual(
      ctx.gate.reserve('protected'),
      {
        allowed: false,
        reason: 'COOLDOWN',
        retryAfterSeconds: 120
      }
    );
  } finally {
    ctx.close();
  }
});

test('expired cooldown allows new reservation', () => {
  const ctx = setup();

  try {
    ctx.gate.block('protected', 60);
    ctx.advance(60000);

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      true
    );
  } finally {
    ctx.close();
  }
});

test('clock regression fails closed', () => {
  const ctx = setup();

  try {
    ctx.gate.reserve('protected');

    ctx.advance(-1000);

    assert.throws(
      () => ctx.gate.reserve('protected'),
      /QUOTA_CLOCK_REGRESSION/
    );
  } finally {
    ctx.close();
  }
});

test('invalid policy cannot exceed official limits', () => {
  const ctx = setup();

  try {
    assert.throws(
      () => new QuotaGate(
        ctx.db,
        {
          ...policy,
          protectedMinute: 61
        }
      ),
      /INVALID_QUOTA_POLICY/
    );
  } finally {
    ctx.close();
  }
});

test('quota state survives database restart', () => {
  const dir = mkdtempSync(
    join(tmpdir(), 'evakuaksi-quota-')
  );

  const filename = join(dir, 'quota.sqlite');

  try {
    const first = openMagmaDatabase(filename);

    try {
      const gate = new QuotaGate(
        first,
        policy,
        () => START
      );

      for (let i = 0; i < 3; i++) {
        gate.reserve('protected');
      }
    } finally {
      first.close();
    }

    const second = openMagmaDatabase(filename);

    try {
      const gate = new QuotaGate(
        second,
        policy,
        () => START
      );

      assert.equal(
        gate.reserve('protected').allowed,
        false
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

test('cooldown survives database restart', () => {
  const dir = mkdtempSync(
    join(tmpdir(), 'evakuaksi-cooldown-')
  );

  const filename = join(dir, 'quota.sqlite');

  try {
    const first = openMagmaDatabase(filename);

    try {
      new QuotaGate(
        first,
        policy,
        () => START
      ).block('protected', 90);
    } finally {
      first.close();
    }

    const second = openMagmaDatabase(filename);

    try {
      const gate = new QuotaGate(
        second,
        policy,
        () => START
      );

      assert.deepEqual(
        gate.reserve('protected'),
        {
          allowed: false,
          reason: 'COOLDOWN',
          retryAfterSeconds: 90
        }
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

test('independent connections share quota state', () => {
  const dir = mkdtempSync(
    join(tmpdir(), 'evakuaksi-shared-quota-')
  );

  const filename = join(dir, 'quota.sqlite');

  const first = openMagmaDatabase(filename);
  const second = openMagmaDatabase(filename);

  try {
    const gateA = new QuotaGate(
      first,
      policy,
      () => START
    );

    const gateB = new QuotaGate(
      second,
      policy,
      () => START
    );

    assert.equal(
      gateA.reserve('protected').allowed,
      true
    );

    assert.equal(
      gateB.reserve('protected').allowed,
      true
    );

    assert.equal(
      gateA.reserve('protected').allowed,
      true
    );

    assert.equal(
      gateB.reserve('protected').allowed,
      false
    );
  } finally {
    first.close();
    second.close();

    rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});

test('failed reservation transaction rolls back', () => {
  const ctx = setup();

  try {
    ctx.db.exec(`
      CREATE TRIGGER force_quota_failure

      BEFORE INSERT ON quota_events

      BEGIN
        SELECT RAISE(
          ABORT,
          'synthetic failure'
        );
      END;
    `);

    assert.throws(
      () => ctx.gate.reserve('protected')
    );

    const row = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
    `).get();

    assert.equal(row?.count, 0);

    ctx.db.exec(`
      DROP TRIGGER force_quota_failure
    `);

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      true
    );
  } finally {
    ctx.close();
  }
});

test('expired public event is pruned during protected reservation', () => {
  const ctx = setup();

  try {
    assert.equal(
      ctx.gate.reserve('public').allowed,
      true
    );

    const before = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
      WHERE scope = 'public'
    `).get();

    assert.equal(before?.count, 1);

    // Reproduce the live location latency.
    ctx.advance(1039);

    assert.equal(
      ctx.gate.reserve('protected').allowed,
      true
    );

    const after = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
      WHERE scope = 'public'
    `).get();

    assert.equal(after?.count, 0);

    const protectedEvents = ctx.db.prepare(`
      SELECT COUNT(*) AS count
      FROM quota_events
      WHERE scope = 'protected'
    `).get();

    assert.equal(protectedEvents?.count, 1);

  } finally {
    ctx.close();
  }
});
