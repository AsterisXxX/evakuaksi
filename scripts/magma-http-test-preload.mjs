import assert from 'node:assert/strict';
import { homedir } from 'node:os';

assert.equal(
  process.env.EVAKUAKSI_HTTP_ACCEPTANCE,
  '1'
);

assert.equal(
  homedir(),
  process.env.EVAKUAKSI_TEST_HOME
);

assert.ok(
  homedir().startsWith(
    '/tmp/evakuaksi-http-test.'
  )
);

globalThis.fetch = async (input, init) => {

  const url = new URL(String(input));

  assert.equal(
    url.origin,
    'https://vsi.esdm.go.id'
  );

  assert.equal(init?.method, 'GET');

  const headers = new Headers(init?.headers);

  if (
    url.pathname ===
    '/data/api/public/geohazard/my-location'
  ) {

    assert.equal(
      headers.has('authorization'),
      false
    );

    console.log('MOCK_PUBLIC_FETCH_STARTED');

    // Deliberately leave an operation in flight
    // so the controller can send SIGTERM.
    await new Promise(resolve => {
      setTimeout(resolve, 1500);
    });

    console.log('MOCK_PUBLIC_FETCH_COMPLETED');

    return Response.json({
      success: true,
      data: {
        provinsi: 'SYNTHETIC',
        kab_kota: 'SYNTHETIC',
        volcano: null,
        earthquake: null,
        tsunami: null,
        ground_movement: null
      }
    });
  }

  assert.equal(
    headers.get('authorization'),
    'Bearer synthetic-http-token'
  );

  if (
    url.pathname ===
    '/data/api/v2/volcano/list'
  ) {

    console.log('MOCK_REFERENCE_FETCH');

    return Response.json([
      {
        ga_code: 'DEMO',
        ga_nama_gapi: 'SYNTHETIC',
        ga_status: 1
      }
    ]);
  }

  if (
    url.pathname ===
    '/data/api/v2/volcano/var/DEMO'
  ) {

    console.log('MOCK_ACTIVITY_FETCH');

    return Response.json({
      data: [{
        gunung_api: {
          code: 'DEMO',
          nama: 'SYNTHETIC',
          status: 1
        },

        laporan_terakhir: {
          noticenumber: 'SYNTHETIC-1',
          rekomendasi: 'Synthetic test only'
        }
      }],

      meta: {
        current_page: 1
      }
    });
  }

  throw new Error(
    'UNEXPECTED_MOCK_ENDPOINT'
  );
};

console.log('ISOLATED_TRANSPORT_READY');
