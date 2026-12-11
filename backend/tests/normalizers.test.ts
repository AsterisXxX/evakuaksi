import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeLocation,
  normalizeVolcanoList,
  normalizeActivity
} from '../src/magma/normalizers.js';

import {
  resolveVolcanoCode
} from '../src/magma/volcano-resolver.js';

import {
  createRevisionKey
} from '../src/magma/revision.js';

const coords = {
  lat: -7.542,
  lng: 110.446
};

const rawVolcanoes = [
  {
    ga_code: 'MER',
    ga_nama_gapi: 'Merapi',
    ga_status: 3
  }
];

const volcanoes =
  normalizeVolcanoList(rawVolcanoes);

const rawLocation = {
  success: true,
  data: {
    provinsi: 'CONTOH',
    kab_kota: 'CONTOH',

    volcano: {
      namobj: 'MERAPI',
      indga: 2
    },

    earthquake: {
      kelas: 'CONTOH KLASIFIKASI'
    },

    ground_movement: {
      unsur: 'Tinggi'
    },

    tsunami: null,
    volcano_advisory: null
  }
};

function report(
  recommendation: string | null = 'Synthetic A',
  noticeNumber = '1',
  code = 'MER',
  status = 3
) {
  return {
    data: [
      {
        gunung_api: {
          code,
          nama: 'Merapi',
          status
        },

        laporan_terakhir: {
          noticenumber: noticeNumber,
          tanggal: '2026-12-11',
          rekomendasi: recommendation
        }
      }
    ],

    meta: {
      current_page: 1
    }
  };
}

test('volcano list maps official fields', () => {
  assert.deepEqual(volcanoes, [
    {
      code: 'MER',
      name: 'Merapi',
      officialStatus: '3'
    }
  ]);
});

test('duplicate volcano codes are rejected', () => {
  assert.throws(() => normalizeVolcanoList([
    ...rawVolcanoes,
    ...rawVolcanoes
  ]));
});

test('unknown activity level is rejected', () => {
  assert.throws(() => normalizeVolcanoList([
    {
      ...rawVolcanoes[0],
      ga_status: 5
    }
  ]));
});

test('exact normalized volcano name resolves', () => {
  assert.equal(
    resolveVolcanoCode(' MERAPI ', volcanoes),
    'MER'
  );
});

test('unknown volcano name remains unresolved', () => {
  assert.equal(
    resolveVolcanoCode('Unknown', volcanoes),
    null
  );
});

test('ambiguous volcano name remains unresolved', () => {
  assert.equal(
    resolveVolcanoCode('Merapi', [
      ...volcanoes,
      {
        code: 'OTHER',
        name: 'MERAPI',
        officialStatus: '2'
      }
    ]),
    null
  );
});

test('location preserves exact coordinates', () => {
  assert.deepEqual(
    normalizeLocation(
      rawLocation,
      coords,
      volcanoes
    ).location,
    coords
  );
});

test('location returns four hazard domains', () => {
  const result =
    normalizeLocation(rawLocation, coords);

  assert.equal(result.hazards.length, 4);
});

test('volcano KRB is separate from activity status', () => {
  const result = normalizeLocation(
    rawLocation,
    coords,
    volcanoes
  );

  const hazard = result.hazards.find(
    item => item.kind === 'volcano'
  );

  assert.equal(hazard?.officialClassification, 'KRB 2');
  assert.equal(hazard?.volcanoCode, 'MER');
  assert.equal(volcanoes[0]?.officialStatus, '3');
});

test('explicit null hazard is not identified', () => {
  const result = normalizeLocation(
    rawLocation,
    coords
  );

  assert.equal(
    result.hazards.find(
      item => item.kind === 'tsunami'
    )?.coverage,
    'not_identified'
  );
});

test('missing hazard remains unknown', () => {
  const result = normalizeLocation(
    {
      success: true,
      data: {}
    },
    coords
  );

  assert.ok(
    result.hazards.every(
      item => item.coverage === 'unknown'
    )
  );
});

test('malformed volcano KRB is rejected', () => {
  assert.throws(() => normalizeLocation(
    {
      success: true,
      data: {
        volcano: {
          namobj: 'MERAPI',
          indga: 9
        }
      }
    },
    coords
  ));
});

test('unsuccessful location response is rejected', () => {
  assert.throws(() => normalizeLocation(
    {
      success: false,
      data: {}
    },
    coords
  ));
});

test('advisory does not become volcano KRB', () => {
  const result = normalizeLocation(
    {
      success: true,
      data: {
        volcano: null,
        volcano_advisory: {
          indga: 0,
          remark: 'Synthetic advisory'
        }
      }
    },
    coords
  );

  const hazard = result.hazards.find(
    item => item.kind === 'volcano'
  );

  assert.equal(hazard?.coverage, 'not_identified');
  assert.equal(hazard?.officialClassification, null);
});

test('activity preserves official recommendation', () => {
  const recommendation = 'Synthetic A\n  Synthetic B';

  const result = normalizeActivity(
    report(recommendation),
    'MER'
  );

  assert.equal(
    result?.officialRecommendation,
    recommendation
  );
});

test('report date is not fabricated as publication time', () => {
  assert.equal(
    normalizeActivity(report(), 'MER')?.publishedAt,
    null
  );
});

test('cross-volcano activity response is rejected', () => {
  assert.throws(() =>
    normalizeActivity(
      report('Synthetic A', '1', 'SMR'),
      'MER'
    )
  );
});

test('empty activity returns null', () => {
  assert.equal(
    normalizeActivity({
      data: [],
      meta: {
        current_page: 1
      }
    }, 'MER'),
    null
  );
});

test('non-first activity page is rejected', () => {
  assert.throws(() =>
    normalizeActivity({
      ...report(),
      meta: {
        current_page: 2
      }
    }, 'MER')
  );
});

test('new notice does not change identical revision', () => {
  const first =
    normalizeActivity(report('A', '1'), 'MER');

  const second =
    normalizeActivity(report('A', '2'), 'MER');

  assert.equal(
    first?.revisionKey,
    second?.revisionKey
  );
});

test('recommendation change produces new revision', () => {
  assert.notEqual(
    createRevisionKey('MER', '3', 'A'),
    createRevisionKey('MER', '3', 'B')
  );
});

test('activity level change produces new revision', () => {
  assert.notEqual(
    createRevisionKey('MER', '2', 'A'),
    createRevisionKey('MER', '3', 'A')
  );
});

test('volcano identity changes revision', () => {
  assert.notEqual(
    createRevisionKey('MER', '3', 'A'),
    createRevisionKey('SMR', '3', 'A')
  );
});

test('revision key is SHA-256 hexadecimal', () => {
  assert.match(
    createRevisionKey('MER', '3', 'A'),
    /^[0-9a-f]{64}$/
  );
});

test('missing recommendation remains null', () => {
  assert.equal(
    normalizeActivity(
      report(null),
      'MER'
    )?.officialRecommendation,
    null
  );
});
