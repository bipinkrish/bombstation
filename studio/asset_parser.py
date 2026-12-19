"""
studio/asset_parser.py — Ballistica .bob and .cob mesh formats

- .bob: display mesh (magic 45623)
    u32 magic, u32 format, u32 vertex_count, u32 tri_count,
    vertices (24 bytes each: f32 xyz, u16 uv, s16 normal, 2 pad bytes),
    indices (u16 for format 1, u32 for format 2),
    optional trailer (ignored here).
- .cob: collision mesh (magic 13466 legacy, 13467 current)
    u32 magic, u32 vertex_count, u32 tri_count,
    f32 positions, u32 indices, and for the legacy magic f32 face normals.

Layouts follow the engine (mesh_asset.cc, collision_mesh_asset.cc).
"""

from __future__ import annotations

import math
import struct
from typing import Any, Iterable, Sequence

BOB_MAGIC = 45623
COB_MAGIC_LEGACY = 13466
COB_MAGIC = 13467

MESH_FORMAT_INDEX8 = 0
MESH_FORMAT_INDEX16 = 1
MESH_FORMAT_INDEX32 = 2

_VERTEX = struct.Struct("<3f2H3h2x")

Vec3 = tuple[float, float, float]
Triangle = tuple[Vec3, Vec3, Vec3]


class AssetParseError(Exception):
    """Raised when parsing .bob or .cob binary fails."""


def parse_bob(data: bytes) -> dict[str, Any]:
    """Decode a .bob display mesh."""
    if len(data) < 16:
        raise AssetParseError("File is too small to be a .bob mesh.")

    magic, mesh_format, vertex_count, tri_count = struct.unpack_from("<IIII", data, 0)
    if magic != BOB_MAGIC:
        raise AssetParseError(f"Not a .bob file (magic {magic}).")
    if mesh_format not in (MESH_FORMAT_INDEX8, MESH_FORMAT_INDEX16, MESH_FORMAT_INDEX32):
        raise AssetParseError(f"Unknown .bob format {mesh_format}.")
    if vertex_count > 500_000 or tri_count > 1_000_000:
        raise AssetParseError("Mesh is unreasonably large.")

    index_char, index_size = {0: ("B", 1), 1: ("H", 2), 2: ("I", 4)}[mesh_format]
    offset = 16
    needed = vertex_count * _VERTEX.size + tri_count * 3 * index_size
    if len(data) - offset < needed:
        raise AssetParseError("File is truncated.")

    positions: list[float] = []
    normals: list[float] = []
    uvs: list[float] = []
    for i in range(vertex_count):
        x, y, z, u, v, nx, ny, nz = _VERTEX.unpack_from(data, offset + i * _VERTEX.size)
        positions += [x, y, z]
        uvs += [u / 65535.0, v / 65535.0]
        normals += [nx / 32767.0, ny / 32767.0, nz / 32767.0]
    offset += vertex_count * _VERTEX.size

    indices = list(struct.unpack_from(f"<{tri_count * 3}{index_char}", data, offset))

    return {
        "type": "bob",
        "mesh_format": mesh_format,
        "vertex_count": vertex_count,
        "face_count": tri_count,
        "positions": positions,
        "normals": normals,
        "uvs": uvs,
        "indices": indices,
    }


def parse_cob(data: bytes) -> dict[str, Any]:
    """Decode a .cob collision mesh."""
    if len(data) < 12:
        raise AssetParseError("File is too small to be a .cob mesh.")

    magic, vertex_count, tri_count = struct.unpack_from("<III", data, 0)
    if magic not in (COB_MAGIC, COB_MAGIC_LEGACY):
        raise AssetParseError(f"Not a .cob file (magic {magic}).")
    if vertex_count > 500_000 or tri_count > 1_000_000:
        raise AssetParseError("Mesh is unreasonably large.")

    offset = 12
    if len(data) - offset < vertex_count * 12 + tri_count * 12:
        raise AssetParseError("File is truncated.")

    positions = list(struct.unpack_from(f"<{vertex_count * 3}f", data, offset))
    offset += vertex_count * 12
    indices = list(struct.unpack_from(f"<{tri_count * 3}I", data, offset))

    return {
        "type": "cob",
        "vertex_count": vertex_count,
        "face_count": tri_count,
        "positions": positions,
        "indices": indices,
    }


def _normal(tri: Triangle) -> Vec3:
    (ax, ay, az), (bx, by, bz), (cx, cy, cz) = tri
    ux, uy, uz = bx - ax, by - ay, bz - az
    vx, vy, vz = cx - ax, cy - ay, cz - az
    nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
    length = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    return (nx / length, ny / length, nz / length)


def _s16(value: float) -> int:
    value = max(-1.0, min(1.0, value))
    return int(value * 32767.0 + (0.5 if value >= 0 else -0.5))


