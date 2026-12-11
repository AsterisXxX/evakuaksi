import type {
  Server
} from 'node:http';

import {
  createApp
} from './app.js';

import {
  loadConfig
} from './config/env.js';

import {
  createLiveRuntime,
  type LiveRuntime
} from './bootstrap/live-runtime.js';

import {
  ManagedMagmaClient
} from './bootstrap/client-lifecycle.js';

let runtime: LiveRuntime | undefined;

let managed:
  ManagedMagmaClient | undefined;

let server: Server | undefined;

let shuttingDown = false;

async function shutdown(
  exitCode = 0
): Promise<void> {

  if (shuttingDown) return;

  shuttingDown = true;

  managed?.stopAccepting();

  console.log(
    'Runtime shutdown started'
  );

  // A location or activity operation can involve
  // two sequential upstream requests.
  const deadline = setTimeout(() => {

    console.error(
      'Runtime shutdown deadline exceeded'
    );

    process.exit(1);

  }, 30000);

  deadline.unref();

  try {

    const listenerClosed =
      new Promise<void>(resolve => {

        if (!server?.listening) {

          resolve();
          return;
        }

        server.close(error => {

          if (error) {
            exitCode = 1;
          }

          resolve();
        });

        server.closeIdleConnections();
      });

    await Promise.all([
      listenerClosed,
      managed?.drain()
    ]);

    runtime?.close();

    console.log(
      'Runtime shutdown complete'
    );

    process.exitCode = exitCode;

  } catch {

    console.error(
      'Runtime cleanup failed'
    );

    process.exitCode = 1;

  } finally {

    clearTimeout(deadline);
  }
}

try {

  const config = loadConfig();

  if (
    config.NODE_ENV === 'production' &&
    config.MAGMA_MODE !== 'live'
  ) {
    throw new Error(
      'Production requires live mode'
    );
  }

  if (config.MAGMA_MODE === 'live') {

    runtime = createLiveRuntime();

    managed = new ManagedMagmaClient(
      runtime.client
    );
  }

  const app = createApp(
    config,

    managed
      ? { liveClient: managed }
      : {}
  );

  server = app.listen(

    config.PORT,
    config.HOST,

    () => {

      console.log(
        `EvakuAksi API listening on ` +
        `${config.HOST}:${config.PORT}`
      );

      console.log(
        `Runtime environment: ${config.NODE_ENV}`
      );

      console.log(
        `MAGMA mode: ${config.MAGMA_MODE}`
      );
    }
  );

  server.headersTimeout = 10000;

  server.requestTimeout = 15000;

  server.keepAliveTimeout = 5000;

  server.maxHeadersCount = 64;

  server.on('error', () => {

    console.error(
      'API listener failed'
    );

    void shutdown(1);
  });

  process.once(
    'SIGTERM',
    () => void shutdown()
  );

  process.once(
    'SIGINT',
    () => void shutdown()
  );

} catch {

  console.error(
    'Application startup failed'
  );

  try {

    runtime?.close();

  } catch {

    console.error(
      'Startup cleanup failed'
    );
  }

  process.exitCode = 1;
}
