"""
studio/game_assets.py — Read map art from a BombSquad install the player already has.

BombStation never ships the game's art. This module only reads files on the
player's own machine, and only to show them a preview.

The game stores assets as content-addressed blobs:

    <root>/assets/<hash[:2]>/<hash[2:]>

Some blobs are small JSON "flavor manifests" listing assets:

    {"e": {"meshes/<name>": {"<part>": {"h": "<blob hash>", "s": <size>}}}}

A mesh part is a plain .bob file. Roots searched are the game's own ba_data
and its cache folders (the game downloads map art there the first time it runs).
"""

from __future__ import annotations

import ast
import base64
import json
import os
import re
import sys
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from studio.asset_parser import AssetParseError, parse_bob

MAX_BLOB_BYTES = 64 * 1024 * 1024
MAX_MANIFEST_BYTES = 4 * 1024 * 1024
HEX = re.compile(r"^[0-9a-f]{8,}$")
MANIFEST_HEAD = re.compile(rb'\{\s*"e"\s*:')
WORKSPACE_ROOT = Path(__file__).resolve().parent.parent


# Props the editor can draw with the game's own art: name -> (mesh, texture).
PROPS: dict[str, tuple[str, str]] = {
    "tnt": ("tnt", "tnt"),
    "powerup": ("powerup", "powerup_bomb"),
    "powerup:ice_bombs": ("powerup", "powerup_ice_bombs"),
    "powerup:punch": ("powerup", "powerup_punch"),
    "powerup:impact_bombs": ("powerup", "powerup_impact_bombs"),
    "powerup:land_mines": ("powerup", "powerup_land_mines"),
    "powerup:sticky_bombs": ("powerup", "powerup_sticky_bombs"),
    "powerup:shield": ("powerup", "powerup_shield"),
    "powerup:health": ("powerup", "powerup_health"),
    "powerup:curse": ("powerup", "powerup_curse"),
}


CHARACTER_PARTS = ("head", "torso", "pelvis", "upper_arm", "fore_arm", "hand", "upper_leg", "lower_leg", "toes")
DEFAULT_CHARACTER = "neo_spaz"


MAX_PIECES_PER_MAP = 6
MIN_PIECE_TRIANGLES = 16


class GameAssetError(Exception):
    """The game folder or one of its assets can't be used."""


