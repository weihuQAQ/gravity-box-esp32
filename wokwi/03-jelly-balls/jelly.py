"""Jelly Box, 4:3 MicroPython port. Distances in pixels, time in seconds."""
from math import sin, cos, sqrt, acos, pi
from array import array

W, H = 288, 216
UNIT = sqrt(W * H)
DRIFT = 1.0            # 静置流动速度
KICK = 2.7             # 点按速度，单位为容器等效边长/秒
# Web 版默认 5 + 8，保留缩小填缝球之前的比例、配色和 4:3 初始布局。
SIZES = (1.075, .925, 1.015, .955, 1.045, .44, .34, .38, .28, .36, .42, .30, .39)
COLORS = (0xff3973, 0xffae16, 0x8a50fb, 0x159dff, 0x10dbae,
          0xff7850, 0x3ec3ff, 0xf68dce, 0x934cff, 0x21dfbf, 0xffcc24, 0xf34387, 0x517aff)
START = ((.23, .238), (.755, .23), (.493, .51), (.228, .75), (.772, .76),
         (.5, .875), (.5, .125), (.90625, .46875), (.0625, .5), (.9375, .0625),
         (.0625, .9375), (.59375, .0625), (.375, .9375))
BASE = sqrt(W * H * .817 / (pi * sum(r*r for r in SIZES)))
DIRECTIONS = ((0, -1), (-1, 0), (0, 1), (1, 0))


def clamp(x, lo, hi):
    return lo if x < lo else hi if x > hi else x


def rays(count):
    return tuple((cos(2*pi*i/count), sin(2*pi*i/count)) for i in range(count))


BIG, SMALL = rays(36), rays(24)


class Drop:
    def __init__(self, i):
        x, y = START[i]
        self.x, self.y = x*W, y*H
        self.small = i >= 5
        self.phase = (i+4 if self.small else i)*2.39996
        self.r = self.rest = BASE*SIZES[i]
        self.weight = self.r*self.r*1.08
        self.vx = self.vy = self.fx = self.fy = 0.
        self.ax = self.ay = self.sx = self.sy = 0.
        self.samples = 0
        self.xx = self.xy = self.ux = self.uy = self.rv = 0.
        self.radius = self.r*1.51
        self.planes = []
        self.rays = SMALL if self.small else BIG
        # 带区起始行、调色板偏移、中心坐标、顶点数，随后是 (x, y, u, v)。
        self.mesh = array('H', [0]*(5+4*len(self.rays)))
        self.mesh[1] = i*64
        self.mesh[4] = len(self.rays)

    def outline(self):
        # 在每条射线上求弹性椭圆与接触曲面的圆滑交集。
        m = self.mesh
        m[2], m[3] = round(self.x), round(self.y)
        k = self.radius*(.255 if self.small else .175)
        j = 5
        for x, y in self.rays:
            r = self.radius*(1 + self.xx*(x*x-y*y) + self.xy*2*x*y)
            for nx, ny, cut, curve in self.planes:
                dot = x*nx + y*ny
                if dot <= .12:
                    continue
                # 用切平面上的交点估算弯曲量，再沿射线修正。
                gap = cut-r*dot
                slope = dot
                if curve:
                    side = x*ny-y*nx
                    u = min(cut/dot, r)
                    bend = curve*side*side*u/(1+1.7*abs(curve*side*u))
                    gap += bend*u
                    if bend < 0:
                        slope -= bend*(2-1.7*abs(bend))
                if gap < k:
                    r += (gap if gap <= -k else -(k-gap)*(k-gap)/(4*k))/slope
            r = max(1., r-.48)
            m[j] = clamp(round(self.x+x*r), 0, W-1)
            m[j+1] = clamp(round(self.y+y*r), 0, H-1)
            m[j+2], m[j+3] = round(48+46*x), round(48+46*y)
            j += 4
        return m


def wall(depth, speed, r, stiffness):
    return max(0., depth*stiffness*1.75*(.66+3*depth/r)-speed*7.39) if depth > 0 else 0.


