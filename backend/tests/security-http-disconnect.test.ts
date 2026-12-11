import test from 'node:test';
import assert from 'node:assert/strict';

import {
  get,
  type Server
} from 'node:http';

import type {
  AddressInfo
} from 'node:net';

import type {
  MagmaClient,
  Envelope,
  VolcanoSummary
} from '@evakuaksi/contracts';

import {
  ManagedMagmaClient
} from '../src/bootstrap/client-lifecycle.js';

import {
  createApp
} from '../src/app.js';

import {
  loadConfig
} from '../src/config/env.js';

function deferred() {
  let release!: () => void;

  const promise = new Promise<void>(
    resolve => {
      release = resolve;
    }
  );

  return { promise, release };
}

async function until(
  condition: () => boolean,
  timeoutMs = 3000
) {
  const deadline = Date.now() + timeoutMs;

  while (!condition()) {
    if (Date.now() >= deadline) {
      throw new Error('CONDITION_TIMEOUT');
    }

    await new Promise(
      resolve => setTimeout(resolve, 10)
    );
  }
}

function freshList():
  Envelope<VolcanoSummary[]> {

  const now = Date.now();

  return {
    status: 'fresh',

    data: [{
      code: 'DEMO',
      name: 'Synthetic Volcano',
      officialStatus: 'Level I'
    }],

    source: {
      provider: 'MAGMA Indonesia, PVMBG',
      endpoint: '/api/v2/volcano/list',
      retrievedAt: new Date(now).toISOString(),
      publishedAt: null
    },

    expiresAt: new Date(
      now + 3600000
    ).toISOString(),

    error: null
  };
}

test(
  'disconnected HTTP client retains managed operation slot',
  { timeout: 10000 },

  async () => {

    const gate = deferred();

    let calls = 0;

    const delegate: MagmaClient = {
      async volcanoes() {
        calls++;

        await gate.promise;

        return freshList();
      },

      async location() {
        throw new Error('UNEXPECTED_LOCATION');
      },

      async activity() {
        throw new Error('UNEXPECTED_ACTIVITY');
      }
    };

    const managed = new ManagedMagmaClient(
      delegate,
      1
    );

    const config = loadConfig({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '3201',
      MAGMA_MODE: 'live'
    });

    const app = createApp(config, {
      liveClient: managed,
      admissionPolicy: {
        requests: 100,
        windowMs: 10000,
        maxConcurrent: 1
      }
    });

    let server: Server | undefined;
    let first: ReturnType<typeof get> | undefined;

    try {
      server = await new Promise<Server>(
        (resolve, reject) => {
          const listener = app.listen(
            0,
            '127.0.0.1',
            () => resolve(listener)
          );

          listener.once('error', reject);
        }
      );

      const address =
        server.address() as AddressInfo;

      const base =
        `http://127.0.0.1:${address.port}`;

      first = get(
        base + '/api/volcanoes'
      );

      first.on('error', () => {});

      await until(
        () => managed.activeOperations === 1
          && calls === 1
      );

      first.destroy();

      await new Promise(
        resolve => setTimeout(resolve, 50)
      );

      assert.equal(
        managed.activeOperations,
        1
      );

      const second = await fetch(
        base + '/api/volcanoes'
      );

      assert.equal(second.status, 429);

      const body = await second.json();

      assert.equal(
        body.status,
        'unavailable'
      );

      assert.equal(
        body.error.code,
        'RATE_LIMITED'
      );

      assert.equal(calls, 1);

      assert.equal(
        managed.activeOperations,
        1
      );

      gate.release();

      await until(
        () => managed.activeOperations === 0
      );

      const third = await fetch(
        base + '/api/volcanoes'
      );

      assert.equal(third.status, 200);

      await third.json();

      assert.equal(calls, 2);

      assert.equal(
        managed.activeOperations,
        0
      );

    } finally {

      first?.destroy();

      gate.release();

      await managed.drain();

      if (server) {

        server.closeAllConnections();

        await new Promise<void>(
          resolve => server!.close(
            () => resolve()
          )
        );
      }
    }
  }
);
