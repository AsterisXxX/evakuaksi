import type {
  VolcanoSummary
} from '@evakuaksi/contracts';

function normalizeName(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function resolveVolcanoCode(
  name: string | null,
  volcanoes: readonly VolcanoSummary[]
): string | null {
  if (!name?.trim()) {
    return null;
  }

  const normalized = normalizeName(name);

  const matches = volcanoes.filter(
    item => normalizeName(item.name) === normalized
  );

  if (matches.length !== 1) {
    return null;
  }

  return matches[0]?.code ?? null;
}
