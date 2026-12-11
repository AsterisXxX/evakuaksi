import {
  lstatSync,
  existsSync,
  realpathSync
} from 'node:fs';

import { homedir } from 'node:os';
import { join } from 'node:path';

import type {
  MagmaClient
} from '@evakuaksi/contracts';

import {
  openMagmaDatabase
} from '../storage/magma-db.js';

import {
  QuotaGate
} from '../storage/quota-gate.js';

import {
  PersistentResponseCache
} from '../storage/response-cache.js';

import {
  MemoryLocationCache
} from '../storage/location-cache.js';

import {
  PersistentTokenStore
} from '../magma/token-store.js';

import {
  DurableTokenProvider
} from '../magma/token-rejection-store.js';

import {
  MagmaUpstreamClient
} from '../magma/upstream-client.js';

import {
  LiveMagmaClient
} from '../magma/live-client.js';

import {
  CachedMagmaClient
} from '../magma/cached-client.js';

import {
  SecurityQuarantine
} from './security-quarantine.js';

export interface LiveRuntime {

  readonly client: MagmaClient;

  close(): void;
}

function requirePrivateDirectory(
  filename: string
): void {

  const stat = lstatSync(filename);

  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o777) !== 0o700 ||
    realpathSync(filename) !== filename
  ) {

    throw new Error(
      'UNSAFE_RUNTIME_DIRECTORY'
    );
  }
}

function requirePrivateFile(
  filename: string
): void {

  const stat = lstatSync(filename);

  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o777) !== 0o600
  ) {

    throw new Error(
      'UNSAFE_RUNTIME_FILE'
    );
  }
}

export function createLiveRuntime(
  fetcher: typeof fetch = fetch
): LiveRuntime {

  process.umask(0o077);

  const root = join(
    homedir(),
    'runtime/evakuaksi'
  );

  const dataDirectory = join(
    root,
    'data'
  );

  const secretsDirectory = join(
    root,
    'secrets'
  );

  requirePrivateDirectory(dataDirectory);
  requirePrivateDirectory(secretsDirectory);

  const quarantine = new SecurityQuarantine(
    join(
      dataDirectory,
      'security-quarantine.lock'
    )
  );

  const tokenFilename = join(
    secretsDirectory,
    'magma-token.json'
  );

  requirePrivateFile(tokenFilename);

  const databaseFilename = join(
    dataDirectory,
    'magma.sqlite'
  );

  const databaseFiles = [
    databaseFilename,
    databaseFilename + '-wal',
    databaseFilename + '-shm'
  ];

  for (const filename of databaseFiles) {

    // lstat also detects dangling symbolic links.
    try {

      requirePrivateFile(filename);

    } catch (error) {

      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        continue;
      }

      throw error;
    }
  }

  const db = openMagmaDatabase(
    databaseFilename
  );

  try {

    for (const filename of databaseFiles) {

      if (existsSync(filename)) {
        requirePrivateFile(filename);
      }
    }

    const tokens = new DurableTokenProvider(
      new PersistentTokenStore(
        tokenFilename
      ),
      db
    );

    const quota = new QuotaGate(db);

    const persistent =
      new PersistentResponseCache(db);

    const locations =
      new MemoryLocationCache(256);

    const upstream = new MagmaUpstreamClient(
      tokens,
      fetcher,
      10000,
      quota,

      reason => {
        quarantine.trip(reason);
      }
    );

    const live = new LiveMagmaClient(
      upstream,
      Date.now,
      persistent
    );

    const client = new CachedMagmaClient(
      live,
      persistent,
      locations
    );

    let closed = false;

    const timer = setInterval(() => {

      if (closed) return;

      try {

        locations.prune();
        persistent.prune();

      } catch {

        console.error(
          'Runtime cache cleanup failed'
        );
      }

    }, 30000);

    timer.unref();

    return {

      client,

      close() {

        if (closed) return;

        closed = true;

        clearInterval(timer);

        locations.clear();

        db.close();
      }
    };

  } catch (error) {

    db.close();

    throw error;
  }
}
