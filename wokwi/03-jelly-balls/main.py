"""ESP32 + ILI9341. Tap W/A/S/D to shake, hold to tilt."""
import gc
import micropython
from micropython import const
from math import sqrt, exp
from array import array
from struct import pack
from jelly import Jelly, DIRECTIONS, COLORS, W, H, clamp

BAND = const(18)  # 288 × 18 × 2 = 10,368 bytes


def rgb565(rgb):
    c = ((rgb >> 8) & 0xf800) | ((rgb >> 5) & 0x7e0) | ((rgb >> 3) & 31)
    return (c >> 8) | ((c & 255) << 8)


def palette():
    colors = array('H', [])
    for rgb in COLORS:
        for level in range(64):
            c = 0
            for v in (rgb >> 16, (rgb >> 8) & 255, rgb & 255):
                n = v*level//32 if level < 32 else v+(255-v)*(level-32)//31
                c = c*256+n
            colors.append(rgb565(c))
    return colors


def texture():
    # 共享一张亮度图。高光、透光边和暗边随各自的网格变形。
    tex = bytearray(96*96)
    for row in range(96):
        y = (row-48)/46
        for col in range(96):
            x = (col-48)/46
            r = sqrt(x*x+y*y)
            edge = 1-r
            key = ((x+.39)*.86-(y+.56)*.51)**2/.059 + ((x+.39)*.51+(y+.56)*.86)**2/.011
            dot = ((x+.61)**2+(y+.32)**2)/.0037
            light = 35-4*x-6*y+2*(1-r)
            light += 11*exp(-key*.2)+22*exp(-key*1.65)+31*exp(-dot)
            light += (12+7*y)*exp(-((edge-.15)/.12)**2)
            light += (14-9*y)*exp(-((edge-.061)/.032)**2)
            light -= 12*exp(-(edge/.036)**2)
            tex[row*96+col] = clamp(round(light), 0, 63)
    return tex


@micropython.viper
def raster(dst: ptr16, mesh: ptr16, tex: ptr8, colors: ptr16):
    # 三角扇逐行插值纹理坐标。先裁到当前带区，再访问像素缓冲区。
    # mesh 为 Drop.outline 生成的固定布局，屏幕区域为 288 × 216。
    top = mesh[0]
    base = mesh[1]
    cx = mesh[2]
    cy = mesh[3]
    stop = 5 + 4*mesh[4]
    prev = stop-4
    i = 1
    while True:
        i += 4
        if i >= stop:
            return
        ax = mesh[prev]
        ay = mesh[prev+1]
        bx = mesh[i]
        by = mesh[i+1]
        au = mesh[prev+2]-48
        av = mesh[prev+3]-48
        bu = mesh[i+2]-48
        bv = mesh[i+3]-48
        prev = i
        # 用三个顶点的重心坐标求出每走一像素的 UV 增量。
        det = (ax-cx)*(by-cy)-(ay-cy)*(bx-cx)
        if det <= 0:
            continue
        x0 = cx
        y0 = cy
        x1 = ax
        y1 = ay
        x2 = bx
        y2 = by
        if y0 > y1:
            x0, x1 = x1, x0
            y0, y1 = y1, y0
        if y1 > y2:
            x1, x2 = x2, x1
            y1, y2 = y2, y1
        if y0 > y1:
            x0, x1 = x1, x0
            y0, y1 = y1, y0
        if y2 <= top or y0 >= top+BAND:
            continue
        ux = ((au*(by-cy)-bu*(ay-cy)) << 10) // det
        uy = ((bu*(ax-cx)-au*(bx-cx)) << 10) // det
        vx = ((av*(by-cy)-bv*(ay-cy)) << 10) // det
        vy = ((bv*(ax-cx)-av*(bx-cx)) << 10) // det
        lo = y0
        hi = y2
        if lo < top:
            lo = top
        if hi > top+BAND:
            hi = top+BAND
        for y in range(lo, hi):
            left = (x0 << 8) + (((x2-x0)*(y-y0)) << 8) // (y2-y0)
            if y < y1:
                right = (x0 << 8) + (((x1-x0)*(y-y0)) << 8) // (y1-y0)
            else:
                right = (x1 << 8) + (((x2-x1)*(y-y1)) << 8) // (y2-y1)
            if left > right:
                left, right = right, left
            left = (left+255) >> 8
            right = (right+255) >> 8
            if left < 0:
                left = 0
            if right > 288:
                right = 288
            u = (48 << 10)+ux*(left-cx)+uy*(y-cy)
            v = (48 << 10)+vx*(left-cx)+vy*(y-cy)
            pos = (y-top)*288+left
            for x in range(left, right):
                offset = (v >> 10)*96+(u >> 10)
                if 0 <= offset and offset < 9216:
                    dst[pos] = colors[base+tex[offset]]
                u += ux
                v += vx
                pos += 1


def display():
    from machine import SPI, Pin
    from time import sleep_ms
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

    def send(x, y, w, h, data):
        command(0x2a, pack('>HH', x, x+w-1))
        command(0x2b, pack('>HH', y, y+h-1))
        command(0x2c, data)

    rst(0)
    sleep_ms(20)
    rst(1)
    sleep_ms(120)
    command(0x11)
    sleep_ms(120)
    command(0x3a, b'\x55')
    command(0x36, b'\x28')
    command(0x29)
    return send


def bezel(send):
    import framebuf
    data = bytearray(320*12*2)
    band = framebuf.FrameBuffer(data, 320, 12, framebuf.RGB565)
    for y in range(0, 240, 12):
        band.fill(rgb565(0xdce5fa))
        for pad, color in ((6, 0xb4bedc), (5, 0xffffff), (2, 0xf7f6ff), (1, 0xa5b2d3)):
            band.fill_rect(16-pad, 12-pad-y, W+2*pad, H+2*pad, rgb565(color))
        send(0, y, 320, 12, data)


def run():
    import framebuf
    from machine import Pin
    from time import ticks_ms, ticks_diff, sleep_ms
    pins = [Pin(n, Pin.IN, Pin.PULL_UP) for n in (32, 33, 25, 26)]
    pending = bytearray(4)

    def press(pin):
        pending[pins.index(pin)] = 1

    for pin in pins:
        pin.irq(trigger=Pin.IRQ_FALLING, handler=press)

    send = display()
    bezel(send)
    gc.collect()
    data = bytearray(W*BAND*2)
    band = framebuf.FrameBuffer(data, W, BAND, framebuf.RGB565)
    tex, colors = texture(), palette()
    bg = rgb565(0xc5cce5)
    sim = Jelly()
    gc.collect()
    while True:
        start = ticks_ms()
        dx, dy = 0, 0
        for i in range(4):
            x, y = DIRECTIONS[i]
            if pending[i]:
                pending[i] = 0
                sim.shake(x, y)
            if not pins[i]():
                dx += x
                dy += y
        sim.step(dx, dy)
        sim.step(dx, dy)
        for b in sim.drops:
            b.outline()
        for top in range(0, H, BAND):
            band.fill(bg)
            for b in sim.drops:
                b.mesh[0] = top
                raster(data, b.mesh, tex, colors)
            send(16, 12+top, W, BAND, data)
        sleep_ms(max(1, 67-ticks_diff(ticks_ms(), start)))


if __name__ == '__main__':
    run()
