#!/usr/bin/env python3
"""
XQVIO — 3D promotional video renderer
======================================
A pure-Python (numpy + Pillow) software 3D renderer. No Blender / browser needed.

It renders a 20-second, 1280x720, 30fps promo:
  0:00-0:05  Voxel "XQVIO" logo assembles out of hundreds of flying cubes
  0:05-0:10  Camera orbits the logo + glowing orbital rings.
             INNOVATE. CREATE. ACCELERATE.
  0:10-0:15  "YOUR VISION. AMPLIFIED."
  0:15-0:20  Final lockup — logo, xqvio.com pill button, tagline end card
Plus a synthesized synthwave backing track (numpy) muxed into the MP4.

>>> EDIT THE BRAND COPY HERE <<<
Everything on screen comes from the CONFIG block below. Change the tagline,
words, colours or duration, then re-run:

    pip install pillow numpy imageio imageio-ffmpeg
    python3 render_promo.py              # full render -> output/xqvio-promo.mp4
    python3 render_promo.py --preview    # quick stills -> preview_frames/
"""

import argparse
import math
import os
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

# -----------------------------------------------------------------------------#
# CONFIG — edit me
# -----------------------------------------------------------------------------#
BRAND = "XQVIO"
DOMAIN = "xqvio.com"

INTRO_LINE = "PRESENTING"                      # 0:01-0:03
WORD_SEQUENCE = ["INNOVATE.", "CREATE.", "ACCELERATE."]   # 0:05-0:10
SCENE3_LINES = ["YOUR VISION.", "AMPLIFIED."]  # 0:10-0:15
SCENE3_SUB = "Explore what's next"
FINAL_TAGLINE = "THE FUTURE, RENDERED IN 3D"   # end card

W, H = 1280, 720
FPS = 30
DURATION = 20.0  # seconds

# Brand palette (RGB). Gradient runs left -> right across the logo.
COLOR_CYAN = np.array([0, 229, 255], dtype=float)
COLOR_VIOLET = np.array([124, 77, 255], dtype=float)
COLOR_MAGENTA = np.array([255, 64, 200], dtype=float)
BG_TOP = np.array([7, 5, 24], dtype=float)
BG_BOTTOM = np.array([3, 2, 10], dtype=float)

FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "output")
PREVIEW_DIR = os.path.join(HERE, "preview_frames")

# -----------------------------------------------------------------------------#
# Small math helpers
# -----------------------------------------------------------------------------#
def clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)

def smoothstep(x):
    x = clamp01(x)
    return x * x * (3 - 2 * x)

def ease_out_cubic(x):
    x = np.clip(x, 0.0, 1.0)
    return 1 - (1 - x) ** 3

def ease_out_back(x, s=1.45):
    x = np.clip(x, 0.0, 1.0)
    return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2

def fade_curve(t, t_in, t_in_end, t_out_start, t_out_end):
    """0..1 alpha: fades in, holds, fades out."""
    a = smoothstep((t - t_in) / max(1e-6, t_in_end - t_in))
    b = 1.0 - smoothstep((t - t_out_start) / max(1e-6, t_out_end - t_out_start))
    return clamp01(min(a, b))

def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=float)

def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=float)

def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=float)

