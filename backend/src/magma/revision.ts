import { createHash } from 'node:crypto';

export function createRevisionKey(
  volcanoCode: string,
  officialStatus: string | null,
  officialRecommendation: string | null
): string {
  const canonical = JSON.stringify([
    volcanoCode,
    officialStatus,
    officialRecommendation
  ]);

  return createHash('sha256')
    .update(canonical, 'utf8')
    .digest('hex');
}
