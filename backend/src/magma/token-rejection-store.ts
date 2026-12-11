import { createHash } from 'node:crypto';

import type {
  DatabaseSync
} from 'node:sqlite';

import type {
  TokenProvider
} from './token-store.js';

export class DurableTokenProvider
  implements TokenProvider {

  private rejected = false;

  private fingerprint: string | null = null;

  constructor(
    private readonly provider: TokenProvider,

    private readonly db: DatabaseSync,

    private readonly now:
      () => number = Date.now
  ) {

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS
        rejected_magma_tokens (

        fingerprint TEXT PRIMARY KEY
          CHECK(length(fingerprint) = 64),

        rejected_at_ms INTEGER NOT NULL
          CHECK(rejected_at_ms >= 0)

      ) STRICT;
    `);
  }

  private hash(token: string): string {
    return createHash('sha256')
      .update(token, 'utf8')
      .digest('hex');
  }

  getToken(): string {

    if (this.rejected) {
      throw new Error('MAGMA_TOKEN_REJECTED');
    }

    const token = this.provider.getToken();

    const fingerprint = this.hash(token);

    // A running instance must not silently switch
    // credentials while requests are in flight.
    if (
      this.fingerprint !== null &&
      this.fingerprint !== fingerprint
    ) {
      throw new Error(
        'MAGMA_TOKEN_ROTATION_REQUIRES_RESTART'
      );
    }

    try {

      const rejected = this.db.prepare(`
        SELECT fingerprint
        FROM rejected_magma_tokens
        WHERE fingerprint = ?
      `).get(fingerprint);

      if (rejected) {
        this.rejected = true;

        throw new Error(
          'MAGMA_TOKEN_REJECTED'
        );
      }

      this.fingerprint = fingerprint;

      return token;

    } catch (error) {

      if (
        error instanceof Error &&
        error.message === 'MAGMA_TOKEN_REJECTED'
      ) {
        throw error;
      }

      throw new Error(
        'TOKEN_REJECTION_STORAGE_UNAVAILABLE'
      );
    }
  }

  invalidate(): void {

    // Always fail closed in this process,
    // even when persistence fails.
    this.rejected = true;

    this.provider.invalidate();

    const fingerprint = this.fingerprint;

    if (fingerprint === null) {
      return;
    }

    const now = this.now();

    if (
      !Number.isSafeInteger(now) ||
      now < 0
    ) {
      throw new Error(
        'INVALID_TOKEN_REJECTION_CLOCK'
      );
    }

    try {

      this.db.prepare(`
        INSERT INTO rejected_magma_tokens (
          fingerprint,
          rejected_at_ms
        )
        VALUES (?, ?)

        ON CONFLICT(fingerprint)
        DO NOTHING

      `).run(
        fingerprint,
        now
      );

    } catch {

      throw new Error(
        'TOKEN_REJECTION_PERSISTENCE_FAILED'
      );
    }
  }
}
