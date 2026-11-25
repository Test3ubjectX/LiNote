# LiNote application icon

The icon is the **Lucide `notepad-text`** glyph, drawn as a solid, bevelled object in
the muted orange of the app accent and set on a transparent canvas. There is no tile
behind it: the desktop panel already supplies a surface, and the bare glyph stays
legible on both light and dark panels.

The 3D look is built from three stacked copies of the outline inside the SVG, not from
a bitmap effect:

| Layer | Colour | Offset (viewBox units) | Role |
| --- | --- | --- | --- |
| Extrusion | `#7d4117` at 55% | `translate(0.55 0.7)` | dark lower-right side that gives thickness |
| Bevel | `#ffdcbc` at 70% | `translate(-0.34 -0.34)` | light top-left rim that catches the light |
| Face | `linearGradient` `#f3b98f` → `#d0854f` → `#a95a22` | — | the visible surface, shaded top-left to bottom-right |

A single `feDropShadow` sits on top of that stack. Depth lives in the shapes, so a
renderer that ignores SVG filters still shows a bevelled glyph — it only loses the
soft shadow.

- Source: https://lucide.dev/icons/notepad-text (lucide-static 1.80.0)
- Licence: ISC, © Lucide contributors. The licence notice is kept in the source SVG.
- Source vector in this directory: `notepad-text.svg`
- Installed sizes: `32x32.png`, `128x128.png`, `128x128@2x.png` (256), `icon.png` (512)

Regenerate the PNG set from the vector (ImageMagick with librsvg):

```bash
magick -background none notepad-text.svg -resize 32x32 32x32.png
magick -background none notepad-text.svg -resize 128x128 128x128.png
magick -background none notepad-text.svg -resize 256x256 128x128@2x.png
magick -background none notepad-text.svg -resize 512x512 icon.png
```

`src/ui/components/AppMark.tsx` draws the same layers inline for the mark at the start
of the tab strip, because the production CSP is `img-src 'none'`. Keep the two in sync;
`AppMark.test.tsx` fails if the shapes, bevel offsets or gradient drift apart.

The bevel is tuned to survive 16 px (the tab strip mark) and 32 px (the taskbar): the
offsets are in viewBox units, so they scale with the glyph, and no layer is blurred.
If you increase them, check the 16 px and 32 px renders — a heavier bevel turns the
spiral rings into a smudge at those sizes.

On Wayland the compositor picks the taskbar icon from the desktop entry that matches
the app id, not from the binary: see the `dev.linote.app.desktop` step in
[NATIVE_VERIFICATION.md](../../NATIVE_VERIFICATION.md).
