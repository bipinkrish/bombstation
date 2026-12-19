"""
studio/game_assets.py — Read map art from a BombSquad install the player already has.

BombStation never ships the game's art. This module only reads files on the
player's own machine, and only to show them a preview.

Layout (from the engine's asset-package system):

    <game>/ba_data/manifest.json
        {"asset_package_versions": {"<n>": {"apverid": "a-0.<package>.<ver>",
                                             "flavor_manifests": {"<bucket>": "<hash>"}}}}
    <root>/assets/<hash[:2]>/<hash[2:]>        content-addressed blobs
        flavor manifest: {"e": {"<logical path>": {"<part>": {"h": "<hash>", "s": <size>}}}}
        mesh blobs are plain .bob files

Blob roots are the game's own ba_data and, for packages the game downloads on
first use, its cache folder.
"""

from __future__ import annotations

import json
import os
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from studio.asset_parser import AssetParseError, parse_bob

MAP_PACKAGE = "baclassicmapassets"

# (id, label, mesh names, texture name): names from the engine's classic map assets.
MAPS: list[tuple[str, str, tuple[str, ...], str]] = [
    ("the_pad", "The Pad", ("the_pad_level", "the_pad_level_bottom"), "the_pad_level_color"),
    ("courtyard", "Courtyard", ("courtyard_level", "courtyard_level_bottom"), "courtyard_level_color"),
    ("crag_castle", "Crag Castle", ("crag_castle_level", "crag_castle_level_bottom"), "crag_castle_level_color"),
    ("rampage", "Rampage", ("rampage_level", "rampage_level_bottom"), "rampage_level_color"),
    ("step_right_up", "Step Right Up", ("step_right_up_level", "step_right_up_level_bottom"), "step_right_up_level_color"),
    ("roundabout", "Roundabout", ("roundabout_level", "roundabout_level_bottom"), "roundabout_level_color"),
    ("zig_zag", "Zig Zag", ("zig_zag_level", "zig_zag_level_bottom"), "zig_zag_level_color"),
    ("tower_d", "Tower D", ("tower_dlevel", "tower_dlevel_bottom"), "tower_dlevel_color"),
    ("monkey_face", "Monkey Face", ("monkey_face_level", "monkey_face_level_bottom"), "monkey_face_level_color"),
    ("tip_top", "Tip Top", ("tip_top_level", "tip_top_level_bottom"), "tip_top_level_color"),
]

MAX_BLOB_BYTES = 64 * 1024 * 1024


class GameAssetError(Exception):
    """The game folder or one of its assets can't be used."""


