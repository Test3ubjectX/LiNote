# LiNote application icon

The icon is original artwork for this project: **two stacked sheets with a ribbon
marker**, in warm paper and ember tones on a transparent canvas. It is not derived
from a third-party glyph, so no icon licence notice applies.

| Element | Paint | Role |
| --- | --- | --- |
| Back sheet | `linearGradient` `#c06531` → `#8f4518`, rotated −6° | the page behind, which gives the stack its depth |
| Front sheet | `linearGradient` `#fffaf1` → `#f4e5d0` → `#e2cbb0` | the visible page, shaded top-left to bottom-right |
| Ribbon | `linearGradient` `#f2a471` → `#c2612c` | the bookmark that makes the silhouette recognisable |
| Outline | `#2b2119` | one dark line around every shape; it carries the icon on light panels |
| Rules | `#2b2119`, 3 units, round caps | two ruled lines, kept clear of the ribbon |

A single `feDropShadow` sits under the stack. Depth comes from the offset and the
gradients, so a renderer that ignores SVG filters still shows a stacked icon — it
only loses the soft shadow.

- Source vector in this directory: `linote.svg` (640 × 640, viewBox 0 0 64 64)
- Installed sizes: `32x32.png`, `128x128.png`, `128x128@2x.png` (256), `icon.png` (512)

Regenerate the PNG set from the vector (ImageMagick with librsvg):

```bash
magick -background none -depth 8 linote.svg -resize 32x32 32x32.png
magick -background none -depth 8 linote.svg -resize 128x128 128x128.png
magick -background none -depth 8 linote.svg -resize 256x256 128x128@2x.png
magick -background none -depth 8 linote.svg -resize 512x512 icon.png
```

`src/ui/components/AppMark.tsx` draws the same shapes inline for the mark at the start
of the tab strip, because the production CSP is `img-src 'none'`. Keep the two in sync;
`AppMark.test.tsx` fails if the shapes, layer order or paper gradient drift apart. The
mark uses heavier outlines than the packaged vector: at 16 px the scalable strokes
would turn into sub-pixel hairlines.

Check the 16 px tab-strip mark and the 32 px taskbar size after any change: the ribbon
is the first detail to merge into the sheet, and the back sheet must stay visible as a
separate edge rather than a dark border.

On Wayland the compositor picks the taskbar icon from the desktop entry that matches
the window's app id (`linote`, the binary name) through `StartupWMClass`, not from the
binary itself: see the desktop-entry step in
[NATIVE_VERIFICATION.md](../../docs/NATIVE_VERIFICATION.md).