def keyframes(t, keys):
    """Cosine-interpolate scalar keyframes [(time, value), ...]."""
    if t <= keys[0][0]:
        return keys[0][1]
    if t >= keys[-1][0]:
        return keys[-1][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t0 <= t <= t1:
            u = (t - t0) / max(1e-6, t1 - t0)
            u = 0.5 - 0.5 * math.cos(math.pi * u)
            return v0 + (v1 - v0) * u
    return keys[-1][1]

# -----------------------------------------------------------------------------#
# Voxel logo — 5x5 block letters for X Q V I O
# -----------------------------------------------------------------------------#
GLYPHS = {
    "X": ["10001", "01010", "00100", "01010", "10001"],
    "Q": ["01110", "10001", "10001", "10101", "01101"],
    "V": ["10001", "10001", "10001", "01010", "00100"],
    "I": ["01110", "00100", "00100", "00100", "01110"],
    "O": ["01110", "10001", "10001", "10001", "01110"],
}

VOXEL_PITCH = 0.30
CUBE_HALF = 0.145

# cube corner offsets, faces (quads) + outward normals
CORNERS = np.array([
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1,  1], [1, -1,  1], [1, 1,  1], [-1, 1,  1],
], dtype=float)
FACES = [
    ((4, 5, 6, 7), (0, 0, 1)),     # front
    ((1, 0, 3, 2), (0, 0, -1)),    # back
    ((5, 1, 2, 6), (1, 0, 0)),     # right
    ((0, 4, 7, 3), (-1, 0, 0)),    # left
    ((7, 6, 2, 3), (0, 1, 0)),     # top
    ((0, 1, 5, 4), (0, -1, 0)),    # bottom
]
FACES_IDX = np.array([f[0] for f in FACES])
FACE_NORMALS = np.array([f[1] for f in FACES], dtype=float)
LIGHT_DIR = np.array([-0.45, 0.75, -0.65], dtype=float)
LIGHT_DIR /= np.linalg.norm(LIGHT_DIR)


def build_voxels(seed=7):
    """Return (final_pos, start_pos, colour, delay) per voxel."""
    rng = np.random.default_rng(seed)
    finals, starts, colours, delays = [], [], [], []
    letters = list(BRAND)
    total_w = len(letters) * 5 * VOXEL_PITCH + (len(letters) - 1) * VOXEL_PITCH
    for li, ch in enumerate(letters):
        glyph = GLYPHS[ch]
        x0 = -total_w / 2 + li * 6 * VOXEL_PITCH
        # colour gradient by letter position: cyan -> violet -> magenta
        u = li / max(1, len(letters) - 1)
        if u < 0.5:
            col = COLOR_CYAN + (COLOR_VIOLET - COLOR_CYAN) * (u * 2)
        else:
            col = COLOR_VIOLET + (COLOR_MAGENTA - COLOR_VIOLET) * ((u - 0.5) * 2)
        for row in range(5):
            for cc in range(5):
                if glyph[row][cc] != "1":
                    continue
                p = np.array([
                    x0 + cc * VOXEL_PITCH,
                    (2 - row) * VOXEL_PITCH,
                    0.0,
                ])
                # start: scattered in a shell around the target
                d = p / (np.linalg.norm(p) + 1e-6)
                start = p + d * rng.uniform(3.0, 6.5) + rng.normal(0, 1.1, 3)
                finals.append(p)
                starts.append(start)
                colours.append(col * rng.uniform(0.9, 1.05))
                delays.append(li * 0.35 + rng.uniform(0, 0.9))
    return (np.array(finals), np.array(starts),
            np.array(colours), np.array(delays))


# -----------------------------------------------------------------------------#
# Background, glow sprite, fonts
# -----------------------------------------------------------------------------#
def make_background():
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    v = yy / H
    img = BG_TOP[None, None, :] * (1 - v[:, :, None]) + BG_BOTTOM[None, None, :] * v[:, :, None]
    # central radial glows (violet upper-left, cyan lower-right)
    for cx, cy, amp, col in [(W * 0.38, H * 0.42, 46, COLOR_VIOLET),
                             (W * 0.66, H * 0.60, 34, COLOR_CYAN)]:
        d2 = ((xx - cx) ** 2 + (yy - cy) ** 2) / (380.0 ** 2)
        img += np.exp(-d2)[:, :, None] * col[None, None, :] * (amp / 255.0)
    # vignette
    d = np.sqrt(((xx - W / 2) / (W * 0.72)) ** 2 + ((yy - H / 2) / (H * 0.72)) ** 2)
    img *= (1 - 0.45 * np.clip(d - 0.55, 0, None) ** 1.5)[:, :, None]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB")


def make_glow_sprite(size=720, strength=1.0):
    yy, xx = np.mgrid[0:size, 0:size].astype(float)
    r = np.sqrt((xx - size / 2) ** 2 + (yy - size / 2) ** 2) / (size / 2)
    a = np.clip(np.exp(-(r ** 2) * 3.2) * 150 * strength, 0, 255).astype(np.uint8)
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[:, :, 0], arr[:, :, 1], arr[:, :, 2] = 90, 60, 255
    arr[:, :, 3] = a
    return Image.fromarray(arr, "RGBA")


