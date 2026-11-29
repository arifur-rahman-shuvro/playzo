"""Grade the raw Blender renders into the shipped source images (design-src/photoreal/*.webp).

Usage: python3 scripts/blender/post_process.py <hero|og|empty> <raw.png> <out.webp>

Adds what a path tracer does not: a soft violet haze, vignette, guaranteed dark/empty text side
(hero + og), and fine film grain. Output is already at its final pixel size (hero 1920x1100,
og 1200x630, empty 1000x700); `scripts/generate-assets.mjs` only re-encodes it.
"""
import sys

import numpy as np
from PIL import Image

kind, raw, out = sys.argv[1], sys.argv[2], sys.argv[3]
FINAL = {"hero": (1920, 1100), "og": (1200, 630), "empty": (1000, 700)}[kind]

img = Image.open(raw).convert("RGB").resize(FINAL, Image.LANCZOS)
a = np.asarray(img).astype(np.float32) / 255.0
h, w, _ = a.shape
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
x, y = xx / (w - 1), yy / (h - 1)


def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def glow(cx, cy, rx, ry):
    return np.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2))


# Violet + blue haze (volumetric feel), added in linear-ish space at low strength.
if kind in ("hero", "og"):
    cx = 0.74 if kind == "hero" else 0.83
    a += glow(cx, 0.42, 0.28, 0.4)[..., None] * np.array([0.050, 0.030, 0.105], np.float32)
    a += glow(cx - 0.12, 0.95, 0.35, 0.22)[..., None] * np.array([0.010, 0.025, 0.060], np.float32)
else:
    a += glow(0.5, 0.5, 0.4, 0.34)[..., None] * np.array([0.035, 0.022, 0.075], np.float32)

# Keep the text side dark and clean.
if kind == "hero":
    a *= (0.30 + 0.70 * smooth(0.22, 0.58, x))[..., None]
elif kind == "og":
    a *= (0.25 + 0.75 * smooth(0.45, 0.72, x))[..., None]

# Vignette.
r = np.sqrt(((x - 0.5) / 0.75) ** 2 + ((y - 0.5) / 0.8) ** 2)
a *= (1.0 - 0.55 * smooth(0.45, 1.15, r))[..., None]

# Brand floor: never darker/bluer than the near-black blue background (#0B0D12 ~ 0.043, 0.051, 0.071) at the edges.
floor = np.array([0.020, 0.023, 0.036], np.float32)
a = np.maximum(a, floor)

# Film grain (luma-weighted, deterministic).
rng = np.random.default_rng(7)
g = rng.normal(0, 0.011, (h, w, 1)).astype(np.float32)
lum = a.mean(axis=2, keepdims=True)
a += g * (0.4 + 0.9 * (1 - np.abs(lum - 0.4)))

a = np.clip(a, 0, 1)
Image.fromarray((a * 255 + 0.5).astype(np.uint8)).save(out, "WEBP", quality=92, method=6)
print("saved", out, FINAL)
