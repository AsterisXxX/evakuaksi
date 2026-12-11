import { createApp } from './app.js';
import { loadConfig } from './config/env.js';

try {
  const config = loadConfig();

  // Temporary release guard until live adapter exists.
  if (
    config.NODE_ENV === 'production' ||
    config.MAGMA_MODE === 'live'
  ) {
    throw new Error('Live runtime is not implemented');
  }

  const app = createApp(config);

  const server = app.listen(
    config.PORT,
    config.HOST,
    () => {
      console.log(
        `EvakuAksi API listening on ` +
        `${config.HOST}:${config.PORT}`
      );

      console.log(
        `Runtime mode: ${config.NODE_ENV}`
      );
    }
  );

  server.on('error', () => {
    console.error('API listener failed');
    process.exitCode = 1;
  });

  function shutdown() {
    server.close(() => {
      process.exit(0);
    });

    setTimeout(() => {
      process.exit(1);
    }, 10000).unref();
  }

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
} catch {
  console.error('Application startup failed');
  process.exitCode = 1;
}