class Jelly:
    def __init__(self):
        self.drops = [Drop(i) for i in range(len(SIZES))]
        self.pairs = [(a, b) for i, a in enumerate(self.drops) for b in self.drops[i+1:]]
        self.energy = self.time = 0.
        self.tick = 0
        self.contacts()

    def shake(self, dx, dy):
        self.energy = 1.6
        for b in self.drops:
            b.vx = .35*b.vx + dx*KICK*UNIT
            b.vy = .35*b.vy + dy*KICK*UNIT

    def pockets(self):
        # 稀疏采样空隙，避免小球一直被挤在墙角。
        for b in self.drops:
            b.fx = b.fy = b.samples = 0
        for x in range(18, W, 36):
            for y in range(18, H, 36):
                best = W*W + H*H
                for b in self.drops:
                    dx, dy = x-b.x, y-b.y
                    d = dx*dx+dy*dy-b.weight
                    if d < best:
                        best, near = d, b
                near.fx += x-near.x
                near.fy += y-near.y
                near.samples += 1
        for b in self.drops:
            if b.samples:
                b.fx /= b.samples
                b.fy /= b.samples

    def contacts(self):
        # 所有相邻球共享分界线，权重按半径和可压缩空间校正。
        for b in self.drops:
            b.weight = 1.08*b.r*b.r
            b.planes.clear()
            b.planes.extend(((1, 0, W-b.x, 0), (-1, 0, b.x, 0),
                             (0, 1, H-b.y, 0), (0, -1, b.y, 0)))
        near = []
        for a, b in self.pairs:
            dx, dy = b.x-a.x, b.y-a.y
            d2 = dx*dx+dy*dy
            limit = 2.3*(a.r+b.r)
            if d2 < limit*limit:
                d = sqrt(d2) or .001
                near.append((a, b, d, dx/d, dy/d))
        for _ in range(3):
            for a, b, d, nx, ny in near:
                cut = (d*d+a.weight-b.weight)/(2*d)
                offset = (clamp(cut, .66*a.r, d-.66*b.r)-cut)*d
                a.weight += offset
                b.weight -= offset
        for a, b, d, nx, ny in near:
            curve = .37*(1/b.r-1/a.r)
            r = min(a.r, b.r)
            cut = (d*d+a.weight-b.weight)/(2*d)-.38*curve*r*r
            cut = max(.48*a.r, min(cut, d-.48*b.r))
            if cut < 2.65*a.r:
                a.planes.append((nx, ny, cut, curve))
            if d-cut < 2.65*b.r:
                b.planes.append((-nx, -ny, d-cut, -curve))

    def step(self, dx=0, dy=0):
        dt = 1/30
        energy = self.energy
        flow = DRIFT+energy*1.65
        self.time += flow*dt
        self.energy *= .945
        t = self.time
        orbit = (4.6-2.2*(W-H)/UNIT)*(.57+.27*sin(.83*t))*flow
        gx = .34*sin(.94*t+.2)+.29*cos(1.57*t)
        gy = .38*cos(1.26*t-.4)+.22*sin(1.7*t)
        stiffness = 29+energy*34
        self.tick = (self.tick+1) % 3
        if not self.tick:
            self.pockets()
        for b in self.drops:
            p = b.phase
            target = b.rest*(1+.049*sin(t*1.6+p)+.028*cos(t*2.25+p*.6)+energy*.029)
            b.r += .208*(target-b.r)
            rx, ry = b.x-W/2, b.y-H/2
            k = (25 if b.small else 14)/(1+3*energy)
            b.ax = UNIT*(1.7*flow*(gx+.37*cos(1.39*t+2*p))+dx*4)-ry*orbit-rx*.92+k*b.fx
            b.ay = UNIT*(1.7*flow*(gy+.39*sin(1.18*t+p))+dy*4)+rx*orbit-ry*.92+k*b.fy
            if b.small:
                for nx, ny, cut, _ in b.planes:
                    f = max(0., 1.4-cut/b.r)*UNIT*1.55
                    b.ax -= nx*f
                    b.ay -= ny*f
            b.sx = b.sy = 0.
        for a, b in self.pairs:
            x, y = b.x-a.x, b.y-a.y
            span = .994*(a.r+b.r)
            d2 = x*x+y*y
            if d2 >= span*span:
                continue
            d = sqrt(d2) or .001
            nx, ny = x/d, y/d
            depth = span-d
            speed = (b.vx-a.vx)*nx+(b.vy-a.vy)*ny
            f = max(0., stiffness*depth*(.62+6*depth/span)-5.6*speed)
            w = 2*b.r/(a.r+b.r)
            a.ax -= f*nx*w
            a.ay -= f*ny*w
            b.ax += f*nx*(2-w)
            b.ay += f*ny*(2-w)
            sx, sy = f*(nx*nx-ny*ny), 2*f*nx*ny
            a.sx += sx
            b.sx += sx
            a.sy += sy
            b.sy += sy
        loss = .939+.017*energy
        for b in self.drops:
            r = b.r
            left = wall(r-b.x, b.vx, r, stiffness)
            right = wall(r-W+b.x, -b.vx, r, stiffness)
            top = wall(r-b.y, b.vy, r, stiffness)
            bottom = wall(r-H+b.y, -b.vy, r, stiffness)
            b.sx += left+right-top-bottom
            b.vx = clamp((b.vx+dt*(b.ax+left-right))*loss, -5.6*UNIT, 5.6*UNIT)
            b.vy = clamp((b.vy+dt*(b.ay+top-bottom))*loss, -5.6*UNIT, 5.6*UNIT)
            b.x += dt*b.vx
            b.y += dt*b.vy
        # 防止快速摇动时球心相互穿过。
        for _ in range(3):
            for a, b in self.pairs:
                x, y = b.x-a.x, b.y-a.y
                limit = .60*(a.r+b.r)
                d2 = x*x+y*y
                if d2 >= limit*limit:
                    continue
                d = sqrt(d2)
                nx, ny = (x/d, y/d) if d else (1., 0.)
                shift = (limit-d)*.5
                f = .61*max(0., (a.vx-b.vx)*nx+(a.vy-b.vy)*ny)
                a.x -= nx*shift
                a.y -= ny*shift
                b.x += nx*shift
                b.y += ny*shift
                a.vx -= f*nx
                a.vy -= f*ny
                b.vx += f*nx
                b.vy += f*ny
            for b in self.drops:
                r = .47*b.r
                if b.x < r or b.x > W-r:
                    b.x = clamp(b.x, r, W-r)
                    b.vx *= -.32
                if b.y < r or b.y > H-r:
                    b.y = clamp(b.y, r, H-r)
                    b.vy *= -.32
        self.contacts()
        for b in self.drops:
            lost = 0.
            for _, _, cut, _ in b.planes:
                if cut < b.r:
                    c = clamp(cut/b.r, 0., 1.)
                    lost += acos(c)-c*sqrt(1-c*c)
            pressure = b.r*(1.52 if b.small else 1.51)*(1+min(.19, lost*.18))
            freq = 22 if b.small else 18
            b.rv += dt*((pressure-b.radius)*freq*freq-b.rv*freq*.81)
            b.radius += dt*b.rv
            scale = -.12/(sqrt(b.sx*b.sx+b.sy*b.sy)+6*UNIT)
            ax = scale*b.sx+.045*sin(b.phase+1.8*t)
            ay = scale*b.sy+.053*cos(b.phase*1.4+1.42*t)
            b.ux += dt*((ax-b.xx)*freq*freq-b.ux*freq*.67)
            b.uy += dt*((ay-b.xy)*freq*freq-b.uy*freq*.67)
            b.xx = clamp(b.xx+dt*b.ux, -.26, .26)
            b.xy = clamp(b.xy+dt*b.uy, -.26, .26)
