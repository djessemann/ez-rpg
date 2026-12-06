#!/usr/bin/env python3
"""NES sprite pipeline: reference -> text grid -> preview PNG/GIF -> CHR.

Grid file format (sprites.txt):
    palette 0F 16 27 30        # NES color indices for 0..3 (0 = transparent)
    frame idle_0               # width/height come from the rows below
    ....1111....
    ...122221...
    ...
    frame walk_0
    ...

Pixel chars: '.' = color 0 (transparent), '1' '2' '3' = palette colors 1-3.
Width and height must be multiples of 8.

Commands:
  quantize REF.png W H --pal 0F,16,27,30 [--name idle_0] [--bg auto|none|RRGGBB] [--nocrop]
      Shrink a reference image to W x H, snap to the 3 sprite colors, print a grid.
  preview sprites.txt OUT.png [--scale 8] [--gif OUT.gif] [--fps 8] [--onion] [--bg NN]
      Contact sheet: big with 8px tile grid, plus 1x and 3x. --bg = NES color index
      of the level background, so contrast is judged against the real game.
      --onion ghosts the previous frame. --gif plays the frames in file order.
  derive sprites.txt BASE NEW --move x0,y0,x1,y1,dx,dy [--move ...] [--flip]
      Append NEW = BASE with rectangular regions shifted. Keeps frames on-model.
  build sprites.txt OUT.chr [--inc OUT.inc] [--tall]
      Emit 2bpp CHR (tiles row-major per frame, frames in file order) and an
      .inc listing each frame's first tile and tile grid size. --tall orders
      tiles as top/bottom pairs for 8x16 sprite mode (PPUCTRL bit 5).
"""
import argparse, sys
from PIL import Image

NES = [int(h, 16) for h in (
 "7C7C7C 0000FC 0000BC 4428BC 940084 A80020 A81000 881400 503000 007800 006800 005800 004058 000000 000000 000000 "
 "BCBCBC 0078F8 0058F8 6844FC D800CC E40058 F83800 E45C10 AC7C00 00B800 00A800 00A844 008888 000000 000000 000000 "
 "F8F8F8 3CBCFC 6888FC 9878F8 F878F8 F85898 F87858 FCA044 F8B800 B8F818 58D854 58F898 00E8D8 787878 000000 000000 "
 "FCFCFC A4E4FC B8B8F8 D8B8F8 F8B8F8 F8A4C0 F0D0B0 FCE0A8 F8D878 D8F878 B8F8B8 B8F8D8 00FCFC F8D8F8 000000 000000").split()]
rgb = lambda c: ((c >> 16) & 255, (c >> 8) & 255, c & 255)

def load(path):
    pal, frames, cur = [0x0F, 0x16, 0x27, 0x30], {}, None
    for raw in open(path):
        line = raw.split("#")[0].rstrip()
        if not line.strip():
            continue
        tok = line.split()
        if tok[0] == "palette":
            pal = [int(t, 16) for t in tok[1:5]]
        elif tok[0] == "frame":
            cur = tok[1]; frames[cur] = []
        else:
            frames[cur].append(line.strip())
    for name, rows in frames.items():
        w = len(rows[0])
        assert all(len(r) == w for r in rows), f"{name}: ragged rows"
        assert w % 8 == 0 and len(rows) % 8 == 0, f"{name}: size {w}x{len(rows)} not a multiple of 8"
        assert set("".join(rows)) <= set(".123"), f"{name}: bad chars"
    return pal, frames

def idx(ch): return 0 if ch == "." else int(ch)

