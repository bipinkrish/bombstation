"""
studio/game_install.py — One-click install of the official BombSquad builds.

Everything is downloaded from the official download page onto the player's own
machine; nothing is bundled with BombStation. Layout under ``bin/``:

    bin/bombsquad/   dedicated server build (what the Console starts)
    bin/game/        full game build (what Play starts)
    bin/python/      private Python, only on Linux when the system has no matching libpython
    bin/lib/         libSDL3, only on Linux when the system has none
"""

from __future__ import annotations

import hashlib
import json
import os
import platform
import re
import shutil
import sys
import tarfile
import tempfile
import threading
import urllib.request
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

WORKSPACE_ROOT = Path(__file__).resolve().parent.parent
BIN_DIR = WORKSPACE_ROOT / "bin"
SERVER_DIR = BIN_DIR / "bombsquad"
GAME_DIR = BIN_DIR / "game"
PYTHON_DIR = BIN_DIR / "python"
LIB_DIR = BIN_DIR / "lib"

DOWNLOADS_URL = "https://ballistica.net/downloads"
PYTHON_RELEASES_URL = "https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest"
SDL_POOL_URL = "http://ftp.debian.org/debian/pool/main/libs/libsdl3/"
USER_AGENT = "BombStation"

IS_WIN = sys.platform.startswith("win")
IS_MAC = sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")

Progress = Callable[[float], None]

PYTHON_WEIGHT = 3.0  # download sizes are roughly server 1 : game 2 : python 3
SDL_WEIGHT = 0.5
ART_WEIGHT = 3.0
ART_TIMEOUT = 240.0
ART_ATTEMPTS = 3


class InstallError(Exception):
    """Something the user can act on (offline, unsupported platform, bad download)."""


def server_executable() -> Path:
    return SERVER_DIR / ("bombsquad_server.exe" if IS_WIN else "bombsquad_server")


def game_executable() -> Path | None:
    """The full game's launcher; None where the game can't be installed from an archive (macOS)."""
    if IS_MAC:
        return None
    return GAME_DIR / ("BombSquad.exe" if IS_WIN else "bombsquad")


def game_installed() -> bool:
    exe = game_executable()
    return exe is not None and exe.is_file()


def machine() -> str:
    m = platform.machine().lower()
    return "arm64" if m in ("arm64", "aarch64") else "x86_64"


def build_names() -> dict[str, str | None]:
    """File-name prefixes of the official builds for this machine."""
    arch = machine()
    if IS_WIN:
        return {"server": "BombSquad_Server_Windows_", "game": "BombSquad_Windows_"}
    if IS_MAC:
        return {"server": f"BombSquad_Server_Mac_{'Arm64' if arch == 'arm64' else 'x86_64'}_", "game": None}
    linux = "Arm64" if arch == "arm64" else "x86_64"
    return {"server": f"BombSquad_Server_Linux_{linux}_", "game": f"BombSquad_Linux_{linux}_"}


# --- Discovery ---------------------------------------------------------------------


@dataclass
class Build:
    name: str
    url: str
    sha256: str | None


def _get(url: str, timeout: float = 30) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read()
    except OSError as exc:
        raise InstallError(f"Can't reach {url.split('/')[2]}. Check your internet connection") from exc


def find_builds(html: str, prefixes: dict[str, str | None]) -> dict[str, Build]:
    """Pick the builds with the given name prefixes from the downloads page."""
    found: dict[str, Build] = {}
    for match in re.finditer(r'<a href="(https://files\.ballistica\.net/bombsquad/builds/([^"/]+))">(.*?)</tr>', html, re.S):
        url, name, rest = match.group(1), match.group(2), match.group(3)
        digest = re.search(r"\b([0-9a-f]{64})\b", rest)
        for key, prefix in prefixes.items():
            if prefix and name.startswith(prefix) and name.endswith((".tar.gz", ".zip")) and key not in found:
                found[key] = Build(name, url, digest.group(1) if digest else None)
    return found


def python_minor(server_script: Path) -> str | None:
    """The Python version the server script asks for in its shebang, e.g. '3.14'."""
    try:
        first = server_script.open("r", encoding="utf-8", errors="replace").readline()
    except OSError:
        return None
    match = re.search(r"python(3\.\d+)", first)
    return match.group(1) if match else None