_font_cache = {}
def font(size, bold=True):
    key = (size, bold)
    if key not in _font_cache:
        path = FONT_BOLD if bold else FONT_REG
        _font_cache[key] = ImageFont.truetype(path, size)
    return _font_cache[key]


def text_width(draw, text, fnt, tracking=0):
    if not text:
        return 0
    w = sum(draw.textlength(ch, font=fnt) for ch in text)
    return w + tracking * (len(text) - 1)


def draw_tracked_text(img, cx, cy, text, size, fill_rgba, tracking=6, bold=True, anchor="mm"):
    """Draw text centred at (cx, cy) with manual letter-spacing, alpha-blended."""
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    fnt = font(size, bold)
    tw = sum(d.textlength(ch, font=fnt) for ch in text) + tracking * (len(text) - 1)
    x = cx - tw / 2
    # shadow / glow pass
    for dx, dy, col in [(0, 3, (0, 0, 0, 110))]:
        xx = x
        for ch in text:
            d.text((xx + dx, cy + dy), ch, font=fnt, fill=col, anchor="lm" if anchor == "mm" else anchor)
            xx += d.textlength(ch, font=fnt) + tracking
    xx = x
    for ch in text:
        d.text((xx, cy), ch, font=fnt, fill=fill_rgba, anchor="lm" if anchor == "mm" else anchor)
        xx += d.textlength(ch, font=fnt) + tracking
    img.alpha_composite(layer)


# -----------------------------------------------------------------------------#
# Projection
# -----------------------------------------------------------------------------#
FOCAL = 850.0
def project(pts, dist):
    """pts Nx3 in view space (camera at -z looking +z). Returns (sx, sy, zc)."""
    zc = pts[:, 2] + dist
    zc = np.maximum(zc, 0.4)
    s = FOCAL / zc
    return W / 2 + pts[:, 0] * s, H / 2 - pts[:, 1] * s, zc


