import type { DatabaseSync } from 'node:sqlite';

import { z } from 'zod';

import type {
  Envelope,
  VolcanoSummary,
  OfficialDisasterReport
} from '@evakuaksi/contracts';

import {
  CACHE_POLICY,
  createCacheRecord,
  readCacheRecord,
  type AvailableEnvelope
} from './cache-policy.js';

import {
  createRevisionKey
} from '../magma/revision.js';

const codeSchema = z.string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/);

const nullableString = z.string().nullable();

const statusSchema = z.enum([
  '1', '2', '3', '4'
]).nullable();

const volcanoListSchema = z.array(
  z.object({
    code: codeSchema,
    name: z.string().min(1),
    officialStatus: statusSchema
  }).strict()
).min(1).refine(
  items =>
    new Set(items.map(item => item.code)).size
      === items.length
);

const activitySchema = z.object({
  volcanoCode: codeSchema,
  volcanoName: z.string().min(1),
  officialStatus: statusSchema,
  noticeNumber: nullableString,
  officialRecommendation: nullableString,
  publishedAt: z.string().datetime().nullable(),

  revisionKey: z.string()
    .regex(/^[0-9a-f]{64}$/)

}).strict().refine(item =>
  item.revisionKey === createRevisionKey(
    item.volcanoCode,
    item.officialStatus,
    item.officialRecommendation
  )
);

function envelopeSchema<T extends z.ZodType>(
  dataSchema: T
) {
  return z.object({
    status: z.literal('fresh'),

    data: dataSchema,

    source: z.object({
      provider: z.literal(
        'MAGMA Indonesia, PVMBG'
      ),

      endpoint: z.string(),
      retrievedAt: z.string().datetime(),
      publishedAt:
        z.string().datetime().nullable()
    }).strict(),

    expiresAt: z.string().datetime(),
    error: z.null()
  }).strict();
}

const volcanoEnvelopeSchema =
  envelopeSchema(volcanoListSchema);

const activityEnvelopeSchema =
  envelopeSchema(activitySchema);

export class PersistentResponseCache {

  constructor(
    private readonly db: DatabaseSync,
    private readonly now: () => number = Date.now
  ) {}

  private activityKey(code: string): string {
    return 'activity:' + codeSchema.parse(code);
  }

  private put<T>(
    key: string,
    envelope: Envelope<T>,
    maxAgeSeconds: number
  ): void {

    const record = createCacheRecord(
      envelope,
      maxAgeSeconds,
      this.now()
    );

    const payload = JSON.stringify(
      record.envelope
    );

    if (Buffer.byteLength(payload, 'utf8') >
        2 * 1024 * 1024) {

      throw new Error('CACHE_PAYLOAD_TOO_LARGE');
    }

    this.db.prepare(`
      INSERT INTO response_cache (
        cache_key,
        payload_json,
        retrieved_at_ms,
        expires_at_ms,
        stale_until_ms
      )

      VALUES (?, ?, ?, ?, ?)

      ON CONFLICT(cache_key)
      DO UPDATE SET
        payload_json = excluded.payload_json,
        retrieved_at_ms = excluded.retrieved_at_ms,
        expires_at_ms = excluded.expires_at_ms,
        stale_until_ms = excluded.stale_until_ms

      WHERE excluded.retrieved_at_ms >=
        response_cache.retrieved_at_ms

    `).run(
      key,
      payload,
      record.retrievedAtMs,
      record.expiresAtMs,
      record.staleUntilMs
    );
  }

