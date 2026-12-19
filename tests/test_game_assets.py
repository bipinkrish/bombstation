import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from studio.asset_parser import write_bob
from studio.game_assets import GameAssetError, GameAssets, MAP_PACKAGE, resolve_data_dir

TRI = [((0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))]


def put_blob(root: Path, data: bytes) -> str:
    digest = hashlib.sha256(data).hexdigest()
    path = root / "assets" / digest[:2] / digest[2:]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return digest


def make_game(tmp: Path, meshes: list[str], with_blobs: bool = True) -> Path:
    data = tmp / "ba_data"
    entries = {}
    for name in meshes:
        digest = put_blob(data, write_bob(TRI)) if with_blobs else "0" * 64
        entries[f"meshes/{name}"] = {"m.bob": {"h": digest, "s": 1}}
    flavor = put_blob(data, json.dumps({"e": entries}).encode())
    manifest = {
        "asset_package_versions": {
            "9": {
                "apverid": f"a-0.{MAP_PACKAGE}.261023",
                "flavor_manifests": {"meshes/bob_v1.regular": flavor},
            }
        }
    }
    (data / "manifest.json").write_text(json.dumps(manifest))
    return tmp


class GameAssetsTest(unittest.TestCase):
    def test_lists_only_complete_maps_and_reads_meshes(self):
        with tempfile.TemporaryDirectory() as tmp:
            game = make_game(Path(tmp), ["the_pad_level", "the_pad_level_bottom", "courtyard_level"])
            assets = GameAssets(game, cache_roots=[])
            self.assertEqual([m.id for m in assets.available_maps()], ["the_pad"])
            mesh = assets.map_mesh("the_pad")
            self.assertEqual(len(mesh["positions"]), 2 * 3 * 3)
            self.assertEqual(max(mesh["indices"]), 5)  # second mesh is offset

    def test_missing_blobs_are_not_listed(self):
        with tempfile.TemporaryDirectory() as tmp:
            game = make_game(Path(tmp), ["the_pad_level", "the_pad_level_bottom"], with_blobs=False)
            assets = GameAssets(game, cache_roots=[])
            self.assertEqual(assets.available_maps(), [])
            with self.assertRaises(GameAssetError):
                assets.map_mesh("the_pad")

    def test_rejects_non_game_folder_and_bad_hashes(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(GameAssetError):
                GameAssets(Path(tmp))
            self.assertIsNone(resolve_data_dir(Path(tmp)))
            game = make_game(Path(tmp), ["the_pad_level"])
            assets = GameAssets(game, cache_roots=[])
            self.assertIsNone(assets.read_blob("../../etc/passwd"))

    def test_reads_blobs_from_cache_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            game = make_game(Path(tmp) / "game", ["the_pad_level", "the_pad_level_bottom"], with_blobs=False)
            cache = Path(tmp) / "cache"
            # The game folder only lists the package; its blobs were downloaded to the cache.
            digest = put_blob(cache, write_bob(TRI))
            manifest = json.loads((game / "ba_data" / "manifest.json").read_text())
            flavor_hash = next(iter(manifest["asset_package_versions"]["9"]["flavor_manifests"].values()))
            entries = {f"meshes/{n}": {"m.bob": {"h": digest, "s": 1}} for n in ("the_pad_level", "the_pad_level_bottom")}
            new_flavor = put_blob(cache, json.dumps({"e": entries}).encode())
            manifest["asset_package_versions"]["9"]["flavor_manifests"]["meshes/bob_v1.regular"] = new_flavor
            (game / "ba_data" / "manifest.json").write_text(json.dumps(manifest))
            assets = GameAssets(game, cache_roots=[cache])
            self.assertEqual([m.id for m in assets.available_maps()], ["the_pad"])
            self.assertTrue(flavor_hash)


if __name__ == "__main__":
    unittest.main()