# -----------------------------------------------------------------------------#
# Scene pieces
# -----------------------------------------------------------------------------#
class Scene:
    def __init__(self):
        self.bg = make_background()
        self.glow = make_glow_sprite()
        self.v_finals, self.v_starts, self.v_colours, self.v_delays = build_voxels()
        rng = np.random.default_rng(42)
        self.particles = rng.uniform([-9, -5, -2], [9, 5, 12], size=(260, 3))
        self.particle_speed = rng.uniform(0.4, 1.6, size=260)
        self.particle_col = rng.choice(3, size=260, p=[0.55, 0.3, 0.15])
    # -- camera path ----------------------------------------------------------
    def camera(self, t):
        dist = keyframes(t, [(0, 12.5), (4, 9.0), (7.5, 9.2), (10, 9.6),
                             (13, 8.8), (16, 8.2), (20, 8.0)])
        ry = keyframes(t, [(0, -0.95), (4, -0.30), (7.5, 0.55), (10, 0.95),
                           (13, 0.35), (16, 0.02), (20, 0.0)])
        rx = keyframes(t, [(0, 0.38), (4, 0.18), (7.5, -0.10), (10, 0.22),
                           (13, 0.10), (16, 0.04), (20, 0.03)])
        return dist, ry, rx

    # -- floor grid -----------------------------------------------------------
    def draw_floor(self, img, t, dist):
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        y_floor = -2.0
        move = (t * 1.4) % 1.5
        # lines across (constant z, moving toward viewer)
        for i in range(-2, 10):
            z = i * 1.5 - move + 1.0
            pts = np.array([[-9, y_floor, z], [9, y_floor, z]])
            sx, sy, _ = project(pts, dist)
            fade = max(0.0, 1 - abs(z - 4) / 11)
            col = (0, int(110 * fade) + 18, int(160 * fade) + 30, int(200 * fade) + 30)
            d.line([(sx[0], sy[0]), (sx[1], sy[1])], fill=col, width=2)
        # lines along (constant x)
        xs = np.arange(-9, 9.1, 1.5)
        a = np.array([[x, y_floor, -2.0] for x in xs])
        b = np.array([[x, y_floor, 11.0] for x in xs])
        sxa, sya, _ = project(a, dist)
        sxb, syb, _ = project(b, dist)
        for i in range(len(xs)):
            d.line([(sxa[i], sya[i]), (sxb[i], syb[i])], fill=(0, 60, 95, 110), width=1)
        img.alpha_composite(layer)

    # -- particles ------------------------------------------------------------
    def draw_particles(self, img, t, dist):
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        p = self.particles.copy()
        p[:, 2] = -2 + np.mod(p[:, 2] + 2 + t * self.particle_speed, 14.0)
        sx, sy, zc = project(p, dist)
        palette = [(160, 240, 255), (170, 150, 255), (255, 170, 240)]
        for i in range(len(p)):
            if sx[i] < -10 or sx[i] > W + 10 or sy[i] < -10 or sy[i] > H + 10:
                continue
            r = float(np.clip(3.2 - zc[i] * 0.18, 0.8, 3.0))
            bright = float(np.clip(1.25 - zc[i] * 0.06, 0.25, 1.0))
            c = palette[self.particle_col[i]]
            col = tuple(int(v * bright) for v in c) + (int(220 * bright),)
            d.ellipse([sx[i] - r, sy[i] - r, sx[i] + r, sy[i] + r], fill=col)
        img.alpha_composite(layer)

    # -- orbital rings ----------------------------------------------------------
    def draw_rings(self, img, t, dist, logo_y):
        # fade in after assembly, fade out again so the end card is clean
        appear = smoothstep((t - 3.6) / 1.4) * (1.0 - smoothstep((t - 14.2) / 1.4))
        if appear <= 0:
            return
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        for ring_i, (radius, tilt_x, tilt_z, speed, col) in enumerate([
                (2.90, 1.15, 0.30, 0.55, (0, 225, 255)),
                (3.35, 1.55, -0.45, -0.4, (150, 90, 255))]):
            ang = np.linspace(0, 2 * np.pi, 90, endpoint=False)
            pts = np.stack([radius * np.cos(ang), np.zeros_like(ang), radius * np.sin(ang)], axis=1)
            R = rot_x(tilt_x + 0.12 * math.sin(t * 0.4 + ring_i)) @ rot_z(tilt_z) @ rot_y(t * speed * 0.25)
            pts = pts @ R.T
            pts[:, 1] += logo_y
            sx, sy, zc = project(pts, dist)
            # draw far-to-near segments
            order = np.argsort(-zc[:-1])
            for i in order:
                j = (i + 1) % len(pts)
                fade = appear * float(np.clip(1.15 - zc[i] * 0.055, 0.15, 1.0))
                c = tuple(int(v * fade) for v in col) + (int(230 * fade),)
                d.line([(sx[i], sy[i]), (sx[j], sy[j])], fill=c, width=3)
            # orbiting comet dot
            ca = t * speed * 1.6 + ring_i * 2.1
            cp = np.array([[radius * math.cos(ca), 0, radius * math.sin(ca)]]) @ R.T
            cp[0, 1] += logo_y
            csx, csy, _ = project(cp, dist)
            r = 7
            d.ellipse([csx[0]-r, csy[0]-r, csx[0]+r, csy[0]+r], fill=col + (int(255 * appear),))
        img.alpha_composite(layer)

    # -- voxel logo ----------------------------------------------------------
    def draw_logo(self, img, t, dist, cam_ry, cam_rx):
        # per-voxel assembly
        local_t = (t - self.v_delays) / 1.7
        e_cubic = ease_out_cubic(local_t)
        pos = self.v_starts + (self.v_finals - self.v_starts) * e_cubic[:, None]
        arc = np.sin(np.clip(local_t, 0, 1) * np.pi) * 0.35
        pos[:, 2] += arc * 0.4
        # gentle hover + final-scene settle
        settle = smoothstep((t - 14.5) / 1.5)
        bob = 0.10 * math.sin(t * 0.9) * (1 - 0.6 * settle)
        pos[:, 1] += bob
        # settle toward camera at the end, but keep a gentle sway so the
        # voxel depth (top/side faces) stays visible in the lockup
        ry = cam_ry * (1 - settle) + 0.10 * math.sin(t * 0.45) * (1 - settle) \
            + 0.085 * math.sin(t * 0.5) * settle
        rx = cam_rx + 0.05 * math.sin(t * 0.6) \
            + 0.045 * math.sin(t * 0.62 + 1.3) * settle
        R = rot_x(rx) @ rot_y(ry)
        pos_r = pos @ R.T
        # rotated cube corners: (voxels, 8 corners, 3)
        corners = pos_r[:, None, :] + (CORNERS * CUBE_HALF) @ R.T
        sx, sy, zc = project(corners.reshape(-1, 3), dist)
        sx = sx.reshape(-1, 8); sy = sy.reshape(-1, 8); zc = zc.reshape(-1, 8)

        normals_r = FACE_NORMALS @ R.T          # 6 x 3 in view space
        face_light = 0.38 + 0.85 * np.maximum(0, normals_r @ LIGHT_DIR)
        face_visible = normals_r[:, 2] < 0.02   # faces pointing at camera

        polys = []
        n_vox = len(pos)
        for fi in range(6):
            if not face_visible[fi]:
                continue
            idx = FACES_IDX[fi]
            depth = zc[:, idx].mean(axis=1)
            shade = face_light[fi]
            cols = np.clip(self.v_colours * shade, 0, 255).astype(int)
            outl = np.clip(self.v_colours * shade * 0.55, 0, 255).astype(int)
            for vi in range(n_vox):
                if local_t[vi] < -0.6:   # not spawned yet (before its delay window)
                    continue
                pts = [(float(sx[vi, k]), float(sy[vi, k])) for k in idx]
                polys.append((float(depth[vi]),
                              tuple(cols[vi]) + (255,),
                              tuple(outl[vi]) + (255,),
                              pts))
        polys.sort(key=lambda p: -p[0])  # far first
        d = ImageDraw.Draw(img)
        for _, fill, outline, pts in polys:
            d.polygon(pts, fill=fill, outline=outline)
        return bob

    # -- full frame ----------------------------------------------------------
    def render(self, t):
        img = self.bg.copy().convert("RGBA")
        dist, cam_ry, cam_rx = self.camera(t)

        # soft glow behind logo (grows as it assembles, pulses at the end)
        glow_a = 0.35 + 0.65 * smoothstep(t / 4.0)
        if t > 16:
            glow_a *= 1.0 + 0.18 * math.sin((t - 16) * 2.2)
        glow = self.glow.copy()
        ga = np.array(glow)[:, :, 3].astype(float) * glow_a
        glow.putalpha(Image.fromarray(ga.astype(np.uint8)))
        gs = int(560 + 90 * smoothstep(t / 5.0))
        glow_r = glow.resize((gs, gs), Image.BILINEAR)
        img.alpha_composite(glow_r, (W // 2 - gs // 2, H // 2 - gs // 2 - 10))

        self.draw_floor(img, t, dist)
        bob = self.draw_logo(img, t, dist, cam_ry, cam_rx)
        self.draw_rings(img, t, dist, logo_y=bob)
        self.draw_particles(img, t, dist)

        # cinematic letterbox bars
        d = ImageDraw.Draw(img)
        d.rectangle([0, 0, W, 34], fill=(0, 0, 0, 255))
        d.rectangle([0, H - 34, W, H], fill=(0, 0, 0, 255))

        self.draw_overlays(img, t)
        return img.convert("RGB")

    # -- 2D marketing copy ----------------------------------------------------
    def draw_overlays(self, img, t):
        # small persistent brand mark, top-left, after intro
        a = fade_curve(t, 3.8, 4.6, 19.4, 20.0)
        if a > 0:
            layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
            dd = ImageDraw.Draw(layer)
            dd.text((36, 52), BRAND, font=font(22, True), fill=(140, 230, 255, int(170 * a)))
            dd.text((36 + dd.textlength(BRAND, font=font(22, True)) + 10, 52), DOMAIN,
                    font=font(22, False), fill=(255, 255, 255, int(150 * a)))
            img.alpha_composite(layer)

        # scene 1: PRESENTING
        a = fade_curve(t, 0.9, 1.7, 3.1, 3.9)
        if a > 0:
            draw_tracked_text(img, W / 2, 618, INTRO_LINE, 26,
                              (170, 235, 255, int(230 * a)), tracking=14)

        # scene 2: the three words, popping one at a time
        starts = [5.3, 6.8, 8.3]
        for i, word in enumerate(WORD_SEQUENCE):
            a = fade_curve(t, starts[i], starts[i] + 0.25, starts[i] + 1.25, starts[i] + 1.55)
            if a <= 0:
                continue
            pop = ease_out_back((t - starts[i]) / 0.45)
            size = int(74 * max(0.6, pop))
            col = [(0, 229, 255), (170, 130, 255), (255, 110, 220)][i]
            draw_tracked_text(img, W / 2, 612, word, size,
                              col + (int(255 * a),), tracking=6)

        # scene 3: YOUR VISION. / AMPLIFIED.
        a = fade_curve(t, 10.4, 11.2, 14.4, 15.2)
        if a > 0:
            draw_tracked_text(img, W / 2, 546, SCENE3_LINES[0], 52,
                              (255, 255, 255, int(255 * a)), tracking=5)
            draw_tracked_text(img, W / 2, 602, SCENE3_LINES[1], 52,
                              (0, 225, 255, int(255 * a)), tracking=5)
            a2 = fade_curve(t, 11.6, 12.4, 14.4, 15.2)
            if a2 > 0:
                draw_tracked_text(img, W / 2, 646, SCENE3_SUB, 25,
                                  (200, 215, 255, int(220 * a2)), tracking=3, bold=False)

        # scene 4: end-card lockup
        a = fade_curve(t, 15.8, 16.9, 99, 100)
        if a > 0:
            # pill button with the domain
            label = DOMAIN
            fnt = font(40, True)
            tmp = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
            tw = tmp.textlength(label, font=fnt)
            pw, ph = int(tw + 88), 72
            x0, y0 = W // 2 - pw // 2, 540
            layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
            dd = ImageDraw.Draw(layer)
            dd.rounded_rectangle([x0 - 6, y0 - 6, x0 + pw + 6, y0 + ph + 6], radius=40,
                                 fill=(0, 200, 255, int(70 * a)))
            dd.rounded_rectangle([x0, y0, x0 + pw, y0 + ph], radius=38,
                                 fill=(124, 77, 255, int(255 * a)))
            dd.text((W / 2, y0 + ph / 2 + 2), label, font=fnt,
                    fill=(255, 255, 255, int(255 * a)), anchor="mm")
            img.alpha_composite(layer)
            draw_tracked_text(img, W / 2, 652, FINAL_TAGLINE, 24,
                              (170, 230, 255, int(240 * a)), tracking=9)


# -----------------------------------------------------------------------------#
# Synthesized backing track (synthwave loop, 20 s)
# -----------------------------------------------------------------------------#
def make_music(path, duration=DURATION, sr=44100):
    n = int(duration * sr)
    t = np.arange(n) / sr
    out = np.zeros(n)
    # Am - F - C - G, 2.5 s each, repeated
    chords = [(110.0, [220.0, 261.63, 329.63]),    # Am
              (87.31, [174.61, 220.0, 261.63]),    # F
              (130.81, [261.63, 329.63, 392.0]),   # C
              (98.0, [196.0, 246.94, 293.66])]     # G
    seg = duration / 8
    rng = np.random.default_rng(3)
    noise = rng.standard_normal(n)
    for s in range(8):
        root, tones = chords[s % 4]
        t0, t1 = s * seg, (s + 1) * seg
        m = (t >= t0) & (t < t1)
        lt = t[m] - t0
        env = np.minimum(1, lt / 0.4) * np.minimum(1, (seg - lt) / 0.25 + 0.15)
        for f in tones:  # pad
            out[m] += 0.055 * env * (np.sin(2 * np.pi * f * t[m]) +
                                     0.4 * np.sin(2 * np.pi * f * 2 * t[m]))
        out[m] += 0.10 * env * np.sin(2 * np.pi * root * t[m])  # bass root
        # arpeggio plucks, 8ths
        for k in range(8):
            at = t0 + k * seg / 8
            f = tones[k % 3] * (2 if k in (3, 6) else 1)
            idx = (t >= at) & (t < at + 0.28)
            lt2 = t[idx] - at
            out[idx] += 0.07 * np.exp(-lt2 * 9) * np.sin(2 * np.pi * f * t[idx])
    # kick on quarters (~116 bpm), hats on off-beats
    beat = 60 / 116
    for bstart in np.arange(0.25, duration, beat):
        idx = (t >= bstart) & (t < bstart + 0.22)
        lt = t[idx] - bstart
        freq = 110 * np.exp(-lt * 18) + 42
        out[idx] += 0.32 * np.exp(-lt * 10) * np.sin(2 * np.pi * np.cumsum(freq) / sr)
        hstart = bstart + beat / 2
        idx = (t >= hstart) & (t < hstart + 0.07)
        lt = t[idx] - hstart
        hp = np.diff(noise[idx], prepend=0)
        out[idx] += 0.05 * np.exp(-lt * 55) * hp
    # intro whoosh + end swell
    idx = t < 3.2
    out[idx] += 0.10 * (t[idx] / 3.2) * noise[idx] * np.sin(np.pi * np.clip(t[idx] / 3.2, 0, 1))
    # master fades + normalize
    fade_in = np.clip(t / 0.6, 0, 1)
    fade_out = np.clip((duration - t) / 1.4, 0, 1)
    out *= fade_in * fade_out
    out *= 0.85 / (np.max(np.abs(out)) + 1e-9)
    stereo = np.stack([out, out * 0.97], axis=1)
    pcm = (stereo * 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return path


# -----------------------------------------------------------------------------#
# Renders
# -----------------------------------------------------------------------------#
def render_preview():
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    scene = Scene()
    times = [0.4, 2.0, 3.8, 6.2, 8.9, 12.0, 14.2, 17.5, 19.4]
    paths = []
    for tt in times:
        frame = scene.render(tt)
        p = os.path.join(PREVIEW_DIR, f"frame_{tt:05.2f}s.png")
        frame.save(p)
        paths.append(p)
        print("preview", p)
    # contact sheet 3x3
    sheet = Image.new("RGB", (W * 3 // 2, H * 3 // 2), (0, 0, 0))
    for i, p in enumerate(paths):
        th = Image.open(p).resize((W // 2, H // 2))
        sheet.paste(th, ((i % 3) * W // 2, (i // 3) * H // 2))
    sheet_path = os.path.join(PREVIEW_DIR, "contact_sheet.png")
    sheet.save(sheet_path)
    print("contact sheet:", sheet_path)


def render_full():
    import imageio
    import imageio_ffmpeg
    os.makedirs(OUT_DIR, exist_ok=True)
    scene = Scene()
    silent = os.path.join(OUT_DIR, "_silent.mp4")
    final = os.path.join(OUT_DIR, "xqvio-promo.mp4")
    poster_t = 18.6
    poster_frame = int(poster_t * FPS)

    writer = imageio.get_writer(
        silent, fps=FPS, codec="libx264",
        ffmpeg_params=["-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p",
                       "-movflags", "+faststart"])
    total = int(DURATION * FPS)
    for i in range(total):
        t = i / FPS
        frame = scene.render(t)
        if i == poster_frame:
            frame.save(os.path.join(OUT_DIR, "poster.png"))
        writer.append_data(np.asarray(frame))
        if i % 60 == 0:
            print(f"frame {i}/{total}  t={t:.1f}s", flush=True)
    writer.close()

    print("synthesizing music...")
    music = os.path.join(OUT_DIR, "_music.wav")
    make_music(music)
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run([ffmpeg, "-y", "-v", "error", "-i", silent, "-i", music,
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
                    "-shortest", "-movflags", "+faststart", final], check=True)
    print("DONE ->", final)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", action="store_true", help="render still frames only")
    args = ap.parse_args()
    if args.preview:
        render_preview()
    else:
        render_full()