def system_has_libpython(minor: str) -> bool:
    """True when the machine already has the shared Python library the engine links against."""
    if not IS_LINUX:
        return True
    name = f"libpython{minor}.so"
    dirs = ["/usr/lib", "/usr/lib64", "/usr/local/lib", "/lib", "/lib64"]
    dirs += [f"/usr/lib/{machine().replace('arm64', 'aarch64')}-linux-gnu", "/usr/lib/x86_64-linux-gnu"]
    for d in dirs:
        try:
            if any(p.startswith(name) for p in os.listdir(d)):
                return True
        except OSError:
            continue
    return False


def private_python_env() -> dict[str, str]:
    """Environment additions that make the engine use the private Python and libraries, if installed."""
    env: dict[str, str] = {}
    lib_dirs = [d for d in (PYTHON_DIR / "lib", LIB_DIR) if d.is_dir()]
    if (PYTHON_DIR / "bin").is_dir():
        env["PATH"] = f"{PYTHON_DIR / 'bin'}{os.pathsep}{os.environ.get('PATH', '')}"
    if IS_LINUX and lib_dirs:
        old = os.environ.get("LD_LIBRARY_PATH", "")
        paths = [str(d) for d in lib_dirs] + ([old] if old else [])
        env["LD_LIBRARY_PATH"] = os.pathsep.join(paths)
    return env


def system_has_sdl3() -> bool:
    if not IS_LINUX:
        return True
    from ctypes.util import find_library

    if find_library("SDL3"):
        return True
    for d in ("/usr/lib", "/usr/lib64", "/usr/local/lib", "/usr/lib/x86_64-linux-gnu", "/usr/lib/aarch64-linux-gnu"):
        try:
            if any(p.startswith("libSDL3.so.0") for p in os.listdir(d)):
                return True
        except OSError:
            continue
    return False


def pick_sdl_deb(listing: str, arch: str) -> str | None:
    """Oldest stable libsdl3 package in a Debian pool listing (it needs the least recent glibc)."""
    names = set(re.findall(rf"libsdl3-0_([^\"<>/]+)_{arch}\.deb", listing))
    stable = sorted((n for n in names if "~" not in n), key=lambda n: [int(x) for x in re.findall(r"\d+", n.split("+")[0])])
    return f"libsdl3-0_{stable[0]}_{arch}.deb" if stable else None


def extract_deb_libs(deb: bytes, dest: Path) -> None:
    """Copy the shared libraries out of a .deb without needing root or dpkg."""
    import io
    import lzma

    if not deb.startswith(b"!<arch>\n"):
        raise InstallError("Not a valid package")
    pos = 8
    data: bytes | None = None
    while pos + 60 <= len(deb):
        name = deb[pos : pos + 16].decode("ascii", "replace").strip()
        size = int(deb[pos + 48 : pos + 58].decode("ascii").strip())
        if name.startswith("data.tar"):
            if not name.endswith(".xz"):
                raise InstallError("Unsupported package compression")
            data = lzma.decompress(deb[pos + 60 : pos + 60 + size])
            break
        pos += 60 + size + (size % 2)
    if data is None:
        raise InstallError("Package has no files")

    dest.mkdir(parents=True, exist_ok=True)
    links: list[tuple[str, str]] = []
    with tarfile.open(fileobj=io.BytesIO(data)) as tf:
        for member in tf.getmembers():
            base = Path(member.name).name
            if not base.startswith("lib") or ".so" not in base:
                continue
            if member.isfile():
                (dest / base).write_bytes(tf.extractfile(member).read())  # type: ignore[union-attr]
            elif member.issym():
                links.append((base, Path(member.linkname).name))
    # Symlinks (libSDL3.so.0 -> libSDL3.so.0.2.10) become plain copies so no symlink support is needed.
    for name, target in links:
        if (dest / target).is_file():
            (dest / name).write_bytes((dest / target).read_bytes())


# --- Download and extract -----------------------------------------------------------