def default_game_dirs() -> list[Path]:
    """Places a BombSquad install commonly lives."""
    home = Path.home()
    if sys.platform == "darwin":
        return [
            Path("/Applications/BombSquad.app/Contents/Resources"),
            home / "Applications" / "BombSquad.app" / "Contents" / "Resources",
        ]
    if sys.platform.startswith("win"):
        pf = [os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")]
        return [Path(p) / "Steam" / "steamapps" / "common" / "BombSquad" for p in pf if p]
    return [
        home / ".steam" / "steam" / "steamapps" / "common" / "BombSquad",
        home / ".local" / "share" / "Steam" / "steamapps" / "common" / "BombSquad",
        home / "BombSquad",
        home / "Games" / "BombSquad",
        Path("/opt/BombSquad"),
    ]


def default_cache_roots() -> list[Path]:
    """Likely places the game keeps downloaded assets (each holds an assets/ folder)."""
    home = Path.home()
    roots = [
        home / ".bombsquad" / "cache",
        home / ".cache" / "ballisticakit",
        home / ".cache" / "bombsquad",
        home / "Library" / "Caches" / "BallisticaKit",
        home / "Library" / "Caches" / "BombSquad",
    ]
    local = os.environ.get("LOCALAPPDATA")
    if local:
        roots += [Path(local) / "BallisticaKit" / "cache", Path(local) / "BombSquad" / "cache"]
    return roots


def detect_game_dir() -> Path | None:
    for candidate in default_game_dirs():
        if resolve_data_dir(candidate) is not None:
            return candidate
    return None


def resolve_data_dir(path: Path) -> Path | None:
    """Accept either the install folder or its ba_data folder."""
    for candidate in (path / "ba_data", path):
        if (candidate / "manifest.json").is_file():
            return candidate
    return None


@dataclass
class MapInfo:
    id: str
    label: str
    meshes: list[str]
    texture: str


class GameAssets:
    def __init__(self, game_dir: Path, cache_roots: list[Path] | None = None) -> None:
        data = resolve_data_dir(game_dir.expanduser())
        if data is None:
            raise GameAssetError("No ba_data/manifest.json in that folder")
        self.data_dir = data
        roots = [data / "assets"]
        for cache in cache_roots if cache_roots is not None else default_cache_roots():
            roots.append(cache / "assets")
        self.blob_roots = [r for r in roots if r.is_dir()]
        try:
            self._manifest: dict[str, Any] = json.loads((data / "manifest.json").read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise GameAssetError(f"Can't read manifest.json: {exc}") from exc
        self._flavor_cache: dict[str, dict[str, Any]] = {}

    # --- Blobs ---------------------------------------------------------------

    def read_blob(self, digest: str) -> bytes | None:
        if len(digest) < 3 or not all(c in "0123456789abcdef" for c in digest):
            return None
        for root in self.blob_roots:
            path = root / digest[:2] / digest[2:]
            try:
                if path.stat().st_size > MAX_BLOB_BYTES:
                    continue
                return path.read_bytes()
            except OSError:
                continue
        return None

    # --- Packages --------------------------------------------------------------

    def _package_buckets(self, package: str) -> dict[str, str]:
        versions = self._manifest.get("asset_package_versions", {})
        if not isinstance(versions, dict):
            return {}
        for entry in versions.values():
            if isinstance(entry, dict) and package in str(entry.get("apverid", "")):
                buckets = entry.get("flavor_manifests", {})
                return buckets if isinstance(buckets, dict) else {}
        return {}

    def _flavor(self, digest: str) -> dict[str, Any]:
        cached = self._flavor_cache.get(digest)
        if cached is not None:
            return cached
        blob = self.read_blob(digest)
        if blob is None:
            return {}
        try:
            entries = json.loads(blob).get("e", {})
        except (ValueError, AttributeError):
            entries = {}
        self._flavor_cache[digest] = entries if isinstance(entries, dict) else {}
        return self._flavor_cache[digest]

    def _entries(self, package: str, head: str) -> list[dict[str, Any]]:
        """Flavor manifests for an asset type, preferring desktop flavors."""
        buckets = self._package_buckets(package)
        names = sorted((n for n in buckets if n.startswith(head + "/")), key=lambda n: ("desktop" not in n, n))
        return [self._flavor(str(buckets[n])) for n in names]

    def find_blob(self, package: str, head: str, name: str) -> bytes | None:
        for entries in self._entries(package, head):
            parts = entries.get(f"{head}/{name}")
            if not isinstance(parts, dict):
                continue
            for part in parts.values():
                digest = part.get("h") if isinstance(part, dict) else None
                data = self.read_blob(digest) if isinstance(digest, str) else None
                if data is not None:
                    return data
        return None

    # --- Maps --------------------------------------------------------------------

    def available_maps(self) -> list[MapInfo]:
        maps = []
        for map_id, label, meshes, texture in MAPS:
            if all(self.find_blob(MAP_PACKAGE, "meshes", m) is not None for m in meshes):
                maps.append(MapInfo(map_id, label, list(meshes), texture))
        return maps

    def map_mesh(self, map_id: str) -> dict[str, Any]:
        """All meshes of a map merged into one set of arrays."""
        spec = next((m for m in MAPS if m[0] == map_id), None)
        if spec is None:
            raise GameAssetError("Unknown map")
        positions: list[float] = []
        normals: list[float] = []
        uvs: list[float] = []
        indices: list[int] = []
        for mesh in spec[2]:
            blob = self.find_blob(MAP_PACKAGE, "meshes", mesh)
            if blob is None:
                raise GameAssetError(f"{mesh} isn't in the game folder or cache")
            try:
                parsed = parse_bob(blob)
            except AssetParseError as exc:
                raise GameAssetError(f"{mesh}: {exc}") from exc
            base = len(positions) // 3
            positions += parsed["positions"]
            normals += parsed["normals"]
            uvs += parsed["uvs"]
            indices += [i + base for i in parsed["indices"]]
        return {"positions": positions, "normals": normals, "uvs": uvs, "indices": indices}

    def map_texture(self, map_id: str) -> bytes | None:
        spec = next((m for m in MAPS if m[0] == map_id), None)
        return self.find_blob(MAP_PACKAGE, "textures", spec[3]) if spec else None

    def status(self) -> dict[str, Any]:
        maps = self.available_maps()
        return {
            "found": True,
            "directory": str(self.data_dir.parent),
            "maps": [{"id": m.id, "label": m.label} for m in maps],
            "cache_searched": [str(r.parent) for r in self.blob_roots[1:]],
        }
