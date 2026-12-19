import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from studio.asset_parser import write_bob
from studio.game_assets import GameAssetError, GameAssets, resolve_data_dir

TRI = [((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))]


def put_blob(root: Path, data: bytes) -> str:
    digest = hashlib.sha256(data).hexdigest()
    path = root / "assets" / digest[:2] / digest[2:]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return digest


def put_manifest(root: Path, names: list[str], with_blobs: bool = True) -> None:
    entries = {}
    for name in names:
        digest = put_blob(root, write_bob(TRI)) if with_blobs else "0" * 64
        entries[f"meshes/{name}"] = {"m.bob": {"h": digest, "s": 1}}
    # The real game pretty-prints its manifests.
    put_blob(root, json.dumps({"e": entries}, indent=1).encode())


def make_game(tmp: Path) -> Path:
    (tmp / "ba_data").mkdir(parents=True, exist_ok=True)
    (tmp / "ba_data" / "manifest.json").write_text("{}")
    return tmp


class GameAssetsTest(unittest.TestCase):
    def test_lists_maps_from_cache_and_merges_meshes(self):
        with tempfile.TemporaryDirectory() as tmp:
            game = make_game(Path(tmp) / "game")
            cache = Path(tmp) / "cache"
            put_manifest(cache, ["the_pad_level", "the_pad_level_bottom", "courtyard_level", "bridgit_level_top"])
            assets = GameAssets(game, cache_roots=[cache])
            self.assertEqual([m.id for m in assets.available_maps()], ["courtyard_level", "the_pad_level"])
            self.assertEqual(assets.available_maps()[1].label, "The Pad")
            mesh = assets.map_mesh("the_pad_level")
            self.assertEqual(len(mesh["positions"]), 2 * 3 * 3)
            self.assertEqual(max(mesh["indices"]), 5)
            self.assertIsNone(assets.map_texture("the_pad_level"))

    def test_reads_from_game_data_dir_too(self):
        with tempfile.TemporaryDirectory() as tmp:
            game = make_game(Path(tmp))
            put_manifest(game / "ba_data", ["rampage_level"])
            self.assertEqual([m.id for m in GameAssets(game, cache_roots=[]).available_maps()], ["rampage_level"])

    def test_missing_blobs_are_not_listed(self):
        with tempfile.TemporaryDirectory() as tmp:
            game = make_game(Path(tmp))
            put_manifest(game / "ba_data", ["the_pad_level"], with_blobs=False)
            assets = GameAssets(game, cache_roots=[])
            self.assertEqual(assets.available_maps(), [])
            with self.assertRaises(GameAssetError):
                assets.map_mesh("the_pad_level")

    def test_accepts_server_layout_and_rejects_other_folders(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(GameAssetError):
                GameAssets(Path(tmp))
            server = Path(tmp) / "server"
            (server / "dist" / "ba_data").mkdir(parents=True)
            (server / "dist" / "ba_data" / "manifest.json").write_text("{}")
            self.assertEqual(resolve_data_dir(server), server / "dist" / "ba_data")

    def test_character_needs_every_part(self):
        from studio.game_assets import CHARACTER_PARTS

        with tempfile.TemporaryDirectory() as tmp:
            game = make_game(Path(tmp))
            names = [f"neo_spaz_{p}" for p in CHARACTER_PARTS] + ["ali_torso"]
            put_manifest(game / "ba_data", names)
            assets = GameAssets(game, cache_roots=[])
            self.assertEqual(assets.characters(), ["neo_spaz"])
            data = assets.character("neo_spaz")
            self.assertEqual(set(data["parts"]), set(CHARACTER_PARTS))
            self.assertIsNone(data["texture"])
            with self.assertRaises(GameAssetError):
                assets.character("ali")

    def test_rejects_bad_hashes(self):
        with tempfile.TemporaryDirectory() as tmp:
            assets = GameAssets(make_game(Path(tmp)), cache_roots=[])
            self.assertIsNone(assets.read_blob("../../etc/passwd"))


if __name__ == "__main__":
    unittest.main()
