import fcntl
import os
import subprocess
import sys
import tempfile
import unittest

from pathlib import Path


PUBLISHER = Path(__file__).with_name(
    "publish-assets.py"
).absolute()


class AssetPublisherTests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(
            prefix="evakuaksi-assets-test-"
        )

        self.addCleanup(self.temp.cleanup)

        self.root = Path(self.temp.name)

        self.a = self.root / "release-a"
        self.b = self.root / "release-b"
        self.shared = self.root / "shared-assets"

        for directory in (
            self.a, self.b, self.shared
        ):
            directory.mkdir(mode=0o700)

        self.old = "index-AAAAAAAA.js"
        self.new = "index-BBBBBBBB.js"

        (self.a / self.old).write_bytes(b"release A")
        (self.b / self.new).write_bytes(b"release B")

    def publish(self, source, expected=0):
        result = subprocess.run(
            [
                sys.executable,
                str(PUBLISHER),
                "--source", str(source),
                "--destination", str(self.shared)
            ],
            capture_output=True,
            text=True,
            timeout=15
        )

        self.assertEqual(
            result.returncode,
            expected,
            result.stdout + result.stderr
        )

        return result.stdout + result.stderr

    def test_initial_publication(self):
        self.assertIn(
            "ASSETS_NEW=1",
            self.publish(self.a)
        )

        self.assertEqual(
            (self.shared / self.old).read_bytes(),
            b"release A"
        )

    def test_idempotent_publication(self):
        self.publish(self.a)

        output = self.publish(self.a)

        self.assertIn("ASSETS_NEW=0", output)
        self.assertIn("ASSETS_REUSED=1", output)

    def test_cross_release_retention(self):
        self.publish(self.a)
        self.publish(self.b)

        self.assertEqual(
            (self.shared / self.old).read_bytes(),
            b"release A"
        )

        self.assertEqual(
            (self.shared / self.new).read_bytes(),
            b"release B"
        )

    def test_collision_preflight(self):
        self.publish(self.a)

        (self.b / self.old).write_bytes(b"collision")

        extra = self.b / "aaa-CCCCCCCC.js"
        extra.write_bytes(b"new asset")

        self.assertIn(
            "ASSET_COLLISION",
            self.publish(self.b, expected=1)
        )

        self.assertFalse(
            (self.shared / extra.name).exists()
        )

        self.assertFalse(
            (self.shared / self.new).exists()
        )

        self.assertEqual(
            (self.shared / self.old).read_bytes(),
            b"release A"
        )

    def test_unsafe_filename(self):
        (self.a / ".env").write_bytes(b"synthetic")

        self.assertIn(
            "UNSUPPORTED_ASSET_NAME",
            self.publish(self.a, expected=1)
        )

        self.assertEqual(list(self.shared.iterdir()), [])

    def test_source_symlink(self):
        (self.a / "link-DDDDDDDD.js").symlink_to(
            self.b / self.new
        )

        self.publish(self.a, expected=1)

        self.assertEqual(list(self.shared.iterdir()), [])

    def test_destination_symlink(self):
        (self.shared / self.old).symlink_to(
            self.a / self.old
        )

        self.publish(self.a, expected=1)

        self.assertTrue(
            (self.shared / self.old).is_symlink()
        )

    def test_concurrent_publication(self):
        lock_path = self.root / "asset-publish.lock"

        fd = os.open(
            lock_path,
            os.O_CREAT | os.O_RDWR,
            0o600
        )

        try:
            fcntl.flock(
                fd,
                fcntl.LOCK_EX | fcntl.LOCK_NB
            )

            self.assertIn(
                "LOCK_BUSY",
                self.publish(self.a, expected=1)
            )

        finally:
            os.close(fd)

    def test_published_permissions(self):
        self.publish(self.a)

        self.assertEqual(
            (self.shared / self.old).stat().st_mode & 0o777,
            0o600
        )

    def test_temporary_file_cleanup(self):
        self.publish(self.a)
        self.publish(self.a)

        self.assertFalse(
            any(
                p.name.startswith(".asset-")
                for p in self.shared.iterdir()
            )
        )

    def test_empty_asset_directory(self):
        (self.a / self.old).unlink()

        self.assertIn(
            "INVALID_ASSET_COUNT",
            self.publish(self.a, expected=1)
        )

    def test_unsafe_destination_permissions(self):
        self.shared.chmod(0o755)

        self.assertIn(
            "UNSAFE_DIRECTORY_MODE",
            self.publish(self.a, expected=1)
        )

    def test_unsafe_existing_asset_permissions(self):
        target = self.shared / self.old

        target.write_bytes(b"release A")
        target.chmod(0o644)

        self.assertIn(
            "UNSAFE_PUBLISHED_MODE",
            self.publish(self.a, expected=1)
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