def _u16(value: float) -> int:
    return max(0, min(65535, round(value * 65535)))


def write_bob(triangles: Iterable[Triangle], uvs: Iterable[tuple[tuple[float, float], ...]] | None = None) -> bytes:
    """Encode triangles (counter-clockwise from outside) as a flat-shaded .bob.

    `uvs` optionally gives three (u, v) pairs, each 0..1, for every triangle.
    """
    vertices: list[bytes] = []
    lookup: dict[bytes, int] = {}
    indices: list[int] = []

    uv_iter = iter(uvs) if uvs is not None else None
    for tri in triangles:
        nx, ny, nz = _normal(tri)
        tri_uv = next(uv_iter) if uv_iter is not None else None
        for corner, (x, y, z) in enumerate(tri):
            u, v = tri_uv[corner] if tri_uv is not None else (0.5, 0.5)
            packed = _VERTEX.pack(
                x, y, z, _u16(u), _u16(v), _s16(nx), _s16(ny), _s16(nz)
            )
            index = lookup.get(packed)
            if index is None:
                index = len(vertices)
                lookup[packed] = index
                vertices.append(packed)
            indices.append(index)

    if not indices:
        raise AssetParseError("No triangles to write.")

    wide = len(vertices) > 0xFFFF
    out = bytearray(
        struct.pack(
            "<IIII",
            BOB_MAGIC,
            MESH_FORMAT_INDEX32 if wide else MESH_FORMAT_INDEX16,
            len(vertices),
            len(indices) // 3,
        )
    )
    out += b"".join(vertices)
    out += struct.pack(f"<{len(indices)}{'I' if wide else 'H'}", *indices)
    return bytes(out)


def write_cob(triangles: Iterable[Triangle]) -> bytes:
    """Encode triangles as a legacy .cob (positions, indices, face normals).

    The legacy layout loads on every engine version.
    """
    positions: list[Vec3] = []
    lookup: dict[bytes, int] = {}
    indices: list[int] = []
    normals: list[Vec3] = []

    for tri in triangles:
        corner_ids = []
        for point in tri:
            key = struct.pack("<3f", *point)
            index = lookup.get(key)
            if index is None:
                index = len(positions)
                lookup[key] = index
                positions.append(point)
            corner_ids.append(index)
        if len(set(corner_ids)) < 3:
            continue
        indices += corner_ids
        normals.append(_normal(tri))

    if not indices:
        raise AssetParseError("No triangles to write.")

    out = bytearray(struct.pack("<III", COB_MAGIC_LEGACY, len(positions), len(indices) // 3))
    for point in positions:
        out += struct.pack("<3f", *point)
    out += struct.pack(f"<{len(indices)}I", *indices)
    for normal in normals:
        out += struct.pack("<3f", *normal)
    return bytes(out)


def _box(x0: float, y0: float, z0: float, x1: float, y1: float, z1: float) -> list[Triangle]:
    p = [
        (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1),
        (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1),
    ]
    quads = [
        (0, 1, 2, 3), (7, 6, 5, 4),
        (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0),
    ]
    out: list[Triangle] = []
    for a, b, c, d in quads:
        out.append((p[a], p[b], p[c]))
        out.append((p[a], p[c], p[d]))
    return out


def create_sample_bob() -> bytes:
    """A small display mesh used by the legacy viewer."""
    return write_bob(_box(-4.0, 0.0, -4.0, 4.0, 1.5, 4.0))


def create_sample_cob() -> bytes:
    """A small collision mesh used by the legacy viewer."""
    return write_cob(_box(-4.0, 0.0, -4.0, 4.0, 2.0, 4.0))


def export_to_obj(mesh_data: dict[str, Any]) -> str:
    """Convert a parsed .bob or .cob mesh into Wavefront OBJ text."""
    lines = ["# BombStation Exported Mesh", "o BallisticaMesh"]
    positions: Sequence[float] = mesh_data.get("positions", [])
    for i in range(0, len(positions), 3):
        lines.append(f"v {positions[i]:.4f} {positions[i+1]:.4f} {positions[i+2]:.4f}")

    uvs: Sequence[float] = mesh_data.get("uvs", [])
    for i in range(0, len(uvs), 2):
        lines.append(f"vt {uvs[i]:.4f} {1.0 - uvs[i+1]:.4f}")

    indices: Sequence[int] = mesh_data.get("indices", [])
    has_uv = len(uvs) > 0
    for i in range(0, len(indices), 3):
        i1, i2, i3 = indices[i] + 1, indices[i + 1] + 1, indices[i + 2] + 1
        if has_uv:
            lines.append(f"f {i1}/{i1} {i2}/{i2} {i3}/{i3}")
        else:
            lines.append(f"f {i1} {i2} {i3}")

    return "\n".join(lines) + "\n"
