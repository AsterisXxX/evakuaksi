#!/usr/bin/env python3

import argparse
import fcntl
import hashlib
import os
import re
import stat
import sys
import tempfile
from pathlib import Path


ASSET_NAME = re.compile(
    r"[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8,}\."
    r"(?:js|css|woff2?|ttf|png|jpg|jpeg|webp|avif|svg|gif|ico|wasm)"
)

MAX_ASSET_BYTES = 32 * 1024 * 1024
MAX_TOTAL_BYTES = 128 * 1024 * 1024
MAX_FILES = 1024


def require_directory(path):
    metadata = path.lstat()

    if not stat.S_ISDIR(metadata.st_mode):
        raise ValueError("UNSAFE_DIRECTORY")

    if metadata.st_uid != os.getuid():
        raise ValueError("UNSAFE_DIRECTORY_OWNER")

    if stat.S_IMODE(metadata.st_mode) != 0o700:
        raise ValueError("UNSAFE_DIRECTORY_MODE")

    if path.resolve(strict=True) != path:
        raise ValueError("NON_CANONICAL_DIRECTORY")


def read_asset(path, private=False):
    fd = os.open(
        path,
        os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    )

    try:
        metadata = os.fstat(fd)

        if not stat.S_ISREG(metadata.st_mode):
            raise ValueError("UNSAFE_ASSET_TYPE")

        if metadata.st_uid != os.getuid():
            raise ValueError("UNSAFE_ASSET_OWNER")

        mode = stat.S_IMODE(metadata.st_mode)

        if private and mode != 0o600:
            raise ValueError("UNSAFE_PUBLISHED_MODE")

        if mode & 0o022:
            raise ValueError("WRITABLE_BY_OTHER_USERS")

        if not 0 < metadata.st_size <= MAX_ASSET_BYTES:
            raise ValueError("INVALID_ASSET_SIZE")

        with os.fdopen(fd, "rb", closefd=False) as stream:
            data = stream.read(MAX_ASSET_BYTES + 1)

        if len(data) != metadata.st_size:
            raise ValueError("ASSET_CHANGED_DURING_READ")

        return data

    finally:
        os.close(fd)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sync_directory(directory):
    fd = os.open(
        directory,
        os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    )

    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def inventory(source):
    result = {}
    total = 0

    entries = sorted(source.iterdir())

    if not entries or len(entries) > MAX_FILES:
        raise ValueError("INVALID_ASSET_COUNT")

    for entry in entries:
        if not ASSET_NAME.fullmatch(entry.name):
            raise ValueError("UNSUPPORTED_ASSET_NAME")

        data = read_asset(entry)

        total += len(data)

        if total > MAX_TOTAL_BYTES:
            raise ValueError("ASSET_TOTAL_SIZE_EXCEEDED")

        result[entry.name] = data

    return result


def publish_one(destination, name, data):
    target = destination / name

    fd, temporary = tempfile.mkstemp(
        prefix=".asset-",
        dir=destination
    )

    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())

        # Hard link provides atomic, no-overwrite publication.
        try:
            os.link(temporary, target)
        except FileExistsError:
            existing = read_asset(target, private=True)

            if digest(existing) != digest(data):
                raise ValueError("ASSET_COLLISION")

        published = read_asset(target, private=True)

        if digest(published) != digest(data):
            raise ValueError("ASSET_READBACK_MISMATCH")

    finally:
        os.unlink(temporary)


def publish(source, destination):
    require_directory(source)
    require_directory(destination)

    if (
        source == destination
        or source in destination.parents
        or destination in source.parents
    ):
        raise ValueError("OVERLAPPING_DIRECTORIES")

    lock_path = destination.parent / "asset-publish.lock"

    lock_fd = os.open(
        lock_path,
        os.O_CREAT | os.O_RDWR |
        os.O_NOFOLLOW | os.O_NONBLOCK,
        0o600
    )

    try:
        lock_metadata = os.fstat(lock_fd)

        if (
            not stat.S_ISREG(lock_metadata.st_mode)
            or lock_metadata.st_uid != os.getuid()
            or stat.S_IMODE(lock_metadata.st_mode) != 0o600
        ):
            raise ValueError("UNSAFE_LOCK_FILE")

        fcntl.flock(
            lock_fd,
            fcntl.LOCK_EX | fcntl.LOCK_NB
        )

        candidates = inventory(source)

        reused = []
        pending = []

        # Check every collision before publishing any new file.
        for name, data in candidates.items():
            target = destination / name

            try:
                target.lstat()
            except FileNotFoundError:
                pending.append(name)
                continue

            existing = read_asset(target, private=True)

            if digest(existing) != digest(data):
                raise ValueError("ASSET_COLLISION")

            reused.append(name)

        for name in pending:
            publish_one(destination, name, candidates[name])

        sync_directory(destination)

        # Verify all candidate assets after publication.
        for name, data in candidates.items():
            published = read_asset(
                destination / name,
                private=True
            )

            if digest(published) != digest(data):
                raise ValueError("FINAL_READBACK_MISMATCH")

        print(f"ASSET_COUNT={len(candidates)}")
        print(f"ASSETS_NEW={len(pending)}")
        print(f"ASSETS_REUSED={len(reused)}")
        print("ASSET_PUBLICATION=PASS")

    finally:
        os.close(lock_fd)


def main():
    os.umask(0o077)

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--source",
        required=True,
        type=Path
    )

    parser.add_argument(
        "--destination",
        required=True,
        type=Path
    )

    args = parser.parse_args()

    try:
        source = args.source.absolute()
        destination = args.destination.absolute()

        require_directory(destination.parent)

        publish(source, destination)

    except BlockingIOError:
        print(
            "ASSET_PUBLICATION_FAILED=LOCK_BUSY",
            file=sys.stderr
        )
        return 1

    except ValueError as error:
        print(
            f"ASSET_PUBLICATION_FAILED={error}",
            file=sys.stderr
        )
        return 1

    except OSError:
        print(
            "ASSET_PUBLICATION_FAILED=FILESYSTEM_ERROR",
            file=sys.stderr
        )
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
