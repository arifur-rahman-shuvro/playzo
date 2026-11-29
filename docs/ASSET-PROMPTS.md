# PLAYZO photorealistic asset prompts

Generate with any top image model (Midjourney v7, Imagen/Gemini, GPT image, Flux 1.1 Pro / Flux Kontext).
Attach the results in the Claude chat using the **exact file names** below. Claude resizes, converts to WebP/PNG,
and commits them. Generate larger than needed (about 2x) and keep the aspect ratio.

Global look (put at the start of every prompt):
> Photorealistic, premium consumer-technology aesthetic, dark near-black blue environment (#0B0D12), soft violet (#8B7CFF)
> and cool blue rim lighting, shallow depth of field, real materials (polished glass, anodized aluminium, matte ceramic,
> brushed metal), natural imperfections, subtle film grain, 85mm lens, f/1.8, studio product photography, high dynamic range.

Global negatives (add where the tool supports it):
> no text, no letters, no logos, no watermark, no people, no hands, no existing game characters or consoles, no cartoon
> look, no 3D-render look, no plastic sheen, no neon overload, no oversaturation.

---

## 1. `hero-playzo.webp` (final 1920×1100; generate 16:9 or 3:2, at least 2560 wide)

> Global look. Hero banner. A cluster of precision-made tabletop game objects floating or resting on a dark glossy
> surface: translucent glass dice with crisp internal refraction, a polished obsidian cube, a matte ceramic tile, a small
> brushed-aluminium sphere. Visual mass on the RIGHT 55% of the frame, LEFT 40% left dark and nearly empty (negative space
> for a heading and button). Violet rim light from the upper right, cool blue fill from below left, soft reflections on the
> surface, faint volumetric haze. Cinematic, calm, expensive. No text. 16:9.

## 2. `og-cover-bg` (final 1200×630; Claude adds the exact "PLAYZO / Open. Play. Enjoy." text in code)

> Global look. Social-share background. The same family of glass, obsidian and ceramic game objects, smaller, grouped on the
> RIGHT third, with the LEFT two thirds dark and clean for large text. Subtle violet glow, soft surface reflection.
> Do not render any text. 1.91:1.

Send it as `og-cover-bg.png`. Text is added by code, because image models garble lettering.

## 3. `empty-library.webp` (final 1000×700; generate 10:7)

> Global look. An empty premium display shelf or tray in a dark room, lit from above by a soft violet spotlight, with a
> single blank matte ceramic tile resting at the centre and one translucent glass die slightly off to the side. Calm,
> minimal, communicates "nothing here yet" without looking sad or broken. Centered composition with generous empty space.
> No text.

## 4. Per-game thumbnail template (Phase 3; final 1280×800; 16:10)

Replace `<GAME>` with a physical, real-world description of the game. Never use another game's art, characters or logos.

> Global look. Hero still-life for a mini-game called "<GAME>": <the game's real-world objects, e.g. the physical board and
> pieces, cards, tiles, or the key objects of the game>, arranged as an elegant product shot on a dark surface, centered,
> strong silhouette readable at 320 px wide, violet and blue rim light. No text, no UI, no logos. 16:10.

File name: `public/assets/games/<slug>/thumb.webp` (send as `<slug>-thumb.png`).

---

## Checklist before sending

- [ ] Exact file name as written above
- [ ] No text, logos, watermarks or people in the image
- [ ] Left side of the hero is dark and empty
- [ ] At least 2x the final width, PNG or high-quality JPG/WebP
- [ ] Palette matches: near-black blue background, violet and blue light only
