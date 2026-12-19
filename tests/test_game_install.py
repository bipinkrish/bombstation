import io
import lzma
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

from studio.game_install import InstallError, extract, extract_deb_libs, find_builds, pick_sdl_deb, python_minor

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


def make_deb(files: dict[str, bytes], links: dict[str, str]) -> bytes:
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w") as tf:
        for name, data in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))
        for name, target in links.items():
            info = tarfile.TarInfo(name)
            info.type = tarfile.SYMTYPE
            info.linkname = target
            tf.addfile(info)
    payload = lzma.compress(raw.getvalue())

    def member(name: str, body: bytes) -> bytes:
        header = f"{name:<16}{0:<12}{0:<6}{0:<6}{100644:<8}{len(body):<10}`\n".encode()
        return header + body + (b"\n" if len(body) % 2 else b"")

    return b"!<arch>\n" + member("debian-binary", b"2.0\n") + member("data.tar.xz", payload)


class GameInstallTest(unittest.TestCase):
    def test_pick_sdl_deb_prefers_oldest_stable(self):
        listing = '<a href="libsdl3-0_3.4.22+ds2-1_amd64.deb">x</a><a href="libsdl3-0_3.2.10+ds-1_amd64.deb">y</a><a href="libsdl3-0_3.5~git2026+ds-1_amd64.deb">z</a>'
        self.assertEqual(pick_sdl_deb(listing, "amd64"), "libsdl3-0_3.2.10+ds-1_amd64.deb")
        self.assertIsNone(pick_sdl_deb(listing, "arm64"))

    def test_extract_deb_libs_copies_libs_and_resolves_symlinks(self):
        deb = make_deb(
            {"./usr/lib/x/libSDL3.so.0.2.10": b"ELF", "./usr/share/doc/readme": b"no"},
            {"./usr/lib/x/libSDL3.so.0": "libSDL3.so.0.2.10"},
        )
        with tempfile.TemporaryDirectory() as tmp:
            extract_deb_libs(deb, Path(tmp))
            self.assertEqual((Path(tmp) / "libSDL3.so.0.2.10").read_bytes(), b"ELF")
            self.assertEqual((Path(tmp) / "libSDL3.so.0").read_bytes(), b"ELF")
            self.assertFalse((Path(tmp) / "readme").exists())
            with self.assertRaises(InstallError):
                extract_deb_libs(b"nope", Path(tmp))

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
