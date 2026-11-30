"""Procedural PBR textures for Mini Ping Pong (no external assets).

Usage: python3 scripts/blender/pingpong_textures.py <out_dir>
Writes WebP textures at 2K/1K (tex/*.webp). Deterministic (fixed seeds).
Table playing surface: 1.525 m x 2.74 m, u = width, v = length. Lines per ITTF: 20 mm borders, 3 mm centre line.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(42)


def save(arr, name, size_variants=(None,), q=90, mode="RGB"):
    img = Image.fromarray(np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8), mode)
    for scale in size_variants:
        im = img if scale is None else img.resize((img.width // scale, img.height // scale), Image.LANCZOS)
        suffix = "" if scale is None else f"-{img.width // scale}"
        im.save(out / f"{name}{suffix}.webp", "WEBP", quality=q, method=6)


def blur_noise(h, w, sigma, amp):
    n = rng.normal(0, 1, (h, w)).astype(np.float32)
    im = Image.fromarray(((n - n.min()) / (n.max() - n.min()) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(sigma))
    a = np.asarray(im).astype(np.float32) / 255.0
    return (a - a.mean()) / (a.std() + 1e-6) * amp


def srgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


# ---------------- Table top: 1152 x 2048 (u=width, v=length) ----------------
W, L = 1152, 2048
ppm = W / 1.525  # pixels per metre (same on both axes: 2048/2.74 = 747 ~ 1152/1.525 = 755)
base = srgb("#0f3f73")  # matte tournament blue
col = np.tile(base, (L, W, 1))
col += blur_noise(L, W, 18, 0.004)[..., None]  # broad mottling (very subtle)
col += blur_noise(L, W, 1.2, 0.006)[..., None]  # fine grain
# soft top-light sheen (very subtle), stronger toward centre
yy, xx = np.mgrid[0:L, 0:W].astype(np.float32)
col *= (0.96 + 0.06 * np.exp(-(((xx / W - 0.5) / 0.6) ** 2 + ((yy / L - 0.5) / 0.7) ** 2)))[..., None]
white = srgb("#f1f0ea")
mask = np.zeros((L, W), np.float32)
b = int(round(0.020 * W / 1.525))  # 20 mm
mask[:, :b] = 1
mask[:, -b:] = 1
mask[:b, :] = 1
mask[-b:, :] = 1
cw = max(2, int(round(0.003 * W / 1.525)))  # 3 mm centre line along length
mask[:, W // 2 - cw // 2 : W // 2 - cw // 2 + cw] = 1
mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255.0
line_col = white + blur_noise(L, W, 1.0, 0.006)[..., None]
col = col * (1 - mask[..., None]) + line_col * mask[..., None]
save(col, "table-top-color", (None, 2))

rough = 0.62 + blur_noise(L, W, 1.5, 0.05) + blur_noise(L, W, 14, 0.04)
rough = np.where(mask > 0.5, rough - 0.05, rough)
orm = np.stack([np.ones((L, W), np.float32), np.clip(rough, 0.35, 0.9), np.zeros((L, W), np.float32)], -1)
save(orm, "table-top-orm", (None, 2))

# Fine "orange-peel" normal map from height noise
hgt = blur_noise(L, W, 1.0, 1.0) * 0.5 + blur_noise(L, W, 3.0, 1.0) * 0.5
gx = np.gradient(hgt, axis=1) * 0.6
gy = np.gradient(hgt, axis=0) * 0.6
nz = np.ones_like(gx)
ln = np.sqrt(gx**2 + gy**2 + nz**2)
gx *= 0.5; gy *= 0.5
ln = np.sqrt(gx**2 + gy**2 + nz**2)
normal = np.stack([-gx / ln, -gy / ln, nz / ln], -1) * 0.5 + 0.5
save(normal, "table-top-normal", (None, 2))

# ---------------- Net mesh (alpha-tested): 2048 x 192 ----------------
NW, NH = 2048, 192
net = np.zeros((NH, NW), np.float32)
cell = 14  # px per mesh cell
for x in range(0, NW, cell):
    net[:, x : x + 2] = 1
for y in range(0, NH, cell):
    net[y : y + 2, :] = 1
net = np.asarray(Image.fromarray((net * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))).astype(np.float32) / 255.0
rgba = np.zeros((NH, NW, 4), np.float32)
rgba[..., :3] = 0.07
rgba[..., 3] = np.clip(net * 1.4, 0, 1)
Image.fromarray((rgba * 255).astype(np.uint8), "RGBA").save(out / "net-alpha.webp", "WEBP", quality=90, method=6)

# ---------------- Paddle ----------------
S = 1024
# wood grain (blade edge + handle)
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
grain = np.sin(xx * 0.09 + blur_noise(S, S, 25, 3.0) + blur_noise(S, S, 4, 0.6)) * 0.5 + 0.5
wood = np.stack([0.66 - 0.18 * grain, 0.46 - 0.15 * grain, 0.27 - 0.10 * grain], -1)
wood += blur_noise(S, S, 1.0, 0.012)[..., None]
save(wood, "paddle-wood-color", (None, 2))


def rubber(name, hexcol):
    c = srgb(hexcol)
    a = np.tile(c, (S, S, 1)) + blur_noise(S, S, 1.0, 0.010)[..., None]
    # inverted pimples: hex dot grid 22 px pitch
    pitch = 22.0
    row = (yy / (pitch * 0.866)).astype(np.int32)
    ox = np.where(row % 2 == 0, 0.0, pitch / 2)
    cx = ((xx + ox) % pitch) - pitch / 2
    cy = (yy % (pitch * 0.866)) - pitch * 0.433
    d = np.sqrt(cx**2 + cy**2)
    h = np.clip(1 - d / (pitch * 0.40), 0, 1) ** 0.6  # dimple depth
    gx = np.gradient(h, axis=1) * 3.0
    gy = np.gradient(h, axis=0) * 3.0
    nz = np.ones_like(gx)
    ln = np.sqrt(gx**2 + gy**2 + nz**2)
    n = np.stack([gx / ln, gy / ln, nz / ln], -1) * 0.5 + 0.5
    a *= (1 - 0.18 * h)[..., None]
    save(a, f"paddle-{name}-color", (None, 2))
    save(n, f"paddle-{name}-normal", (None, 2))


rubber("red", "#a8101b")
rubber("black", "#0e0e10")

# ---------------- Ball (equirect 1024 x 512) ----------------
BW, BH = 1024, 512
ball = np.tile(srgb("#f3f0e6"), (BH, BW, 1)) + blur_noise(BH, BW, 1.0, 0.004)[..., None]
# Spin-readable marks: 6 small violet dots at +-x,+-y,+-z + a small ring at +z (original mark, no brand).
violet = srgb("#6d5be6")
v, u = np.mgrid[0:BH, 0:BW].astype(np.float32)
lon = (u / BW) * 2 * np.pi - np.pi
lat = np.pi / 2 - (v / BH) * np.pi
px = np.cos(lat) * np.sin(lon)
py = np.sin(lat)
pz = np.cos(lat) * np.cos(lon)
P = np.stack([px, py, pz], -1)
for axis in [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, -1)]:
    dotp = P @ np.array(axis, np.float32)
    m = np.clip((dotp - 0.975) / 0.012, 0, 1)
    ball = ball * (1 - m[..., None]) + violet * m[..., None]
ring = np.abs(np.arccos(np.clip(P @ np.array([0, 0, 1], np.float32), -1, 1)) - 0.20)
m = np.clip(1 - ring / 0.025, 0, 1)
ball = ball * (1 - m[..., None]) + violet * m[..., None]
save(ball, "ball-color", (None,), q=92)

print("textures written to", out, sorted(p.name for p in out.glob("*.webp")))
