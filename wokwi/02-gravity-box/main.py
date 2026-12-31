# Gravity Box | ESP32 + ILI9341 320 x 240
# W A S D 或点击按钮。点按抛起，长按倾斜，松手后向下落。
AUTO = True       # 空闲时自动摇晃
COUNT = 52        # 方块数量，建议 16 到 64
GRAVITY = 1.15    # 重力
KICK = 11.0       # 摇晃力度
BOUNCE = 0.36     # 回弹系数
PALETTE = (0xFF4351, 0xFFA923, 0x306AFF, 0x22E6AC,
           0x9956FF, 0x18CFF8, 0xFF61A3, 0xFFDE31)

from machine import SPI, Pin
from math import sin, cos, pi
from time import ticks_ms, ticks_diff, sleep_ms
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


from random import getrandbits
keys = [Pin(n, Pin.IN, Pin.PULL_UP) for n in (32, 33, 25, 26)]
directions = ((0, -1), (-1, 0), (0, 1), (1, 0))

# 方块以中心为坐标。先沿一个轴移动，再处理另一个轴。
# 碰撞用方形包围盒，空中翻转只影响绘制。
N = 176
D = 14
R = D // 2
blocks = []
for i in range(max(1, min(COUNT, 64))):
    blocks.append([9 + i % 10 * 17 + getrandbits(2),
                   9 + i // 10 * 20 + getrandbits(2),
                   (getrandbits(4) - 8) * 0.36, 0.0, 0, i, 0.0])


def kick(dx, dy):
    for p in blocks:
        force = KICK * (0.78 + getrandbits(4) * 0.03)
        scatter = (getrandbits(4) - 7.5) * 0.58
        p[2] = p[2] * 0.23 + dx * force + dy * scatter
        p[3] = p[3] * 0.23 + dy * force - dx * scatter
        p[6] = (getrandbits(5) - 15) * 0.14
        if dx:
            p[3] -= 5.5


