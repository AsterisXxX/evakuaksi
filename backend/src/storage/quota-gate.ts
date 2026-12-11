import type { DatabaseSync } from 'node:sqlite';

export type QuotaScope =
  | 'public'
  | 'protected';

export interface QuotaPolicy {
  protectedMinute: number;
  protectedDaily: number;
  publicSecond: number;
}

export const DEFAULT_QUOTA_POLICY:
  Readonly<QuotaPolicy> = Object.freeze({
    protectedMinute: 50,
    protectedDaily: 4500,
    publicSecond: 10
  });

export type QuotaDecision =
  | {
      allowed: true;
    }
  | {
      allowed: false;
      retryAfterSeconds: number;
      reason:
        | 'COOLDOWN'
        | 'ROLLING_LIMIT'
        | 'DAILY_LIMIT';
    };

const DAY_MS = 86400000;

export class QuotaGate {

  constructor(
    private readonly db: DatabaseSync,

    private readonly policy:
      Readonly<QuotaPolicy> =
        DEFAULT_QUOTA_POLICY,

    private readonly now:
      () => number = Date.now
  ) {

    const limits = [
      [policy.protectedMinute, 60],
      [policy.protectedDaily, 5000],
      [policy.publicSecond, 60]
    ];

    for (const [value, maximum] of limits) {
      if (
        value === undefined ||
        maximum === undefined ||
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > maximum
      ) {
        throw new Error('INVALID_QUOTA_POLICY');
      }
    }
  }

  private transaction<T>(
    operation: () => T
  ): T {
    this.db.exec('BEGIN IMMEDIATE');

    try {
      const result = operation();

      this.db.exec('COMMIT');

      return result;

    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Preserve original failure.
      }

      throw error;
    }
  }

  private checkedTime(): number {
    const now = this.now();

    if (
      !Number.isSafeInteger(now) ||
      now < 0 ||
      now > Number.MAX_SAFE_INTEGER - DAY_MS
    ) {
      throw new Error('INVALID_QUOTA_CLOCK');
    }

    const row = this.db.prepare(`
      SELECT last_seen_ms
      FROM quota_clock
      WHERE id = 1
    `).get();

    if (
      row &&
      now < Number(row.last_seen_ms)
    ) {
      throw new Error('QUOTA_CLOCK_REGRESSION');
    }

    this.db.prepare(`
      INSERT INTO quota_clock(
        id,
        last_seen_ms
      )
      VALUES (1, ?)

      ON CONFLICT(id)
      DO UPDATE SET
        last_seen_ms = excluded.last_seen_ms
    `).run(now);

    return now;
  }

  private retrySeconds(
    until: number,
    now: number
  ): number {
    return Math.max(
      1,
      Math.ceil((until - now) / 1000)
    );
  }

  reserve(scope: QuotaScope): QuotaDecision {

    if (
      scope !== 'public' &&
      scope !== 'protected'
    ) {
      throw new Error('INVALID_QUOTA_SCOPE');
    }

    return this.transaction(() => {
      const now = this.checkedTime();

      const dayStart =
        Math.floor(now / DAY_MS) * DAY_MS;

      // Keep enough history for rolling-minute
      // enforcement across UTC midnight.
      const protectedRetention = Math.min(
        dayStart,
        now - 60000
      );

      this.db.prepare(`
        DELETE FROM quota_events
        WHERE scope = 'protected'
          AND requested_at_ms < ?
      `).run(protectedRetention);

      this.db.prepare(`
        DELETE FROM quota_events
        WHERE scope = 'public'
          AND requested_at_ms <= ?
      `).run(now - 1000);

      const cooldown = this.db.prepare(`
        SELECT blocked_until_ms
        FROM upstream_cooldown
        WHERE scope = ?
      `).get(scope);

      if (
        cooldown &&
        Number(cooldown.blocked_until_ms) > now
      ) {
        return {
          allowed: false,
          reason: 'COOLDOWN',
          retryAfterSeconds: this.retrySeconds(
            Number(cooldown.blocked_until_ms),
            now
          )
        };
      }

      if (scope === 'protected') {
        const daily = this.db.prepare(`
          SELECT COUNT(*) AS count
          FROM quota_events
          WHERE scope = 'protected'
            AND requested_at_ms >= ?
        `).get(dayStart);

        if (
          Number(daily?.count ?? 0) >=
          this.policy.protectedDaily
        ) {
          return {
            allowed: false,
            reason: 'DAILY_LIMIT',
            retryAfterSeconds:
              this.retrySeconds(
                dayStart + DAY_MS,
                now
              )
          };
        }
      }

      const windowMs =
        scope === 'protected'
          ? 60000
          : 1000;

      const limit =
        scope === 'protected'
          ? this.policy.protectedMinute
          : this.policy.publicSecond;

      const recent = this.db.prepare(`
        SELECT COUNT(*) AS count
        FROM quota_events
        WHERE scope = ?
          AND requested_at_ms > ?
      `).get(
        scope,
        now - windowMs
      );

      if (
        Number(recent?.count ?? 0) >= limit
      ) {
        // If an existing database has more
        // events than the current policy allows,
        // wait until enough events leave the window.
        const blocking = this.db.prepare(`
          SELECT requested_at_ms
          FROM quota_events
          WHERE scope = ?
            AND requested_at_ms > ?

          ORDER BY requested_at_ms DESC, id DESC

          LIMIT 1 OFFSET ?
        `).get(
          scope,
          now - windowMs,
          limit - 1
        );

        const blockedUntil =
          Number(blocking?.requested_at_ms) +
          windowMs;

        return {
          allowed: false,
          reason: 'ROLLING_LIMIT',
          retryAfterSeconds:
            this.retrySeconds(
              blockedUntil,
              now
            )
        };
      }

      this.db.prepare(`
        INSERT INTO quota_events (
          scope,
          requested_at_ms
        )
        VALUES (?, ?)
      `).run(scope, now);

      return {
        allowed: true
      };
    });
  }

  block(
    scope: QuotaScope,
    retryAfterSeconds = 60
  ): void {

    if (
      scope !== 'public' &&
      scope !== 'protected'
    ) {
      throw new Error('INVALID_QUOTA_SCOPE');
    }

    if (
      !Number.isSafeInteger(retryAfterSeconds) ||
      retryAfterSeconds < 0
    ) {
      throw new Error('INVALID_COOLDOWN');
    }

    this.transaction(() => {
      const now = this.checkedTime();

      const blockedUntil =
        now +
        Math.max(1, retryAfterSeconds) * 1000;

      if (!Number.isSafeInteger(blockedUntil)) {
        throw new Error('INVALID_COOLDOWN');
      }

      this.db.prepare(`
        INSERT INTO upstream_cooldown (
          scope,
          blocked_until_ms
        )
        VALUES (?, ?)

        ON CONFLICT(scope)
        DO UPDATE SET blocked_until_ms = MAX(
          upstream_cooldown.blocked_until_ms,
          excluded.blocked_until_ms
        )
      `).run(
        scope,
        blockedUntil
      );
    });
  }
}
