"""Exercise the MicroPython physics loop without importing ESP32 peripherals."""

import ast
import itertools
import random
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "wokwi" / "02-gravity-box" / "main.py"


def physics(seed):
    # Keep the board's single-file Wokwi entry point intact. Only load the
    # settings, initial state, and motion functions needed by the test.
    tree = ast.parse(SOURCE.read_text(encoding="utf-8"))
    keep = []
    for node in tree.body:
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
            if node.targets[0].id in {
                "COUNT", "GRAVITY", "KICK", "BOUNCE", "N", "D", "R",
                "blocks", "directions", "sequence"
            }:
                keep.append(node)
        elif isinstance(node, ast.For) and any(
            isinstance(item, ast.Name) and item.id == "COUNT"
            for item in ast.walk(node.iter)
        ):
            keep.append(node)
        elif isinstance(node, ast.FunctionDef) and node.name in {"kick", "move"}:
            keep.append(node)
    tree.body = keep
    namespace = {"getrandbits": random.Random(seed).getrandbits}
    exec(compile(tree, str(SOURCE), "exec"), namespace)
    return namespace


class GravityBoxTest(unittest.TestCase):
    def test_shaking_and_settling(self):
        for seed in range(12):
            with self.subTest(seed=seed):
                sim = physics(seed)
                blocks = sim["blocks"]
                self.assertEqual(len(blocks), sim["COUNT"])
                radius, size = sim["R"], sim["N"]
                for t in range(285):
                    phase, step = divmod(t - 30, 25)
                    dx, dy = 0, 1
                    if 0 <= phase < 8 and step < 10:
                        dx, dy = sim["directions"][sim["sequence"][phase]]
                        if step == 0:
                            sim["kick"](dx, dy)
                    sim["move"](0, dx * sim["GRAVITY"])
                    sim["move"](1, dy * sim["GRAVITY"])
                    for x, y, *_ in blocks:
                        self.assertTrue(radius <= x <= size - radius)
                        self.assertTrue(radius <= y <= size - radius)
                    for a, b in itertools.combinations(blocks, 2):
                        distance = max(abs(a[0]-b[0]), abs(a[1]-b[1]))
                        self.assertGreaterEqual(distance, sim["D"] - 0.02)
                    if t in (28, 39, 284):
                        mean_y = sum(p[1] for p in blocks) / len(blocks)
                        if t == 39:
                            self.assertLess(mean_y, size / 2)
                        else:
                            self.assertGreater(mean_y, size / 2)


if __name__ == "__main__":
    unittest.main()