def move(axis, g):
    side = 1 - axis
    v, u = axis + 2, side + 2
    # 先移动靠近受力方向边界的方块，让已经落稳的堆保持静止
    ordered = sorted(blocks, key=lambda p: p[axis], reverse=g >= 0)
    # 用垂直于运动方向的 16 像素条带筛选碰撞候选
    bins = [[] for _ in range(N // 16 + 2)]
    for p in blocks:
        k = int(p[side]) >> 4
        bins[k].append(p)
        bins[k+1].append(p)
        bins[k+2].append(p)
    for p in ordered:
        speed = max(-12, min(12, p[v] * 0.988 + g))
        if abs(speed) < 0.08:
            p[v] = 0
            continue
        sign = 1 if speed > 0 else -1
        x, y = p[axis], p[side]
        dest = x + speed
        target = None
        # 只检测运动方向上最近的接触面，避免高速穿透
        for q in bins[1 + (int(y) >> 4)]:
            gap = (q[axis] - x) * sign
            if gap < D - 0.01 or gap >= D + (dest - x) * sign:
                continue
            if abs(q[side] - y) < D - 0.01:
                dest = q[axis] - sign * D
                target = q
        p[v] = speed
        if dest < R or dest > N - R:
            dest = R if dest < R else N - R
            p[v] = -BOUNCE * speed if abs(speed) > 2.8 else 0
            p[u] *= 0.81
            p[6] *= -0.42
        elif target is not None:
            delta = speed - target[v]
            if delta * sign > 0:
                if abs(delta) > 2.8:
                    impulse = (1 + BOUNCE) * 0.5 * delta
                    p[v] -= impulse
                    target[v] += impulse
                    spin = (y - target[side]) * impulse * 0.014
                    p[6] += spin
                    target[6] -= spin
                else:
                    p[v] = target[v]
                p[u] *= 0.86
                # 只有角落搭在另一个方块上时才向外滑落
                offset = y - target[side]
                if g * sign > 0 and abs(offset) > 9:
                    p[u] += 0.85 if offset > 0 else -0.85
        p[axis] = dest


# SPI 按区域刷新，内存中的颜色均已换好字节序
def send(x, y, w, h, data):
    window(x, y, w, h)
    cs(0)
    spi.write(data)
    cs(1)


outer = rgb565(0x101B31)
floor = rgb565(0x1E304B)
grid = rgb565(0x344C68)
mint = rgb565(0x65DBFF)
steel = rgb565(0x5887AC)


def surround():
    # 分条绘制带高光的盒壁，避免分配整屏缓冲区
    data = bytearray(320 * 24 * 2)
    band = framebuf.FrameBuffer(data, 320, 24, framebuf.RGB565)
    layers = ((0, 0x899AB0), (1, 0xCED8E7), (2, 0xFFFFFF),
              (4, 0xE5EBF5), (6, 0x9AA8BE), (7, 0x0A1428))
    for y in range(0, 240, 24):
        band.fill(outer)
        for k, c in layers:
            # 圆角浅色外壳
            for j in range(192-2*k):
                line = 24 + k + j - y
                if not 0 <= line < 24:
                    continue
                i = min(j, 191-2*k-j)
                pad = (7, 5, 3, 2, 1, 1, 1)[i] if i < 7 else 0
                band.hline(64+k+pad, line, 192-2*k-2*pad, rgb565(c))
        send(0, y, 320, 24, data)


arrowbuf = bytearray(20 * 20 * 2)
arrow = framebuf.FrameBuffer(arrowbuf, 20, 20, framebuf.RGB565)


def indicators(active):
    for i, (dx, dy) in enumerate(directions):
        arrow.fill(outer)
        c = mint if i == active else steel
        for j in range(7):
            for s in (-1, 1):
                x = 9 + dx * (5-j) + s * dy * j
                y = 9 + dy * (5-j) + s * dx * j
                arrow.fill_rect(x, y, 3, 3, c)
        send(150+dx*108, 110+dy*108, 20, 20, arrowbuf)


# 每个角度共用一张亮度图，颜色由 RGB565 调色板查表。
# 32 为原色，低于 32 表示暗部，高于 32 表示亮部。
def palette(rgb):
    table = framebuf.FrameBuffer(bytearray(128), 64, 1, framebuf.RGB565)
    for k in range(1, 64):
        c = 0
        for n in (rgb >> 16, (rgb >> 8) & 255, rgb & 255):
            v = n*k//32 if k <= 32 else n + (255-n)*(k-32)//31
            c = (c << 8) | v
        table.pixel(k, 0, rgb565(c))
    return table


def tile(phase):
    img = framebuf.FrameBuffer(bytearray(18*18), 18, 18, framebuf.GS8)
    ca, sa = cos(phase*pi/16), sin(phase*pi/16)
    for j in range(18):
        for i in range(18):
            x, y = i - 8.5, j - 8.5
            u, v = x*ca + y*sa, y*ca - x*sa
            # 圆角方形的边缘距离决定倒角亮度
            ax, ay = abs(u) - 4.3, abs(v) - 4.3
            if ax > 0 and ay > 0:
                dist = (ax*ax + ay*ay)**0.5
            else:
                dist = max(ax, ay)
            if dist > 2.25:
                continue
            light = 32 - int(y * 0.36)
            if dist > 1.44:
                light = 21 if y > 1 else (42 if x < 2 else 29)
            elif dist > 0.42:
                light = 54 if y < -3 else (40 if x < 0 else 27)
            elif dist > -0.7 and y < -3 and x < 3:
                light = 61
            img.pixel(i, j, light)
    return img


surround()
gc.collect()
buf = bytearray(N*N*2)
view = memoryview(buf)
fb = framebuf.FrameBuffer(buf, N, N, framebuf.RGB565)
sprites = [tile(i) for i in range(8)]
tables = [palette(c) for c in PALETTE]
previous = [None] * len(blocks)


def paint():
    lo, hi = N, 0
    for p in blocks:
        x, y, vx, vy, angle, i, spin = p
        if abs(vx) + abs(vy) > 2.0:
            spin = max(-2.2, min(2.2, spin * 0.92 + vx * 0.024))
            angle = (angle + spin) % 8
        else:
            spin *= 0.55
            # 靠边落稳时逐渐摆正，堆内保留少量倾角
            if x <= R or x >= N-R or y <= R or y >= N-R:
                angle = ((angle+4) % 8 - 4) * 0.62
            elif abs(spin) > 0.12:
                angle = (angle + spin) % 8
        p[4], p[6] = angle, spin
        now = (round(x), round(y), round(angle) % 8)
        old = previous[i]
        if now != old:
            if old is None:
                lo, hi = 0, N
            else:
                lo = min(lo, old[1]-10, now[1]-10)
                hi = max(hi, old[1]+10, now[1]+10)
            previous[i] = now
    if hi <= lo:
        return
    lo, hi = max(0, lo), min(N, hi)
    fb.fill(floor)
    for y in range(8, N, 16):
        for x in range(8, N, 16):
            fb.pixel(x, y, grid)
    for i, (x, y, phase) in enumerate(previous):
        fb.blit(sprites[phase], x-9, y-9, 0, tables[i % len(tables)])
    send(72, 32+lo, N, hi-lo, view[lo*N*2:hi*N*2])


# 捕获短按，长按改变重力方向；松开后恢复默认重力
pending = -1


def pressed(pin):
    global pending
    pending = keys.index(pin)


for key in keys:
    key.irq(trigger=Pin.IRQ_FALLING, handler=pressed)

sequence = (0, 2, 3, 1, 0, 2, 1, 3)
index, active, hold, idle = 0, -1, 0, 26
indicators(-1)
gc.collect()
while True:
    start = ticks_ms()
    manual = pending
    pending = -1
    held = -1
    for i in range(4):
        if not keys[i]():
            held = i
    if held >= 0 and held != active:
        manual = held
    if manual >= 0:
        active = manual
        kick(*directions[active])
        hold, idle = 6, 110
        indicators(active)
    elif held >= 0:
        hold = 2
    elif hold:
        hold -= 1
        if not hold:
            active = -1
            indicators(-1)
    elif AUTO:
        idle -= 1
        if idle <= 0:
            active = sequence[index]
            index = (index + 1) % len(sequence)
            kick(*directions[active])
            hold, idle = 13, (2 if active == 0 else 14)
            indicators(active)
    dx, dy = (0, 1) if active < 0 else directions[active]
    move(0, dx * GRAVITY)
    move(1, dy * GRAVITY)
    paint()
    sleep_ms(max(1, 55 - ticks_diff(ticks_ms(), start)))
