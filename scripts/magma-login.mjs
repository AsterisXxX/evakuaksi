import {
  existsSync,
  writeFileSync,
  openSync,
  closeSync
} from 'node:fs';

import { homedir } from 'node:os';
import { join } from 'node:path';

process.umask(0o077);

const secretDir = join(
  homedir(),
  'runtime/evakuaksi/secrets'
);

const tokenPath = join(
  secretDir,
  'magma-token.json'
);

const lockPath = join(
  secretDir,
  'magma-login.lock'
);

async function main() {
  console.log('=== MAGMA CONTROLLED LOGIN ===');

  if (process.env.WSL_DISTRO_NAME !== 'EVAKUAKSI') {
    throw new Error('WRONG_DISTRO');
  }

  if (existsSync(tokenPath)) {
    console.log('LOGIN_SKIPPED=TOKEN_FILE_EXISTS');
    return;
  }

  const appId = process.env.MAGMA_APP_ID;
  const secretKey = process.env.MAGMA_SECRET_KEY;
  const baseUrl = process.env.MAGMA_BASE_URL;

  if (!appId || !secretKey || !baseUrl) {
    throw new Error('CREDENTIALS_MISSING');
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(appId)) {
    throw new Error('INVALID_APP_ID_FORMAT');
  }

  if (baseUrl.replace(/\/$/, '') !==
      'https://vsi.esdm.go.id/data') {
    throw new Error('UNEXPECTED_UPSTREAM');
  }

  console.log('CREDENTIAL_FORMAT=PASS');

  if (existsSync(lockPath)) {
    throw new Error('PREVIOUS_LOGIN_ATTEMPT_REQUIRES_REVIEW');
  }

  const url = new URL(
    baseUrl.replace(/\/$/, '') +
    '/api/login/stakeholder'
  );

  url.searchParams.set('app_id', appId);
  url.searchParams.set('secret_key', secretKey);

  // Prevent parallel or accidental repeated logins.
  const lock = openSync(lockPath, 'wx', 0o600);

  try {
    writeFileSync(lock, JSON.stringify({
      attemptedAt: new Date().toISOString()
    }));
  } finally {
    closeSync(lock);
  }

  console.log('LOGIN_REQUESTS_SENT=1');

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json'
    },
    redirect: 'error',
    signal: AbortSignal.timeout(20000)
  });

  console.log('LOGIN_HTTP=' + response.status);

  if (response.status === 429) {
    console.log(
      'RETRY_AFTER=' +
      (response.headers.get('retry-after') ?? 'UNKNOWN')
    );

    throw new Error('LOGIN_RATE_LIMITED');
  }

  if (!response.ok) {
    throw new Error('LOGIN_REJECTED');
  }

  const payload = await response.json();

  if (
    typeof payload.token !== 'string' ||
    !payload.token.trim() ||
    payload.type !== 'Bearer' ||
    !Number.isInteger(payload.days_remaining) ||
    typeof payload.expired_at !== 'string'
  ) {
    throw new Error('UNEXPECTED_LOGIN_RESPONSE');
  }

  writeFileSync(
    tokenPath,
    JSON.stringify({
      token: payload.token,
      type: payload.type,
      days_remaining: payload.days_remaining,
      expired_at: payload.expired_at,
      acquiredAt: new Date().toISOString()
    }, null, 2),
    {
      mode: 0o600,
      flag: 'wx'
    }
  );

  console.log('TOKEN_ACQUIRED=YES');
  console.log('TOKEN_PERSISTED=YES');
  console.log('TOKEN_TYPE=' + payload.type);
  console.log('DAYS_REMAINING=' + payload.days_remaining);
  console.log('EXPIRED_AT=' + payload.expired_at);
  console.log('TOKEN_VALUE_PRINTED=NO');
  console.log('AUTOMATIC_RETRIES=0');
  console.log('MAGMA_LOGIN=PASS');
}

main().catch(error => {
  // Never dump raw fetch errors or credential-bearing URLs.
  const safeCodes = [
    'WRONG_DISTRO',
    'CREDENTIALS_MISSING',
    'INVALID_APP_ID_FORMAT',
    'UNEXPECTED_UPSTREAM',
    'PREVIOUS_LOGIN_ATTEMPT_REQUIRES_REVIEW',
    'LOGIN_RATE_LIMITED',
    'LOGIN_REJECTED',
    'UNEXPECTED_LOGIN_RESPONSE'
  ];

  console.error(
    safeCodes.includes(error.message)
      ? error.message
      : 'LOGIN_OR_PERSISTENCE_FAILED'
  );

  process.exitCode = 1;
});
