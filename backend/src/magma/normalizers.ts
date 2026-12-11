import type {
  Coordinates,
  HazardContext,
  HazardEntry,
  HazardKind,
  OfficialDisasterReport,
  VolcanoSummary
} from '@evakuaksi/contracts';

import {
  locationResponseSchema,
  volcanoListSchema,
  activityResponseSchema
} from './schemas.js';

import {
  resolveVolcanoCode
} from './volcano-resolver.js';

import {
  createRevisionKey
} from './revision.js';

function emptyHazard(
  kind: HazardKind,
  raw: null | undefined
): HazardEntry {
  return {
    kind,
    coverage:
      raw === null
        ? 'not_identified'
        : 'unknown',

    officialClassification: null,
    officialObjectName: null,
    volcanoCode: null
  };
}

export function normalizeVolcanoList(
  raw: unknown
): VolcanoSummary[] {
  const parsed = volcanoListSchema.parse(raw);

  return parsed.map(item => ({
    code: item.ga_code,
    name: item.ga_nama_gapi,
    officialStatus: String(item.ga_status)
  }));
}

export function normalizeLocation(
  raw: unknown,
  coords: Coordinates,
  volcanoes: readonly VolcanoSummary[] = []
): HazardContext {
  const { data } =
    locationResponseSchema.parse(raw);

  const hazards: HazardEntry[] = [];

  // Volcano KRB, not volcano activity status.
  if (data.volcano) {
    hazards.push({
      kind: 'volcano',
      coverage: 'identified',
      officialClassification:
        `KRB ${data.volcano.indga}`,

      officialObjectName:
        data.volcano.namobj,

      volcanoCode: resolveVolcanoCode(
        data.volcano.namobj,
        volcanoes
      )
    });
  } else {
    hazards.push(
      emptyHazard('volcano', data.volcano)
    );
  }

  // Earthquake hazard zone.
  if (data.earthquake) {
    hazards.push({
      kind: 'earthquake',
      coverage: 'identified',
      officialClassification:
        data.earthquake.kelas,

      officialObjectName: null,
      volcanoCode: null
    });
  } else {
    hazards.push(
      emptyHazard('earthquake', data.earthquake)
    );
  }

  // Tsunami hazard zone.
  if (data.tsunami) {
    hazards.push({
      kind: 'tsunami',
      coverage: 'identified',
      officialClassification:
        data.tsunami.unsur,

      officialObjectName: null,
      volcanoCode: null
    });
  } else {
    hazards.push(
      emptyHazard('tsunami', data.tsunami)
    );
  }

  // Ground movement vulnerability zone.
  if (data.ground_movement) {
    hazards.push({
      kind: 'ground_movement',
      coverage: 'identified',
      officialClassification:
        data.ground_movement.unsur,

      officialObjectName: null,
      volcanoCode: null
    });
  } else {
    hazards.push(
      emptyHazard(
        'ground_movement',
        data.ground_movement
      )
    );
  }

  return {
    location: coords,
    province: data.provinsi ?? null,
    city: data.kab_kota ?? null,
    hazards
  };
}

export function normalizeActivity(
  raw: unknown,
  requestedCode: string
): OfficialDisasterReport | null {
  const parsed =
    activityResponseSchema.parse(raw);

  // Reject cross-volcano response contamination.
  if (parsed.data.some(
    item => item.gunung_api.code !== requestedCode
  )) {
    throw new Error('ACTIVITY_CODE_MISMATCH');
  }

  const latest = parsed.data[0];

  if (!latest) {
    return null;
  }

  const volcano = latest.gunung_api;
  const report = latest.laporan_terakhir;

  const status = String(volcano.status);

  const recommendation =
    report.rekomendasi ?? null;

  return {
    volcanoCode: volcano.code,

    volcanoName: volcano.nama,

    officialStatus: status,

    noticeNumber:
      report.noticenumber ?? null,

    officialRecommendation: recommendation,

    // Report date is not publication timestamp.
    publishedAt: null,

    revisionKey: createRevisionKey(
      volcano.code,
      status,
      recommendation
    )
  };
}
