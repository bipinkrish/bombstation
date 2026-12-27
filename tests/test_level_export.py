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
    tile_triangle,
    piece_triangles,
    trim_blocks,
    MATERIAL_SPEC,
    ATLASES,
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


def tri_area(tri):
    a, b, c = tri
    u = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
    v = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
    n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
    return n, math.sqrt(sum(x * x for x in n)) / 2


class FakeAssets:
    PIECE = {
        "id": "the_pad_level:0",
        "atlas": "the_pad_level_color",
        "size": [2.0, 1.0, 4.0],
        "positions": [-1, 0, -2, 1, 0, -2, 1, 0, 2, -1, 0, 2, -1, 1, -2, 1, 1, -2],
        "uvs": [0.1, 0.1, 0.2, 0.1, 0.2, 0.3, 0.1, 0.3, 0.1, 0.1, 0.2, 0.1],
        "indices": [0, 1, 2, 0, 2, 3, 0, 1, 5],
    }

    def piece(self, piece_id):
        return self.PIECE if piece_id == self.PIECE["id"] else None


class ModeTest(unittest.TestCase):
    def python_for(self, level):
        return build_level(level)["python"]

    def test_capture_the_flag_offers_team_flag_first(self):
        source = self.python_for({**LEVEL, "mode": "ctf"})
        self.assertIn("['team_flag', 'melee']", source)
        self.assertIn("'flag1'", source)
        self.assertIn("'flag2'", source)

    def test_hill_mode_uses_the_centre_flag(self):
        level = {**LEVEL, "mode": "koth", "markers": [LEVEL["markers"][0], {"kind": "flag", "x": 0, "y": 1, "z": 0, "team": "center"}]}
        source = self.python_for(level)
        self.assertIn("'king_of_the_hill'", source)
        self.assertIn("'flag_default'", source)

    def test_modes_check_for_what_they_need(self):
        with self.assertRaises(LevelError):
            build_level({**LEVEL, "mode": "ctf", "markers": LEVEL["markers"][:3]})
        with self.assertRaises(LevelError):
            build_level({**LEVEL, "mode": "koth"})
        with self.assertRaises(LevelError):
            build_level({**LEVEL, "mode": "ffa", "markers": [LEVEL["markers"][4]]})

    def test_free_for_all_is_just_melee(self):
        source = self.python_for({**LEVEL, "mode": "ffa"})
        self.assertIn("['melee']", source)


class SportsTest(unittest.TestCase):
    MARKERS = [
        {"kind": "spawn", "x": -5, "y": 1, "z": 5, "team": "blue"},
        {"kind": "spawn", "x": 5, "y": 1, "z": 5, "team": "red"},
        {"kind": "flag", "x": 0, "y": 1, "z": 0, "team": "center"},
        {"kind": "goal", "x": 7, "y": 1, "z": 0, "team": "blue", "w": 2, "h": 3, "d": 8},
        {"kind": "goal", "x": -7, "y": 1, "z": 0, "team": "red"},
    ]

    def test_goals_mode_has_goals_a_puck_spot_and_optional_ice(self):
        source = build_level({**LEVEL, "mode": "goals", "ice": True, "markers": self.MARKERS})["python"]
        self.assertIn("['hockey', 'melee']", source)
        self.assertIn("ICE = True", source)
        self.assertIn("'goal1': (7, 2.5, 0, 0, 0, 0, 2, 3, 8)", source)
        self.assertIn("'goal2'", source)
        self.assertIn("'flag_default'", source)

    def test_end_zone_mode_is_football_without_ice(self):
        source = build_level({**LEVEL, "mode": "zone", "markers": self.MARKERS})["python"]
        self.assertIn("['football', 'melee']", source)
        self.assertIn("ICE = False", source)

    def test_sports_need_both_goals_the_ball_and_team_spawns(self):
        for drop in ("goal", "flag"):
            markers = [m for m in self.MARKERS if m["kind"] != drop]
            with self.assertRaises(LevelError):
                build_level({**LEVEL, "mode": "goals", "markers": markers})
        with self.assertRaises(LevelError):
            build_level({**LEVEL, "mode": "zone", "markers": self.MARKERS[2:]})

    def test_old_sport_names_still_export(self):
        source = build_level({**LEVEL, "mode": "hockey", "markers": self.MARKERS})["python"]
        self.assertIn("['hockey', 'melee']", source)


