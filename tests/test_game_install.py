import io
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

from studio.game_install import InstallError, extract, find_builds, python_minor

PAGE = """
<tr class="controlrow"><td><a href="https://files.ballistica.net/bombsquad/builds/BombSquad_Linux_x86_64_1.8.11.tar.gz">BombSquad_Linux_x86_64_1.8.11.tar.gz</a></td><td>16M</td><td><div class="small">{g}</div></td></tr>
<tr class="controlrow"><td><a href="https://files.ballistica.net/bombsquad/builds/BombSquad_Server_Linux_x86_64_1.8.11.tar.gz">BombSquad_Server_Linux_x86_64_1.8.11.tar.gz</a></td><td>7M</td><td><div class="small">{s}</div></td></tr>
<tr class="controlrow"><td><a href="https://files.ballistica.net/bombsquad/builds/BombSquad_Server_Mac_Arm64_1.8.11.tar.gz">BombSquad_Server_Mac_Arm64_1.8.11.tar.gz</a></td><td>6M</td></tr>
""".format(g="a" * 64, s="b" * 64)


def make_tar(path: Path, members: dict[str, bytes]) -> None:
    with tarfile.open(path, "w:gz") as tf:
        for name, data in members.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))


class GameInstallTest(unittest.TestCase):
    def test_find_builds_picks_matching_prefix_and_checksum(self):
        builds = find_builds(PAGE, {"server": "BombSquad_Server_Linux_x86_64_", "game": "BombSquad_Linux_x86_64_"})
        self.assertEqual(builds["server"].sha256, "b" * 64)
        self.assertEqual(builds["game"].name, "BombSquad_Linux_x86_64_1.8.11.tar.gz")
        self.assertNotIn("Mac", builds["server"].name)

    def test_find_builds_skips_missing_game(self):
        builds = find_builds(PAGE, {"server": "BombSquad_Server_Mac_Arm64_", "game": None})
        self.assertEqual(list(builds), ["server"])
        self.assertIsNone(builds["server"].sha256)

    def test_python_minor_reads_shebang(self):
        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "server"
            script.write_text("#!/usr/bin/env -S python3.14 -OB\nprint()\n")
            self.assertEqual(python_minor(script), "3.14")
            self.assertIsNone(python_minor(Path(tmp) / "missing"))

    def test_extract_flattens_single_wrapping_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "a.tar.gz"
            make_tar(archive, {"Build_1.0/run": b"x", "Build_1.0/data/f": b"y"})
            dest = Path(tmp) / "out"
            extract(archive, dest)
            self.assertEqual((dest / "run").read_bytes(), b"x")
            self.assertEqual((dest / "data" / "f").read_bytes(), b"y")

    def test_extract_replaces_existing_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "out"
            dest.mkdir()
            (dest / "old").write_text("old")
            archive = Path(tmp) / "a.zip"
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr("one.txt", "1")
                zf.writestr("two.txt", "2")
            extract(archive, dest)
            self.assertFalse((dest / "old").exists())
            self.assertTrue((dest / "two.txt").exists())

    def test_extract_rejects_path_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "bad.zip"
            with zipfile.ZipFile(archive, "w") as zf:
                zf.writestr("../evil.txt", "x")
            with self.assertRaises(InstallError):
                extract(archive, Path(tmp) / "out")
            self.assertFalse((Path(tmp) / "evil.txt").exists())


if __name__ == "__main__":
    unittest.main()