def default_game_dirs() -> list[Path]:
    """Places a BombSquad install commonly lives, BombStation's own install first."""
    home = Path.home()
    own = [WORKSPACE_ROOT / "bin" / "game", WORKSPACE_ROOT / "bin" / "bombsquad"]
    if sys.platform == "darwin":
        return own + [
            Path("/Applications/BombSquad.app/Contents/Resources"),
            home / "Applications" / "BombSquad.app" / "Contents" / "Resources",
        ]
    if sys.platform.startswith("win"):
        pf = [os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")]
        return own + [Path(p) / "Steam" / "steamapps" / "common" / "BombSquad" for p in pf if p]
    return own + [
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
        WORKSPACE_ROOT / "bin" / "bombsquad" / "dist" / "ba_root" / "cache",
        home / "Library" / "Application Support" / "BombSquad" / "cache",
        home / "Library" / "Caches" / "BombSquad",
    ]
    local = os.environ.get("LOCALAPPDATA")
    if local:
        roots += [Path(local) / "BombSquad" / "cache"]
    return roots


def resolve_data_dir(path: Path) -> Path | None:
    """Accept the install folder, a server folder or the ba_data folder itself."""
    for candidate in (path / "ba_data", path / "dist" / "ba_data", path):
        if (candidate / "manifest.json").is_file():
            return candidate
    return None


def detect_game_dir() -> Path | None:
    for candidate in default_game_dirs():
        if resolve_data_dir(candidate) is not None:
            return candidate
    return None


def label_of(name: str) -> str:
    return re.sub(r"_level$", "", name).replace("_", " ").title()


def _read_points(path: Path) -> dict[str, tuple[float, ...]]:
    """The named points (spawns, flags, powerups) in one of the game's generated mapdata files."""

    def value(node: ast.AST) -> tuple[float, ...]:
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
            return value(node.left) + value(node.right)
        result = ast.literal_eval(node)
        return tuple(float(v) for v in result)

    points: dict[str, tuple[float, ...]] = {}
    for node in ast.parse(path.read_text(encoding="utf-8")).body:
        if not (isinstance(node, ast.Assign) and len(node.targets) == 1):
            continue
        target = node.targets[0]
        if isinstance(target, ast.Subscript) and isinstance(target.value, ast.Name) and target.value.id == "points":
            try:
                points[ast.literal_eval(target.slice)] = value(node.value)
            except (ValueError, TypeError, SyntaxError):
                continue
    return points


def _split_mesh(mesh: dict[str, Any]) -> list[dict[str, Any]]:
    """Connected chunks of a mesh, largest first, each recentred with its base at y = 0."""
    positions: list[float] = mesh["positions"]
    indices: list[int] = mesh["indices"]
    count = len(positions) // 3
    weld: dict[tuple[int, int, int], int] = {}
    group = [0] * count
    for i in range(count):
        key = (round(positions[3 * i] * 500), round(positions[3 * i + 1] * 500), round(positions[3 * i + 2] * 500))
        group[i] = weld.setdefault(key, len(weld))
    parent = list(range(len(weld)))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for t in range(0, len(indices), 3):
        root = find(group[indices[t]])
        parent[find(group[indices[t + 1]])] = root
        parent[find(group[indices[t + 2]])] = root
    triangles: dict[int, list[int]] = defaultdict(list)
    for t in range(0, len(indices), 3):
        triangles[find(group[indices[t]])].append(t)

    chunks = []
    for tris in triangles.values():
        if len(tris) < MIN_PIECE_TRIANGLES:
            continue
        remap: dict[int, int] = {}
        for t in tris:
            for k in range(3):
                remap.setdefault(indices[t + k], len(remap))
        lows = [min(positions[3 * v + a] for v in remap) for a in range(3)]
        highs = [max(positions[3 * v + a] for v in remap) for a in range(3)]
        offset = ((lows[0] + highs[0]) / 2, lows[1], (lows[2] + highs[2]) / 2)
        out_pos: list[float] = []
        out_norm: list[float] = []
        out_uv: list[float] = []
        for v in remap:
            out_pos += [round(positions[3 * v + a] - offset[a], 4) for a in range(3)]
            out_norm += mesh["normals"][3 * v : 3 * v + 3]
            out_uv += mesh["uvs"][2 * v : 2 * v + 2]
        chunks.append(
            {
                "offset": [round(v, 4) for v in offset],
                "size": [round(highs[a] - lows[a], 4) for a in range(3)],
                "positions": out_pos,
                "normals": out_norm,
                "uvs": out_uv,
                "indices": [remap[indices[t + k]] for t in tris for k in range(3)],
                "_triangles": len(tris),
            }
        )
    chunks.sort(key=lambda c: (-c["_triangles"], [-v for v in c["size"]]))
    for chunk in chunks:
        del chunk["_triangles"]
    return chunks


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
        self._index: dict[str, dict[str, str]] | None = None
        self._pieces: list[dict[str, Any]] | None = None

    # --- Blobs ---------------------------------------------------------------

    def read_blob(self, digest: str) -> bytes | None:
        if not HEX.match(digest):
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

    def _has_blob(self, digest: str) -> bool:
        return HEX.match(digest) is not None and any((r / digest[:2] / digest[2:]).is_file() for r in self.blob_roots)

    # --- Index -----------------------------------------------------------------

    def _build_index(self) -> dict[str, dict[str, str]]:
        """Every asset name that has a blob on disk -> {part name: blob hash}."""
        index: dict[str, dict[str, str]] = {}
        for root in self.blob_roots:
            for shard in root.iterdir():
                if not shard.is_dir():
                    continue
                for blob in shard.iterdir():
                    try:
                        if blob.stat().st_size > MAX_MANIFEST_BYTES:
                            continue
                        with blob.open("rb") as f:
                            if not MANIFEST_HEAD.match(f.read(24)):
                                continue
                        entries = json.loads(blob.read_bytes()).get("e", {})
                    except (OSError, ValueError, AttributeError):
                        continue
                    if not isinstance(entries, dict):
                        continue
                    for name, parts in entries.items():
                        if not isinstance(parts, dict):
                            continue
                        for part, info in parts.items():
                            digest = info.get("h") if isinstance(info, dict) else None
                            if isinstance(digest, str) and self._has_blob(digest):
                                index.setdefault(name, {})[part] = digest
        return index

    @property
    def index(self) -> dict[str, dict[str, str]]:
        if self._index is None:
            self._index = self._build_index()
        return self._index

    def find_blob(self, name: str) -> bytes | None:
        parts = self.index.get(name)
        if not parts:
            return None
        for digest in parts.values():
            data = self.read_blob(digest)
            if data is not None:
                return data
        return None

    # --- Maps --------------------------------------------------------------------

    def available_maps(self) -> list[MapInfo]:
        """Maps whose top mesh is on disk; the color texture is optional."""
        maps = []
        for name in sorted(self.index):
            if not (name.startswith("meshes/") and name.endswith("_level")):
                continue
            base = name.removeprefix("meshes/")
            texture = f"textures/{base}_color"
            meshes = [base] + ([f"{base}_bottom"] if f"meshes/{base}_bottom" in self.index else [])
            maps.append(MapInfo(base, label_of(base), meshes, texture.removeprefix("textures/")))
        return maps

    def _map(self, map_id: str) -> MapInfo:
        for info in self.available_maps():
            if info.id == map_id:
                return info
        raise GameAssetError("That map isn't in the game folder or cache")

    def map_mesh(self, map_id: str) -> dict[str, Any]:
        """All meshes of a map merged into one set of arrays."""
        info = self._map(map_id)
        positions: list[float] = []
        normals: list[float] = []
        uvs: list[float] = []
        indices: list[int] = []
        for mesh in info.meshes:
            blob = self.find_blob(f"meshes/{mesh}")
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
        try:
            info = self._map(map_id)
        except GameAssetError:
            return None
        return self.find_blob(f"textures/{info.texture}")

    def pieces(self) -> list[dict[str, Any]]:
        """Separate solid chunks (platforms, pillars) of each map's top mesh.

        Each is recentred (footprint centred on x/z, base at y = 0), so a level can place it
        anywhere. Ids are stable for a given game version: `<map>:<n>`, largest first.
        """
        if self._pieces is not None:
            return self._pieces
        found: list[dict[str, Any]] = []
        for info in self.available_maps():
            if f"textures/{info.texture}" not in self.index:
                continue
            blob = self.find_blob(f"meshes/{info.id}")
            if blob is None:
                continue
            try:
                mesh = parse_bob(blob)
            except AssetParseError:
                continue
            chunks = _split_mesh(mesh)
            for n, chunk in enumerate(chunks[:MAX_PIECES_PER_MAP]):
                width, height, depth = chunk["size"]
                if n == 0:
                    shape = "Platform"
                elif height > 1.4 * max(width, depth):
                    shape = "Pillar"
                else:
                    shape = "Block"
                label = info.label if n == 0 else f"{info.label} {shape}"
                category = "platform" if n == 0 else shape.lower()
                found.append(
                    {"id": f"{info.id}:{n}", "label": label, "category": category, "atlas": info.texture, **chunk}
                )
        counts: dict[str, int] = defaultdict(int)
        for piece in found:
            counts[piece["label"]] += 1
        seen: dict[str, int] = defaultdict(int)
        for piece in found:
            if counts[piece["label"]] > 1:
                seen[piece["label"]] += 1
                piece["label"] = f"{piece['label']} {seen[piece['label']]}"
        self._pieces = found
        return found

    def _mapdata_path(self, map_id: str) -> Path:
        return self.data_dir / "python" / "bascenev1lib" / "mapdata" / f"{map_id.removesuffix('_level')}.py"

    def start_level(self, map_id: str) -> dict[str, Any]:
        """A level that rebuilds one of the game's maps from its own pieces and spawn points."""
        from studio.level_export import MARKER_LIFT

        info = self._map(map_id)
        mapdata = self._mapdata_path(info.id)
        pieces = [p for p in self.pieces() if p["id"].startswith(f"{info.id}:")]
        if not pieces or not mapdata.is_file():
            raise GameAssetError("That map can't be used as a starting point")
        points = _read_points(mapdata)

        blocks = [
            {
                "kind": "piece",
                "piece": p["id"],
                "x": p["offset"][0],
                "y": p["offset"][1],
                "z": p["offset"][2],
                "w": p["size"][0],
                "h": p["size"][1],
                "d": p["size"][2],
                "mat": 0,
                "dir": "-z",
            }
            for p in pieces
        ]
        markers: list[dict[str, Any]] = []

        def add(kind: str, team: str | None, key: str) -> None:
            point = points.get(key)
            if point:
                markers.append(
                    {"kind": kind, "team": team, "x": round(point[0], 3), "y": round(point[1] - MARKER_LIFT[kind], 3), "z": round(point[2], 3)}
                )

        add("spawn", "blue", "spawn1")
        add("spawn", "red", "spawn2")
        team_spawns = [(m["x"], m["z"]) for m in markers]
        numbered = lambda prefix: sorted((k for k in points if re.fullmatch(prefix + r"\d+", k)), key=lambda k: int(k[len(prefix):]))  # noqa: E731
        for key in numbered("ffa_spawn"):
            if all(abs(points[key][0] - x) + abs(points[key][2] - z) > 0.5 for x, z in team_spawns):
                add("spawn", None, key)
        add("flag", "blue", "flag1")
        add("flag", "red", "flag2")
        for key in numbered("powerup_spawn"):
            add("powerup", None, key)
            markers[-1]["power"] = "cycle"
        for key in numbered("tnt"):
            add("tnt", None, key)
        both_flags = "flag1" in points and "flag2" in points
        return {"name": info.label, "theme": "day", "mode": "ctf" if both_flags else "ffa", "blocks": blocks, "markers": markers}

    def piece(self, piece_id: str) -> dict[str, Any] | None:
        return next((p for p in self.pieces() if p["id"] == piece_id), None)

    def props(self) -> dict[str, Any]:
        """Meshes and textures for the props that are on disk."""
        found: dict[str, Any] = {}
        for name, (mesh, texture) in PROPS.items():
            blob = self.find_blob(f"meshes/{mesh}")
            if blob is None:
                continue
            try:
                parsed = parse_bob(blob)
            except AssetParseError:
                continue
            tex = self.find_blob(f"textures/{texture}")
            found[name] = {
                "mesh": {k: parsed[k] for k in ("positions", "normals", "uvs", "indices")},
                "texture": base64.b64encode(tex).decode("ascii") if tex else None,
            }
        return found

    def characters(self) -> list[str]:
        """Characters with every body part on disk (named by their art prefix, e.g. neo_spaz)."""
        names = []
        for name in sorted(self.index):
            if name.startswith("meshes/") and name.endswith("_torso"):
                prefix = name.removeprefix("meshes/").removesuffix("_torso")
                if all(f"meshes/{prefix}_{part}" in self.index for part in CHARACTER_PARTS):
                    names.append(prefix)
        return names

    def character(self, name: str) -> dict[str, Any]:
        """Part meshes plus the color and team-tint textures of one character."""
        if name not in self.characters():
            raise GameAssetError("That character isn't in the game folder or cache")
        parts: dict[str, Any] = {}
        for part in CHARACTER_PARTS:
            blob = self.find_blob(f"meshes/{name}_{part}")
            if blob is None:
                raise GameAssetError(f"{name}_{part} isn't in the game folder or cache")
            try:
                parsed = parse_bob(blob)
            except AssetParseError as exc:
                raise GameAssetError(f"{name}_{part}: {exc}") from exc
            parts[part] = {k: parsed[k] for k in ("positions", "normals", "uvs", "indices")}
        encoded: dict[str, str | None] = {}
        for key, texture in (("texture", f"textures/{name}_color"), ("mask", f"textures/{name}_color_mask")):
            blob = self.find_blob(texture)
            encoded[key] = base64.b64encode(blob).decode("ascii") if blob else None
        return {"parts": parts, **encoded}

    def status(self) -> dict[str, Any]:
        return {
            "found": True,
            "directory": str(self.data_dir.parent),
            "maps": [
                {"id": m.id, "label": m.label, "start": (self._mapdata_path(m.id)).is_file()}
                for m in self.available_maps()
            ],
            "characters": self.characters(),
            "cache_searched": [str(r.parent) for r in self.blob_roots[1:]],
        }