def download(url: str, dest: Path, expected_sha: str | None, progress: Progress) -> None:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    digest = hashlib.sha256()
    try:
        with urllib.request.urlopen(request, timeout=30) as response, dest.open("wb") as out:
            total = int(response.headers.get("Content-Length") or 0)
            done = 0
            while True:
                chunk = response.read(256 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                digest.update(chunk)
                done += len(chunk)
                if total:
                    progress(min(done / total, 1.0))
    except OSError as exc:
        raise InstallError(f"Download failed: {exc}") from exc
    if expected_sha and digest.hexdigest() != expected_sha.lower():
        raise InstallError("Download is corrupt (checksum mismatch). Try again")
    progress(1.0)


def _safe_target(root: Path, name: str) -> Path:
    target = (root / name).resolve()
    if root.resolve() not in target.parents and target != root.resolve():
        raise InstallError("Archive contains an unsafe path")
    return target


def extract(archive: Path, dest: Path) -> None:
    """Unpack into dest, dropping a single wrapping folder if there is one."""
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        staging = Path(tmp)
        if archive.name.endswith(".zip"):
            with zipfile.ZipFile(archive) as zf:
                for member in zf.namelist():
                    _safe_target(staging, member)
                zf.extractall(staging)
        else:
            with tarfile.open(archive) as tf:
                for member in tf.getmembers():
                    _safe_target(staging, member.name)
                if hasattr(tarfile, "data_filter"):
                    tf.extractall(staging, filter="data")
                else:
                    tf.extractall(staging)
        entries = list(staging.iterdir())
        source = entries[0] if len(entries) == 1 and entries[0].is_dir() else staging
        if dest.exists():
            shutil.rmtree(dest)
        shutil.move(str(source), str(dest))


# --- Job -------------------------------------------------------------------------------


@dataclass
class Step:
    key: str
    label: str
    weight: float


@dataclass
class JobState:
    running: bool = False
    step: str = ""
    percent: float = 0.0
    error: str | None = None
    done: bool = False
    version: str | None = None
    notes: list[str] = field(default_factory=list)


def art_ready() -> bool:
    """True once the game has downloaded at least one map's art."""
    from studio.game_assets import GameAssetError, GameAssets

    try:
        return bool(GameAssets(GAME_DIR).available_maps())
    except GameAssetError:
        return False


class Installer:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._state = JobState()

    def status(self) -> dict[str, Any]:
        with self._lock:
            s = self._state
            job = {
                "running": s.running,
                "step": s.step,
                "percent": round(s.percent),
                "error": s.error,
                "done": s.done,
                "notes": list(s.notes),
            }
        names = build_names()
        return {
            "server_installed": server_executable().is_file(),
            "game_installed": game_installed(),
            "game_available": names["game"] is not None,
            "art_ready": False if s.running else (game_installed() and art_ready()),
            "server_path": str(server_executable()),
            "job": job,
        }

    def start(self) -> bool:
        with self._lock:
            if self._state.running:
                return False
            self._state = JobState(running=True, step="Checking for the latest version")
        threading.Thread(target=self._run, daemon=True).start()
        return True

    def _update(self, **changes: Any) -> None:
        with self._lock:
            for key, value in changes.items():
                setattr(self._state, key, value)

    def _run(self) -> None:
        try:
            self._install()
            self._update(running=False, done=True, percent=100.0, step="")
        except InstallError as exc:
            self._update(running=False, error=str(exc), step="")
        except Exception as exc:  # unexpected: still surface it instead of dying silently
            self._update(running=False, error=f"Install failed: {exc}", step="")

    def _install(self) -> None:
        html = _get(DOWNLOADS_URL).decode("utf-8", errors="replace")
        names = build_names()
        builds = find_builds(html, names)
        if "server" not in builds:
            raise InstallError("No official build found for this computer")

        steps: list[Step] = []
        want_game = names["game"] is not None and "game" in builds and not game_installed()
        want_server = not server_executable().is_file()
        if want_server:
            steps.append(Step("server", "Downloading the server", 1.0))
        if want_game:
            steps.append(Step("game", "Downloading the game", 2.0))
        if names["game"] is None:
            self._update(notes=["On macOS, install the game from ballistica.net, Steam or the App Store"])
        total = sum(s.weight for s in steps) + PYTHON_WEIGHT + SDL_WEIGHT + ART_WEIGHT
        base = 0.0

        def run_step(label: str, weight: float, work: Callable[[Progress], None]) -> None:
            nonlocal base
            self._update(step=label)

            def progress(fraction: float) -> None:
                self._update(percent=100.0 * (base + weight * fraction) / total)

            work(progress)
            base += weight

        BIN_DIR.mkdir(parents=True, exist_ok=True)

        def install_build(key: str, dest: Path) -> Callable[[Progress], None]:
            def work(progress: Progress) -> None:
                build = builds[key]
                with tempfile.TemporaryDirectory(dir=BIN_DIR) as tmp:
                    archive = Path(tmp) / build.name
                    download(build.url, archive, build.sha256, lambda f: progress(f * 0.9))
                    extract(archive, dest)
                progress(1.0)
                self._update(version=re.sub(r"^.*_(\d+(?:\.\d+)+)\..*$", r"\1", build.name))

            return work

        for step in steps:
            dest = SERVER_DIR if step.key == "server" else GAME_DIR
            run_step(step.label, step.weight, install_build(step.key, dest))

        self._ensure_executable()
        run_step("Setting up Python", PYTHON_WEIGHT, self._ensure_python)
        run_step("Setting up graphics", SDL_WEIGHT, self._ensure_sdl)
        run_step("Downloading maps (the game opens briefly)", ART_WEIGHT, self._fetch_art)

    def _ensure_executable(self) -> None:
        if IS_WIN:
            return
        for exe in (server_executable(), game_executable(), SERVER_DIR / "dist" / "bombsquad_headless", GAME_DIR / "bombsquad"):
            if exe and exe.is_file():
                exe.chmod(exe.stat().st_mode | 0o111)

    def _ensure_sdl(self, progress: Progress) -> None:
        if not (IS_LINUX and game_installed()) or system_has_sdl3() or any(LIB_DIR.glob("libSDL3.so*")):
            progress(1.0)
            return
        arch = "arm64" if machine() == "arm64" else "amd64"
        deb = pick_sdl_deb(_get(SDL_POOL_URL).decode("utf-8", errors="replace"), arch)
        if deb is None:
            raise InstallError("Install libSDL3 with your package manager")
        progress(0.3)
        extract_deb_libs(_get(SDL_POOL_URL + deb, timeout=120), LIB_DIR)
        progress(1.0)

    def _fetch_art(self, progress: Progress) -> None:
        """Run the real game until it has downloaded its own assets; it caches them in ~/.bombsquad."""
        exe = game_executable()
        if exe is None or not game_installed() or art_ready():
            progress(1.0)
            return
        if IS_LINUX and not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
            self._update(notes=["Open the game once to download the maps"])
            progress(1.0)
            return
        for attempt in range(ART_ATTEMPTS):
            progress(attempt / ART_ATTEMPTS)
            if self._run_game_until_assets(exe, progress, attempt, ART_ATTEMPTS):
                break
        progress(1.0)
        if not art_ready():
            self._update(notes=["Maps weren't downloaded. Press Play, then try again"])

    def _run_game_until_assets(self, exe: Path, progress: Progress, attempt: int, attempts: int) -> bool:
        import subprocess
        import time

        env = {**os.environ, **private_python_env()}
        process = subprocess.Popen(
            [str(exe)], cwd=str(GAME_DIR), env=env, stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace",
        )
        ok = threading.Event()
        failed = threading.Event()

        def watch() -> None:
            assert process.stdout is not None
            for line in process.stdout:
                if "construct-mode' ok" in line:
                    ok.set()
                elif "Construct-mode asset bring-up failed" in line or "error while loading shared libraries" in line:
                    failed.set()

        threading.Thread(target=watch, daemon=True).start()
        start = time.time()
        try:
            while time.time() - start < ART_TIMEOUT and process.poll() is None:
                if ok.is_set():
                    time.sleep(4)  # let in-flight writes land
                    return True
                if failed.is_set():
                    return False
                progress((attempt + min((time.time() - start) / ART_TIMEOUT, 1.0)) / attempts)
                time.sleep(1)
            return ok.is_set()
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()

    def _ensure_python(self, progress: Progress) -> None:
        if not IS_LINUX:
            progress(1.0)
            return
        minor = python_minor(server_executable())
        if not minor or system_has_libpython(minor) or (PYTHON_DIR / "bin").is_dir():
            progress(1.0)
            return
        release = json.loads(_get(PYTHON_RELEASES_URL))
        arch = "aarch64" if machine() == "arm64" else "x86_64"
        wanted = f"cpython-{minor}."
        asset = next(
            (
                a
                for a in release.get("assets", [])
                if a["name"].startswith(wanted)
                and f"{arch}-unknown-linux-gnu-install_only_stripped.tar.gz" in a["name"]
                and "freethreaded" not in a["name"]
            ),
            None,
        )
        if asset is None:
            raise InstallError(f"Python {minor} is required. Install it with your package manager")
        sha = str(asset.get("digest", "")).removeprefix("sha256:") or None
        with tempfile.TemporaryDirectory(dir=BIN_DIR) as tmp:
            archive = Path(tmp) / asset["name"]
            download(asset["browser_download_url"], archive, sha, lambda f: progress(f * 0.9))
            extract(archive, PYTHON_DIR)
        progress(1.0)


installer = Installer()