def render(rows, pal, scale, bg=(40, 40, 60), grid=False, onion=None):
    h, w = len(rows), len(rows[0])
    im = Image.new("RGB", (w * scale, h * scale), bg)
    px = im.load()
    for y in range(h):
        for x in range(w):
            i = idx(rows[y][x])
            col = rgb(NES[pal[i]]) if i else None
            if col is None and onion and idx(onion[y][x]):
                o = rgb(NES[pal[idx(onion[y][x])]])
                col = tuple((a + b * 2) // 3 for a, b in zip(o, bg))
            if col:
                for yy in range(scale):
                    for xx in range(scale):
                        px[x * scale + xx, y * scale + yy] = col
    if grid and scale >= 4:
        for y in range(h * scale):
            for x in range(w * scale):
                if x % (8 * scale) == 0 or y % (8 * scale) == 0:
                    px[x, y] = (90, 90, 120)
    return im

def cmd_quantize(a):
    pal = [int(t, 16) for t in a.pal.split(",")]
    src = Image.open(a.ref).convert("RGBA")
    bbox = src.getbbox()
    if a.bg == "auto":  # key out the corner color
        key = src.getpixel((0, 0))[:3]
    elif a.bg == "none":
        key = None
    else:
        key = rgb(int(a.bg, 16))
    if key:  # bounding box of everything that isn't background
        mask = Image.new("L", src.size, 0)
        px = src.load()
        mask.putdata([0 if px[x, y][3] < 128 or sum(abs(u - v) for u, v in zip(px[x, y][:3], key)) < 60
                      else 255 for y in range(src.height) for x in range(src.width)])
        bbox = mask.getbbox()
    if bbox and not a.nocrop:  # crop to the subject so it fills the sprite box
        src = src.crop(bbox)
        # pad (not stretch) to the target aspect: centered, feet on the bottom
        cw, ch = src.size
        tw, th = max(cw, round(ch * a.w / a.h)), max(ch, round(cw * a.h / a.w))
        canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
        canvas.paste(src, ((tw - cw) // 2, th - ch))
        src = canvas
    cols = [rgb(NES[p]) for p in pal[1:]]
    lum = lambda c: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
    darkest = min(range(3), key=lambda i: lum(cols[i]))

    def snap(px):  # one source pixel -> '.', or palette slot 0..2
        r, g, b, al = px
        if al < 128 or (key and sum(abs(p - q) for p, q in zip((r, g, b), key)) < 60):
            return None
        # match on luminance first (keeps light/dark structure), hue second
        return min(range(3), key=lambda i: abs(lum(cols[i]) - lum((r, g, b))) * 2
                   + sum(abs(p - q) for p, q in zip(cols[i], (r, g, b))) / 3)

    # Snap every source pixel, then take a vote per target pixel. Voting (not
    # averaging) avoids muddy in-between colors at edges. The darkest color wins
    # if it covers 30%+ of the block, so outlines and eyes survive the shrink.
    sw, sh = src.size
    out = []
    for y in range(a.h):
        row = ""
        for x in range(a.w):
            votes = {}
            for sy in range(y * sh // a.h, max(y * sh // a.h + 1, (y + 1) * sh // a.h)):
                for sx in range(x * sw // a.w, max(x * sw // a.w + 1, (x + 1) * sw // a.w)):
                    k = snap(src.getpixel((sx, sy)))
                    votes[k] = votes.get(k, 0) + 1
            total = sum(votes.values())
            if votes.get(None, 0) > total * 0.6:
                row += "."
            elif votes.get(darkest, 0) >= total * 0.3:
                row += str(darkest + 1)
            else:
                votes.pop(None, None)
                row += str(max(votes, key=votes.get) + 1)
        out.append(row)
    print(f"palette {' '.join(f'{p:02X}' for p in pal)}")
    print(f"frame {a.name}")
    print("\n".join(out))

def cmd_preview(a):
    pal, frames = load(a.sprites)
    bg = rgb(NES[int(a.bg, 16)]) if a.bg else (40, 40, 60)
    names = list(frames)
    big = []
    prev = None
    for n in names:
        big.append(render(frames[n], pal, a.scale, bg, grid=True, onion=prev if a.onion else None))
        prev = frames[n]
    small = [render(frames[n], pal, 1, bg) for n in names]
    pad = 8
    W = sum(i.width for i in big) + pad * (len(big) + 1)
    H = max(i.height for i in big) + max(i.height for i in small) * 3 + pad * 3
    sheet = Image.new("RGB", (W, H), (20, 20, 30))
    x = pad
    for b, s in zip(big, small):
        sheet.paste(b, (x, pad))
        s3 = s.resize((s.width * 3, s.height * 3), Image.Resampling.NEAREST)
        sheet.paste(s, (x, pad * 2 + b.height))                      # true size
        sheet.paste(s3, (x + s.width + pad, pad * 2 + b.height))     # 3x, roughly TV size
        x += b.width + pad
    sheet.save(a.out)
    print(f"wrote {a.out}: {', '.join(names)}")
    if a.gif:
        fr = [render(frames[n], pal, a.scale, bg) for n in names]
        fr[0].save(a.gif, save_all=True, append_images=fr[1:], duration=int(1000 / a.fps), loop=0)
        print(f"wrote {a.gif}")

def cmd_derive(a):
    pal, frames = load(a.sprites)
    g = [list(r) for r in frames[a.base]]
    h, w = len(g), len(g[0])
    for m in a.move or []:
        x0, y0, x1, y1, dx, dy = map(int, m.split(","))
        region = [[g[y][x] for x in range(x0, x1 + 1)] for y in range(y0, y1 + 1)]
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                g[y][x] = "."
        for ry, row in enumerate(region):
            for rx, ch in enumerate(row):
                ty, tx = y0 + ry + dy, x0 + rx + dx
                if ch != "." and 0 <= ty < h and 0 <= tx < w:
                    g[ty][tx] = ch
    if a.flip:
        g = [r[::-1] for r in g]
    with open(a.sprites, "a") as f:
        f.write(f"\nframe {a.new}\n" + "\n".join("".join(r) for r in g) + "\n")
    print(f"appended {a.new} to {a.sprites}")

def cmd_build(a):
    pal, frames = load(a.sprites)
    data, inc, tile = bytearray(), [], 0
    for n, rows in frames.items():
        tw, th = len(rows[0]) // 8, len(rows) // 8
        order = [(tx, ty) for ty in range(th) for tx in range(tw)]
        if a.tall:  # 8x16 sprite mode: top/bottom tile pairs, column by column
            assert th % 2 == 0, f"{n}: height must be a multiple of 16 for --tall"
            order = [(tx, band + k) for band in range(0, th, 2) for tx in range(tw) for k in (0, 1)]
        inc.append(f"{n.upper()}_TILE = ${tile:02X}  ; {tw}x{th} tiles, {'8x16 pairs' if a.tall else 'row-major'}")
        for tx, ty in order:
            lo, hi = bytearray(8), bytearray(8)
            for y in range(8):
                for x in range(8):
                    v = idx(rows[ty * 8 + y][tx * 8 + x])
                    lo[y] |= (v & 1) << (7 - x)
                    hi[y] |= ((v >> 1) & 1) << (7 - x)
            data += lo + hi
            tile += 1
    open(a.out, "wb").write(data)
    if a.inc:
        open(a.inc, "w").write("\n".join(inc) + "\n")
    print(f"wrote {a.out}: {tile} tiles ({len(data)} bytes)")
    if tile > 256:
        print("WARNING: more than 256 tiles; split across CHR banks", file=sys.stderr)

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
s = p.add_subparsers(dest="cmd", required=True)
q = s.add_parser("quantize"); q.add_argument("ref"); q.add_argument("w", type=int); q.add_argument("h", type=int)
q.add_argument("--pal", default="0F,0F,16,30"); q.add_argument("--name", default="draft"); q.add_argument("--bg", default="auto"); q.add_argument("--nocrop", action="store_true")
v = s.add_parser("preview"); v.add_argument("sprites"); v.add_argument("out"); v.add_argument("--scale", type=int, default=8)
v.add_argument("--gif"); v.add_argument("--fps", type=float, default=8); v.add_argument("--onion", action="store_true"); v.add_argument("--bg")
d = s.add_parser("derive"); d.add_argument("sprites"); d.add_argument("base"); d.add_argument("new")
d.add_argument("--move", action="append"); d.add_argument("--flip", action="store_true")
b = s.add_parser("build"); b.add_argument("sprites"); b.add_argument("out"); b.add_argument("--inc"); b.add_argument("--tall", action="store_true")
a = p.parse_args()
{"quantize": cmd_quantize, "preview": cmd_preview, "derive": cmd_derive, "build": cmd_build}[a.cmd](a)
