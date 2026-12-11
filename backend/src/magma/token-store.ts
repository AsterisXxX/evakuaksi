import {
  openSync,
  closeSync,
  fstatSync,
  readFileSync,
  constants
} from 'node:fs';

import { z } from 'zod';

const tokenSchema = z.object({
  token: z.string()
    .min(1)
    .regex(/^[A-Za-z0-9._~+\/=-]+$/),

  type: z.literal('Bearer'),

  days_remaining: z.number()
    .int()
    .nonnegative(),

  expired_at: z.string()
    .regex(/^\d{4}-\d{2}-\d{2} 00:00:00$/),

  acquiredAt: z.string().datetime()
});

export interface TokenProvider {
  getToken(): string;
  invalidate(): void;
}

export class PersistentTokenStore
  implements TokenProvider {

  private rejected = false;

  constructor(
    private readonly filename: string,
    private readonly now: () => number = Date.now
  ) {}

  getToken(): string {
    if (this.rejected) {
      throw new Error('MAGMA_TOKEN_REJECTED');
    }

    let fd: number | undefined;

    try {
      fd = openSync(
        this.filename,
        constants.O_RDONLY |
        constants.O_NOFOLLOW |
        constants.O_NONBLOCK
      );

      const stats = fstatSync(fd);

      if (
        !stats.isFile() ||
        (stats.mode & 0o777) !== 0o600 ||
        stats.uid !== process.getuid?.() ||
        stats.size > 65536
      ) {
        throw new Error('UNSAFE_TOKEN_FILE');
      }

      const result = tokenSchema.safeParse(
        JSON.parse(
          readFileSync(fd, 'utf8')
        )
      );

      if (!result.success) {
        throw new Error('INVALID_TOKEN_FILE');
      }

      const date = result.data.expired_at
        .slice(0, 10);

      const expiry = Date.parse(
        date + 'T00:00:00Z'
      );

      if (
        !Number.isFinite(expiry) ||
        new Date(expiry)
          .toISOString()
          .slice(0, 10) !== date
      ) {
        throw new Error('INVALID_TOKEN_EXPIRY');
      }

      // MAGMA expiry is the end of the indicated
      // UTC calendar day, not its beginning.
      // Upstream 401/403 rejection still takes precedence.
      const expiresExclusive = expiry + 86400000;

      if (this.now() >= expiresExclusive) {
        throw new Error('MAGMA_TOKEN_EXPIRED');
      }

      return result.data.token;

    } catch (error) {
      const safeCodes = new Set([
        'UNSAFE_TOKEN_FILE',
        'INVALID_TOKEN_FILE',
        'INVALID_TOKEN_EXPIRY',
        'MAGMA_TOKEN_EXPIRED'
      ]);

      if (
        error instanceof Error &&
        safeCodes.has(error.message)
      ) {
        throw error;
      }

      throw new Error('TOKEN_STORAGE_UNAVAILABLE');

    } finally {
      if (fd !== undefined) {
        closeSync(fd);
      }
    }
  }

  invalidate(): void {
    this.rejected = true;
  }
}
