import math
import tempfile
import unittest
from pathlib import Path

from studio.asset_parser import parse_bob, parse_cob
from studio.level_export import (
    GENERATED_MARK,
    LevelError,
    block_triangles,
    build_level,
    export_level,
)

LEVEL = {
    "name": 'Test "Arena"! {x}',
    "theme": "sunset",
    "blocks": [
        {"kind": "box", "x": 0, "y": 0, "z": 0, "w": 16, "h": 1, "d": 16, "mat": 0},
        {"kind": "ramp", "x": 6, "y": 1, "z": 0, "w": 4, "h": 2, "d": 4, "mat": 2, "dir": "+x"},
        {"kind": "ramp", "x": -6, "y": 1, "z": 0, "w": 4, "h": 2, "d": 4, "mat": 3, "dir": "-z"},
    ],
    "markers": [
        {"kind": "spawn", "x": -5, "y": 1, "z": 5, "team": "blue"},
        {"kind": "spawn", "x": 5, "y": 1, "z": 5, "team": "red"},
        {"kind": "flag", "x": -7, "y": 1, "z": -6, "team": "blue"},
        {"kind": "flag", "x": 7, "y": 1, "z": -6, "team": "red"},
        {"kind": "powerup", "x": 0, "y": 1, "z": 6, "team": None},
    ],
}


def volume(block: dict) -> float:
    total = 0.0
    for (a, b, c), _ in block_triangles(block):
        total += (
            a[0] * (b[1] * c[2] - b[2] * c[1])
            - a[1] * (b[0] * c[2] - b[2] * c[0])
            + a[2] * (b[0] * c[1] - b[1] * c[0])
        ) / 6
    return total


class BlockGeometry(unittest.TestCase):
    def test_faces_wind_outward(self):
        for block in LEVEL["blocks"]:
            block = {"dir": "+z", **block}
            centre = (block["x"], block["y"] + block["h"] / 2, block["z"])
            for (a, b, c), normal in block_triangles(block):
                u = [b[i] - a[i] for i in range(3)]
                v = [c[i] - a[i] for i in range(3)]
                cross = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
                self.assertGreater(sum(cross[i] * normal[i] for i in range(3)), 0)
                mid = [(a[i] + b[i] + c[i]) / 3 for i in range(3)]
                self.assertGreater(sum(normal[i] * (mid[i] - centre[i]) for i in range(3)), -1e-6)

    def test_volumes(self):
        self.assertAlmostEqual(volume({**LEVEL["blocks"][0], "dir": "+z"}), 256)
        self.assertAlmostEqual(volume(LEVEL["blocks"][1]), 16)


class Export(unittest.TestCase):
    def test_build_outputs_valid_meshes_and_python(self):
        built = build_level(LEVEL)
        self.assertEqual(built["slug"], "test_arena_x")
        compile(built["python"], "level.py", "exec")
        self.assertIn("'ffa_spawn2'", built["python"])
        self.assertIn("'team_flag'", built["python"])
        for name, data in built["meshes"].items():
            parsed = parse_cob(data) if name.endswith(".cob") else parse_bob(data)
            self.assertGreater(parsed["face_count"], 0)
            self.assertTrue(all(math.isfinite(v) for v in parsed["positions"]))

    def test_export_writes_files_and_protects_foreign_modules(self):
        with tempfile.TemporaryDirectory() as tmp:
            mods = Path(tmp)
            result = export_level(LEVEL, mods)
            self.assertTrue((mods / "test_arena_x.py").exists())
            self.assertTrue((mods / "meshes" / "test_arena_x.cob").exists())
            self.assertIn(GENERATED_MARK, (mods / "test_arena_x.py").read_text())
            self.assertIn("test_arena_x.py", result["files"])

            export_level(LEVEL, mods)  # re-export over its own output is fine

            (mods / "test_arena_x.py").write_text("# my own mod\n")
            with self.assertRaises(LevelError):
                export_level(LEVEL, mods)

    def test_rejects_bad_input(self):
        with self.assertRaises(LevelError):
            build_level({"name": "x", "blocks": []})
        with self.assertRaises(LevelError):
            build_level({"name": "x", "blocks": [{"kind": "box", "x": "a"}]})
        with self.assertRaises(LevelError):
            build_level({"name": "x", "blocks": [{**LEVEL["blocks"][0], "w": 1e9}]})


if __name__ == "__main__":
    unittest.main()