class TrimTest(unittest.TestCase):
    BOX = {"kind": "box", "x": 0, "y": 0, "z": 0, "w": 8, "h": 1, "d": 8, "mat": 0}

    def test_blocks_line_every_open_edge(self):
        trim = trim_blocks([self.BOX])
        self.assertEqual({round(t["x"], 2) for t in trim if t["w"] == 0.5}, {-3.83, 3.83})
        self.assertEqual({round(t["z"], 2) for t in trim if t["d"] == 0.5}, {-3.83, 3.83})
        self.assertTrue(all(t["y"] + t["h"] < 1.1 for t in trim))

    def test_joined_edges_have_none(self):
        neighbour = {**self.BOX, "x": 8}
        trim = trim_blocks([self.BOX, neighbour])
        self.assertFalse([t for t in trim if abs(t["x"] - 4) < 0.6 and t["w"] == 0.5])

    def test_trim_is_decoration_only(self):
        level = {**LEVEL, "blocks": [self.BOX]}
        cob = next(v for k, v in build_level(level)["meshes"].items() if k.endswith(".cob"))
        self.assertEqual(len(parse_cob(cob)["indices"]) // 3, 12)


class SpawnCyclingTest(unittest.TestCase):
    def test_every_spawn_a_team_has_is_listed(self):
        markers = [
            {"kind": "spawn", "x": -5, "y": 1, "z": 0, "team": "blue"},
            {"kind": "spawn", "x": -5, "y": 1, "z": 4, "team": "blue"},
            {"kind": "spawn", "x": 5, "y": 1, "z": 0, "team": "red"},
        ]
        source = build_level({**LEVEL, "mode": "ffa", "markers": markers})["python"]
        self.assertIn("TEAM_SPAWNS = (\n    ((-5, 1.4, 0), (-5, 1.4, 4),),\n    ((5, 1.4, 0),),\n)", source)

    def test_neutral_spawns_are_shared_by_both_teams(self):
        markers = [{"kind": "spawn", "x": 1, "y": 1, "z": 1, "team": None}, {"kind": "spawn", "x": 2, "y": 1, "z": 2, "team": None}]
        source = build_level({**LEVEL, "mode": "ffa", "markers": markers})["python"]
        self.assertEqual(source.count("((1, 1.4, 1), (2, 1.4, 2),),"), 2)


class PowerupTest(unittest.TestCase):
    BASE = [LEVEL["markers"][0]]

    def python_for(self, markers, powerups=None):
        return build_level({**LEVEL, "mode": "ffa", "markers": self.BASE + markers, "powerups": powerups or []})["python"]

    def test_random_powerups_use_the_engines_drop_points(self):
        source = self.python_for([{"kind": "powerup", "x": 0, "y": 1, "z": 0, "team": None}])
        self.assertIn("'powerup_spawn1': (0, 2, 0)", source)
        self.assertIn("FIXED_POWERUPS = (\n)", source)

    def test_a_chosen_type_becomes_a_fixed_spot(self):
        source = self.python_for([{"kind": "powerup", "x": 1, "y": 1, "z": 2, "team": None, "power": "shield"}])
        self.assertIn("((1, 2, 2), (('shield', ('shield',)),), 20, 0)", source)
        self.assertNotIn("(1, 2, 2),\n        'flag", source)

    def test_without_random_drops_the_default_ones_are_parked_out_of_bounds(self):
        source = self.python_for([])
        self.assertRegex(source, r"'powerup_spawn1': \(0, -\d+")

    def test_custom_powerup_mixes_effects(self):
        custom = [{"id": "mega", "name": "Mega", "look": "punch", "effects": ["shield", "punch", "health"], "respawn": 12}]
        marker = {"kind": "powerup", "x": 0, "y": 1, "z": 0, "team": None, "power": "mega"}
        source = self.python_for([marker], custom)
        self.assertIn("(('punch', ('shield', 'punch', 'health')),), 12, 0)", source)
        compile(source, "level.py", "exec")

    def test_a_cycling_spot_rotates_through_everything_by_default(self):
        custom = [{"id": "mega", "name": "Mega", "look": "punch", "effects": ["shield", "health"], "respawn": 12}]
        source = self.python_for([{"kind": "powerup", "x": 0, "y": 1, "z": 0, "team": None, "power": "cycle"}], custom)
        self.assertIn("('triple_bombs', ('triple_bombs',)), ('ice_bombs'", source)
        self.assertIn("('punch', ('shield', 'health'))), 10, 15)", source)

    def test_a_cycling_spot_can_be_limited(self):
        source = self.python_for([{"kind": "powerup", "x": 0, "y": 1, "z": 0, "team": None, "power": "cycle", "cycle": ["shield", "health"]}])
        self.assertIn("(('shield', ('shield',)), ('health', ('health',))), 10, 15)", source)
        with self.assertRaises(LevelError):
            self.python_for([{"kind": "powerup", "x": 0, "y": 1, "z": 0, "team": None, "power": "cycle", "cycle": ["fly"]}])

    def test_bad_powerups_are_rejected(self):
        with self.assertRaises(LevelError):
            self.python_for([{"kind": "powerup", "x": 0, "y": 1, "z": 0, "team": None, "power": "nope"}])
        with self.assertRaises(LevelError):
            self.python_for([], [{"id": "x", "name": "x", "look": "punch", "effects": ["fly"], "respawn": 5}])


class PieceTest(unittest.TestCase):
    BLOCK = {"kind": "piece", "piece": "the_pad_level:0", "x": 10, "y": 2, "z": -3, "w": 4, "h": 3, "d": 2, "dir": "+z"}

    def test_stretches_and_moves_into_place(self):
        tris = piece_triangles(self.BLOCK, FakeAssets.PIECE)
        xs = [p[0] for tri, _ in tris for p in tri]
        ys = [p[1] for tri, _ in tris for p in tri]
        zs = [p[2] for tri, _ in tris for p in tri]
        self.assertAlmostEqual(min(xs), 8)
        self.assertAlmostEqual(max(xs), 12)
        self.assertAlmostEqual(min(ys), 2)
        self.assertAlmostEqual(max(ys), 5)
        self.assertAlmostEqual(min(zs), -4)
        self.assertAlmostEqual(max(zs), -2)

    def test_quarter_turn_swaps_the_footprint(self):
        block = {**self.BLOCK, "dir": "+x", "w": 4, "d": 2}
        tris = piece_triangles(block, FakeAssets.PIECE)
        xs = [p[0] for tri, _ in tris for p in tri]
        zs = [p[2] for tri, _ in tris for p in tri]
        self.assertAlmostEqual(max(xs) - min(xs), 4)
        self.assertAlmostEqual(max(zs) - min(zs), 2)

    def test_export_uses_the_games_texture_and_needs_assets(self):
        level = {**LEVEL, "blocks": [self.BLOCK]}
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(LevelError):
                export_level(level, Path(tmp))
            result = export_level(level, Path(tmp), FakeAssets())
            self.assertIn("the_pad_level_color", Path(result["path"]).read_text())


class TextureTilingTest(unittest.TestCase):
    FACE = {"atlas": "x", "rect": [0.2, 0.3, 0.4, 0.5], "tile": [2.0, 3.0], "tint": [1, 1, 1]}

    def test_pieces_cover_the_face_and_keep_winding(self):
        tri = ((-3.0, 1.0, -5.0), (7.0, 1.0, -5.0), (7.0, 1.0, 4.0))
        normal = (0.0, 1.0, 0.0)
        pieces = tile_triangle(tri, normal, self.FACE)
        n0, area0 = tri_area(tri)
        self.assertGreater(len(pieces), 10)
        self.assertAlmostEqual(sum(tri_area(t)[1] for t, _ in pieces), area0, places=5)
        for t, _ in pieces:
            n, _a = tri_area(t)
            self.assertGreater(sum(a * b for a, b in zip(n, n0)), 0)  # same winding as the original

    def test_uvs_stay_inside_the_patch_and_match_across_tile_edges(self):
        tri = ((0.0, 0.0, 0.0), (4.0, 0.0, 0.0), (4.0, 0.0, 6.0))
        pieces = tile_triangle(tri, (0.0, 1.0, 0.0), self.FACE)
        u0, v0, u1, v1 = self.FACE["rect"]
        seen = {}
        for t, uvs in pieces:
            for p, (u, v) in zip(t, uvs):
                self.assertTrue(u0 - 1e-9 <= u <= u1 + 1e-9 and v0 - 1e-9 <= v <= v1 + 1e-9)
                key = tuple(round(c, 6) for c in p)
                if key in seen:
                    self.assertAlmostEqual(seen[key][0], u, places=6)
                    self.assertAlmostEqual(seen[key][1], v, places=6)
                seen[key] = (u, v)

    def test_every_material_names_a_known_atlas_and_valid_patch(self):
        self.assertEqual(len(MATERIAL_SPEC), 5)
        for m in MATERIAL_SPEC:
            for face in (m["top"], m["side"]):
                self.assertIn(face["atlas"], ATLASES)
                u0, v0, u1, v1 = face["rect"]
                self.assertTrue(0 <= u0 < u1 <= 1 and 0 <= v0 < v1 <= 1)

    def test_exported_map_references_game_textures_and_writes_uvs(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = export_level(LEVEL, Path(tmp))
            source = Path(result["path"]).read_text()
            self.assertIn("crag_castle_level_color", source)
            self.assertIn("_classicmapassets", source)
            compile(source, "level.py", "exec")
            uvs = set()
            for bob in (Path(tmp) / "meshes").glob("*.bob"):
                parsed = parse_bob(bob.read_bytes())
                uvs.update(zip(parsed["uvs"][0::2], parsed["uvs"][1::2]))
            self.assertGreater(len(uvs), 20)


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