  private get<T>(
    key: string,
    validate: (
      raw: unknown
    ) => AvailableEnvelope<T>,
    ttlSeconds: number,
    maxAgeSeconds: number
  ): AvailableEnvelope<T> | null {

    const row = this.db.prepare(`
      SELECT
        payload_json,
        retrieved_at_ms,
        expires_at_ms,
        stale_until_ms

      FROM response_cache
      WHERE cache_key = ?
    `).get(key);

    if (!row) {
      return null;
    }

    const now = this.now();

    try {
      const envelope = validate(
        JSON.parse(String(row.payload_json))
      );

      const retrievedAtMs =
        Number(row.retrieved_at_ms);

      const expiresAtMs =
        Number(row.expires_at_ms);

      const staleUntilMs =
        Number(row.stale_until_ms);

      if (
        retrievedAtMs !==
          Date.parse(envelope.source.retrievedAt) ||

        expiresAtMs !==
          Date.parse(envelope.expiresAt) ||

        expiresAtMs !==
          retrievedAtMs + ttlSeconds * 1000 ||

        staleUntilMs !==
          retrievedAtMs + maxAgeSeconds * 1000
      ) {
        throw new Error('CACHE_METADATA_MISMATCH');
      }

      return readCacheRecord({
        envelope,
        retrievedAtMs,
        expiresAtMs,
        staleUntilMs
      }, now);

    } catch {
      // Invalid cached data must not be served.
      return null;
    }
  }

  putVolcanoes(
    envelope: Envelope<VolcanoSummary[]>
  ): void {

    const validated =
      volcanoEnvelopeSchema.parse(envelope);

    if (
      validated.source.endpoint !==
        '/api/v2/volcano/list' ||

      Date.parse(validated.expiresAt) -
      Date.parse(validated.source.retrievedAt) !==
        CACHE_POLICY.volcanoes.ttlSeconds * 1000
    ) {
      throw new Error('CACHE_SOURCE_MISMATCH');
    }

    this.put(
      'volcanoes',
      validated,
      CACHE_POLICY.volcanoes.maxAgeSeconds
    );
  }

  getVolcanoes():
    AvailableEnvelope<VolcanoSummary[]> | null {

    return this.get<VolcanoSummary[]>(
      'volcanoes',

      raw => {
        const parsed =
          volcanoEnvelopeSchema.parse(raw);

        if (
          parsed.source.endpoint !==
          '/api/v2/volcano/list'
        ) {
          throw new Error('CACHE_SOURCE_MISMATCH');
        }

        return parsed;
      },

      CACHE_POLICY.volcanoes.ttlSeconds,
      CACHE_POLICY.volcanoes.maxAgeSeconds
    );
  }

  putActivity(
    code: string,
    envelope: Envelope<OfficialDisasterReport>
  ): void {

    const key = this.activityKey(code);

    const validated =
      activityEnvelopeSchema.parse(envelope);

    if (
      validated.data.volcanoCode !== code ||

      validated.source.endpoint !==
        '/api/v2/volcano/var/' + code ||

      validated.source.publishedAt !==
        validated.data.publishedAt ||

      Date.parse(validated.expiresAt) -
      Date.parse(validated.source.retrievedAt) !==
        CACHE_POLICY.activity.ttlSeconds * 1000
    ) {
      throw new Error('CACHE_SOURCE_MISMATCH');
    }

    this.put(
      key,
      validated,
      CACHE_POLICY.activity.maxAgeSeconds
    );
  }

  getActivity(
    code: string
  ): AvailableEnvelope<OfficialDisasterReport> | null {

    return this.get<OfficialDisasterReport>(
      this.activityKey(code),

      raw => {
        const parsed =
          activityEnvelopeSchema.parse(raw);

        if (
          parsed.data.volcanoCode !== code ||

          parsed.source.endpoint !==
            '/api/v2/volcano/var/' + code ||

          parsed.source.publishedAt !==
            parsed.data.publishedAt
        ) {
          throw new Error('CACHE_SOURCE_MISMATCH');
        }

        return parsed;
      },

      CACHE_POLICY.activity.ttlSeconds,
      CACHE_POLICY.activity.maxAgeSeconds
    );
  }

  prune(): number {
    const result = this.db.prepare(`
      DELETE FROM response_cache
      WHERE stale_until_ms <= ?
    `).run(this.now());

    return Number(result.changes);
  }
}
