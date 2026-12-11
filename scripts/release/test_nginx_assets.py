#!/usr/bin/env python3

import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request

from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]

PUBLISHER = ROOT / "scripts/release/publish-assets.py"

CONFIG = ROOT / "infra/nginx/evakuaksi.runtime.conf"

NGINX = "/usr/sbin/nginx"

PORT = 8281

PRODUCTION_RUNTIME = (
    "/home/evakuaksi/runtime/evakuaksi"
)


def publish(source, destination):
    result = subprocess.run(
        [
            sys.executable,
            str(PUBLISHER),
            "--source", str(source),
            "--destination", str(destination),
        ],
        capture_output=True,
        text=True,
        timeout=15,
    )

    if result.returncode != 0:
        raise RuntimeError(
            result.stdout + result.stderr
        )


class CandidateNginxTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        os.umask(0o077)

        cls.temp = tempfile.TemporaryDirectory(
            prefix="evakuaksi-exact-nginx-"
        )

        cls.addClassCleanup(cls.temp.cleanup)

        cls.root = Path(cls.temp.name)

        cls.web = cls.root / "web"
        cls.releases = cls.web / "releases"
        cls.shared = cls.web / "shared-assets"

        cls.a = cls.releases / "release-a"
        cls.b = cls.releases / "release-b"

        cls.current = cls.web / "current"

        for directory in (
            cls.web,
            cls.releases,
            cls.shared,
            cls.a,
            cls.b,
            cls.a / "assets",
            cls.b / "assets",
            cls.root / "nginx-runtime",
        ):
            directory.mkdir(mode=0o700)

        cls.old = "index-AAAAAAAA.js"
        cls.new = "index-BBBBBBBB.js"
        cls.css = "style-CCCCCCCC.css"

        cls.old_bytes = b"console.log('release A');"
        cls.new_bytes = b"console.log('release B');"
        cls.css_bytes = b"body { color: black; }"

        for release, label, name, data in (
            (
                cls.a, "A",
                cls.old, cls.old_bytes
            ),
            (
                cls.b, "B",
                cls.new, cls.new_bytes
            ),
        ):
            (release / "index.html").write_text(
                f"<!DOCTYPE html><title>Release {label}</title>"
            )

            (release / "sw.js").write_text(
                f"// synthetic worker {label}"
            )

            (release / "manifest.webmanifest").write_text(
                '{"name":"Synthetic"}'
            )

            (release / "assets" / name).write_bytes(
                data
            )

            (release / "assets" / cls.css).write_bytes(
                cls.css_bytes
            )

        publish(cls.a / "assets", cls.shared)

        cls.current.symlink_to("releases/release-a")

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", PORT))

        source = CONFIG.read_text()

        # Change environment-specific paths only.
        replacements = {
            PRODUCTION_RUNTIME: str(cls.root),

            "/run/evakuaksi-nginx":
                str(cls.root / "nginx-runtime"),

            "127.0.0.1:8280":
                f"127.0.0.1:{PORT}",

            # No connection to the production backend.
            "proxy_pass http://127.0.0.1:3200;":
                "return 503;",

            "error_log /dev/null crit;":
                f"error_log {cls.root}/error.log notice;",
        }

        for old, new in replacements.items():
            if old not in source:
                raise RuntimeError(
                    f"Unexpected config baseline: {old}"
                )

            source = source.replace(old, new)

        assert PRODUCTION_RUNTIME not in source
        assert "127.0.0.1:3200" not in source
        assert "127.0.0.1:8280" not in source

        cls.config = cls.root / "nginx.conf"

        cls.config.write_text(source)

        subprocess.run(
            [
                NGINX,
                "-t",
                "-c", str(cls.config)
            ],
            check=True,
            timeout=10
        )

        cls.process = subprocess.Popen(
            [
                NGINX,
                "-c", str(cls.config),
                "-g", "daemon off;"
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )

        cls.addClassCleanup(cls.stop_nginx)

        for attempt in range(30):
            if cls.process.poll() is not None:
                raise RuntimeError(
                    "Isolated Nginx exited"
                )

            try:
                status, body, headers = cls.request("/")

                if status == 200:
                    return

            except (OSError, urllib.error.URLError):
                pass

            time.sleep(0.2)

        raise RuntimeError(
            "Isolated Nginx readiness failed"
        )

    @classmethod
    def stop_nginx(cls):
        if cls.process.poll() is None:
            cls.process.terminate()

            try:
                cls.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                cls.process.kill()
                cls.process.wait(timeout=5)

    @classmethod
    def request(cls, path):
        opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({})
        )

        url = f"http://127.0.0.1:{PORT}{path}"

        try:
            with opener.open(url, timeout=3) as response:
                return (
                    response.status,
                    response.read(),
                    response.headers
                )

        except urllib.error.HTTPError as error:
            return (
                error.code,
                error.read(),
                error.headers
            )

    def activate(self, release):
        pending = self.web / ".current-next"

        pending.symlink_to(f"releases/{release}")

        os.replace(pending, self.current)

    def assert_asset(self, name, expected):
        status, body, headers = self.request(
            "/assets/" + name
        )

        self.assertEqual(status, 200)
        self.assertEqual(body, expected)

        self.assertIn(
            "immutable",
            headers.get("Cache-Control", "")
        )

    def assert_missing(self, path):
        status, body, headers = self.request(path)

        self.assertEqual(status, 404)

        self.assertIn(
            "no-store",
            headers.get("Cache-Control", "")
        )

        self.assertNotIn(
            "immutable",
            headers.get("Cache-Control", "")
        )

    def test_01_initial_release(self):
        status, body, headers = self.request("/")

        self.assertEqual(status, 200)
        self.assertIn(b"Release A", body)

        self.assert_asset(self.old, self.old_bytes)

    def test_02_missing_hashed_asset(self):
        self.assert_missing(
            "/assets/missing-ZZZZZZZZ.js"
        )

    def test_03_unpublished_asset(self):
        self.assert_missing(
            "/assets/" + self.new
        )

    def test_04_unhashed_filename(self):
        target = self.shared / "plain.js"

        target.write_bytes(b"must not be served")

        self.assert_missing("/assets/plain.js")

    def test_05_temporary_filename(self):
        target = self.shared / ".asset-synthetic"

        target.write_bytes(b"must not be served")

        self.assert_missing(
            "/assets/.asset-synthetic"
        )

    def test_06_directory_request(self):
        self.assert_missing("/assets/")

    def test_07_nested_asset_request(self):
        self.assert_missing(
            "/assets/nested/index-AAAAAAAA.js"
        )

    def test_08_symlink_protection(self):
        target = self.shared / "link-DDDDDDDD.js"

        target.symlink_to(self.shared / self.old)

        status, body, headers = self.request(
            "/assets/" + target.name
        )

        self.assertIn(status, (403, 404))

        self.assertNotIn(self.old_bytes, body)

        self.assertNotIn(
            "immutable",
            headers.get("Cache-Control", "")
        )

        target.unlink()

    def test_09_publish_before_activation(self):
        publish(self.b / "assets", self.shared)

        self.assert_asset(self.new, self.new_bytes)

        status, body, headers = self.request("/")

        self.assertEqual(status, 200)
        self.assertIn(b"Release A", body)

    def test_10_atomic_upgrade(self):
        self.activate("release-b")

        status, body, headers = self.request("/")

        self.assertEqual(status, 200)
        self.assertIn(b"Release B", body)

        self.assert_asset(self.old, self.old_bytes)
        self.assert_asset(self.new, self.new_bytes)
        self.assert_asset(self.css, self.css_bytes)

    def test_11_service_worker_headers(self):
        status, body, headers = self.request("/sw.js")

        self.assertEqual(status, 200)
        self.assertEqual(body, b"// synthetic worker B")

        self.assertIn(
            "no-store",
            headers.get("Cache-Control", "")
        )

    def test_12_spa_route(self):
        status, body, headers = self.request(
            "/kartu-darurat"
        )

        self.assertEqual(status, 200)
        self.assertIn(b"Release B", body)

    def test_13_api_isolation(self):
        status, body, headers = self.request(
            "/api/health"
        )

        self.assertEqual(status, 503)

    def test_14_atomic_rollback(self):
        self.activate("release-a")

        status, body, headers = self.request("/")

        self.assertEqual(status, 200)
        self.assertIn(b"Release A", body)

        self.assert_asset(self.old, self.old_bytes)
        self.assert_asset(self.new, self.new_bytes)

        self.assertIsNone(self.process.poll())

    def test_15_rollback_worker_selection(self):
        status, body, headers = self.request("/sw.js")

        self.assertEqual(status, 200)
        self.assertEqual(body, b"// synthetic worker A")


if __name__ == "__main__":
    unittest.main(verbosity=2)
