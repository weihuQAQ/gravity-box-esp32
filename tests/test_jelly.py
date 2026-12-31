"""Run the ESP32 physics and the same scan converter with checked array access."""
import importlib.util
import json
from pathlib import Path
import runpy
import types
import unittest
from unittest.mock import patch
from array import array

PROJECT = Path(__file__).resolve().parents[1] / 'wokwi' / '03-jelly-balls'
spec = importlib.util.spec_from_file_location('jelly', PROJECT / 'jelly.py')
jelly = importlib.util.module_from_spec(spec)
spec.loader.exec_module(jelly)


def renderer():
    # Replace only Viper annotations/intrinsics. Array indexing stays bounds checked.
    mp = types.SimpleNamespace(viper=lambda fn: fn, const=lambda n: n)
    with patch.dict('sys.modules', {'micropython': mp, 'jelly': jelly}):
        return runpy.run_path(str(PROJECT / 'main.py'), {'ptr16': array, 'ptr8': bytearray})


class JellyTest(unittest.TestCase):
    def test_layout_and_motion(self):
        sim = jelly.Jelly()
        self.assertEqual([b.small for b in sim.drops], [False]*5+[True]*8)
        self.assertEqual([b.rest/jelly.BASE for b in sim.drops[5:]],
                         [.44, .34, .38, .28, .36, .42, .30, .39])
        start = sim.drops[0].x
        for _ in range(90):
            sim.step()
        self.assertGreater(abs(start-sim.drops[0].x), 5)
        for x, y in jelly.DIRECTIONS*3:
            sim.shake(x, y)
            self.assertTrue(all(x*b.vx+y*b.vy > 0 for b in sim.drops))
            for i in range(36):
                sim.step(x, y) if i < 7 else sim.step()
                for b in sim.drops:
                    self.assertTrue(0 < b.x < jelly.W and 0 < b.y < jelly.H)
                    self.assertTrue(0 < b.radius < 3*b.rest)
                    if not i % 6:
                        mesh = b.outline()
                        self.assertEqual(len(mesh), 5+4*mesh[4])
                        self.assertTrue(all(v < jelly.W for v in mesh[5::4]))
                        self.assertTrue(all(v < jelly.H for v in mesh[6::4]))
        for _ in range(125):
            sim.step()
        self.assertLess(sim.energy, .001)

    def test_scan_conversion(self):
        m = renderer()
        sim = jelly.Jelly()
        colors = m['palette']()
        tex = m['texture']()
        self.assertEqual(len(colors), 13*64)
        self.assertLess(max(tex), 64)
        self.assertEqual(m['rgb565'](0xff0000), 0xf8)
        size = m['BAND']*jelly.W
        self.assertEqual(jelly.H % m['BAND'], 0)
        for frame in range(3):
            if frame:
                sim.shake(*jelly.DIRECTIONS[frame])
            sim.step()
            sim.step()
            meshes = [b.outline() for b in sim.drops]
            filled = 0
            for top in range(0, jelly.H, m['BAND']):
                dest = array('H', [0])*size
                for mesh in meshes:
                    mesh[0] = top
                    m['raster'](dest, mesh, tex, colors)
                filled += size-dest.count(0)
            self.assertGreater(filled/(jelly.W*jelly.H), .85 if not frame else .50)

    def test_buttons(self):
        layout = json.loads((PROJECT / 'diagram.json').read_text())
        for name, key, pin in zip(('up', 'left', 'down', 'right'), 'WASD', (32, 33, 25, 26)):
            button = next(p for p in layout['parts'] if p['id'] == name)
            self.assertEqual(button['attrs']['key'], key)
            self.assertIn([name+':1.l', 'esp:'+str(pin), '', []], layout['connections'])


if __name__ == '__main__':
    unittest.main()
