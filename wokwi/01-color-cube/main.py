# ESP32 + ILI9341 | 修改配色后重新启动仿真
# 颜色格式为 0xRRGGBB，例如 0xFF0000 是红色
FACE_COLORS = (
    0xFF6240, 0x167BFF,  # 左、右
    0xFFD438, 0xAF54FF,  # 上、下
    0x00D9B4, 0xFF3985,  # 前、后
)
EDGE_COLOR = 0xF4FBFF  # 棱线
BG_COLOR = 0x080C20    # 背景
SPEED = 1.0            # 旋转速度倍率

from machine import SPI, Pin
from math import sin, cos, pi
from time import ticks_ms, ticks_diff, sleep_ms
from array import array
from struct import pack
import framebuf, gc

# ILI9341 横屏 320 x 240，使用硬件 SPI
cs = Pin(5, Pin.OUT, value=1)
dc = Pin(2, Pin.OUT, value=1)
rst = Pin(4, Pin.OUT, value=1)
spi = SPI(2, baudrate=40000000, polarity=0, phase=0,
          sck=Pin(18), mosi=Pin(23), miso=Pin(19))


def command(code, data=None):
    cs(0)
    dc(0)
    spi.write(bytes([code]))
    dc(1)
    if data is not None:
        spi.write(data)
    cs(1)


def window(x, y, w, h):
    command(0x2A, pack('>HH', x, x + w - 1))
    command(0x2B, pack('>HH', y, y + h - 1))
    command(0x2C)


def rgb565(rgb):
    # 转换为屏幕的 16 位像素格式，并按 SPI 字节序排列
    c = ((rgb >> 8) & 0xF800) | ((rgb >> 5) & 0x7E0) | ((rgb >> 3) & 31)
    return (c >> 8) | ((c & 255) << 8)


rst(0)
sleep_ms(20)
rst(1)
sleep_ms(120)
command(0x11)
sleep_ms(120)
command(0x3A, bytes([0x55]))
command(0x36, bytes([0x28]))
command(0x29)

bg = rgb565(BG_COLOR)
edge = rgb565(EDGE_COLOR)
colors = [rgb565(c) for c in FACE_COLORS]
window(0, 0, 320, 240)
row = pack('<H', bg) * 320
cs(0)
for _ in range(240):
    spi.write(row)
cs(1)
del row

# 只刷新屏幕中央的动画区域，减少 SPI 传输量
gc.collect()
for size in (208, 192, 176, 160, 144):
    try:
        buf = bytearray(size * size * 2)
        break
    except MemoryError:
        gc.collect()
fb = framebuf.FrameBuffer(buf, size, size, framebuf.RGB565)
mid = (size - 1) / 2
vertices = [(x, y, z) for z in (-1, 1)
            for y in (-1, 1) for x in (-1, 1)]
faces = ((0, 2, 6, 4), (1, 3, 7, 5),
         (0, 1, 5, 4), (2, 3, 7, 6),
         (0, 1, 3, 2), (4, 5, 7, 6))
points = [[0, 0] for _ in vertices]
quad = array('h', [0] * 8)


def draw(t):
    a = t + 0.6
    b = 0.45 + 0.72 * sin(0.6 * t)
    ca, sa = cos(a), sin(a)
    cb, sb = cos(b), sin(b)
    for p, (x, y, z) in zip(points, vertices):
        rx = x * ca + z * sa
        rz = z * ca - x * sa
        ry = y * cb - rz * sb
        scale = size * 1.58 / (6 + y * sb + rz * cb)
        p[0] = round(mid + rx * scale)
        p[1] = round(mid + ry * scale)

    # 根据相机在局部坐标系的位置，跳过背向相机的面
    ex, ey, ez = 6 * sa * cb, -6 * sb, -6 * ca * cb
    fb.fill(bg)
    for i, facing in enumerate((-ex, ex, -ey, ey, -ez, ez)):
        if facing <= 1:
            continue
        for k, vertex in enumerate(faces[i]):
            quad[2*k], quad[2*k+1] = points[vertex]
        fb.poly(0, 0, quad, colors[i], True)
        fb.poly(0, 0, quad, edge)

    window(160 - size//2, 120 - size//2, size, size)
    cs(0)
    spi.write(buf)
    cs(1)


t = 0.0
last = ticks_ms()
while True:
    now = ticks_ms()
    t = (t + ticks_diff(now, last) * 0.001 * SPEED) % (10 * pi)
    last = now
    draw(t)
    sleep_ms(max(1, 40 - ticks_diff(ticks_ms(), now)))
