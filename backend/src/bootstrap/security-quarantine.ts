import {
  openSync,
  closeSync,
  writeFileSync,
  fsyncSync,
  lstatSync,
  constants
} from 'node:fs';

import { dirname } from 'node:path';

export type SecurityFailureReason =
  | 'QUOTA_RESERVATION_FAILED'
  | 'COOLDOWN_PERSISTENCE_FAILED'
  | 'TOKEN_REJECTION_PERSISTENCE_FAILED';

export class SecurityQuarantine {

  private blocked = false;

  constructor(
    private readonly filename: string
  ) {
    try {
      // Any existing filesystem entry blocks startup,
      // including malformed files and symbolic links.
      lstatSync(filename);

      throw new Error(
        'SECURITY_QUARANTINE_ACTIVE'
      );

    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return;
      }

      throw error;
    }
  }

  get active(): boolean {
    return this.blocked;
  }

  trip(
    reason: SecurityFailureReason
  ): void {

    // Local containment takes precedence
    // over every filesystem operation.
    this.blocked = true;

    let fd: number | undefined;
    let directoryFd: number | undefined;

    try {
      fd = openSync(
        this.filename,

        constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,

        0o600
      );

      writeFileSync(
        fd,

        JSON.stringify({
          schemaVersion: 1,
          reason,
          recordedAt: new Date().toISOString()
        }) + '\n',

        'utf8'
      );

      fsyncSync(fd);

      closeSync(fd);
      fd = undefined;

      directoryFd = openSync(
        dirname(this.filename),

        constants.O_RDONLY |
        constants.O_DIRECTORY
      );

      fsyncSync(directoryFd);

    } catch (error) {

      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'EEXIST'
      ) {
        return;
      }

      throw new Error(
        'SECURITY_QUARANTINE_PERSISTENCE_FAILED'
      );

    } finally {

      if (fd !== undefined) {
        closeSync(fd);
      }

      if (directoryFd !== undefined) {
        closeSync(directoryFd);
      }
    }
  }
}
