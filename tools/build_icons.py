#!/usr/bin/env python3
"""Builds the web app icons and social image from art/icon/sword.txt.
Run: python3 tools/build_icons.py   (needs Pillow)
Writes icons/: favicon.svg, favicon-32.png, apple-touch-icon.png,
icon-192.png, icon-512.png, social.png (1200x630).
"""
import pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
NES = {"0F": (0, 0, 0), "10": (0xBC, 0xBC, 0xBC), "30": (0xFC, 0xFC, 0xFC), "28": (0xF8, 0xB8, 0x00)}

def load_grid(path):
    lines = path.read_text().splitlines()
    pal = lines[0].split()[1:]
    rows = [l for l in lines[2:] if l.strip()]
    g = [[None if ch == "." else NES[pal[int(ch)]] for ch in r] for r in rows]
    # crop to the art so it can be centred by its real shape
    ys = [y for y, r in enumerate(g) if any(r)]
    xs = [x for x in range(len(g[0])) if any(r[x] for r in g)]
    return [r[xs[0]:xs[-1] + 1] for r in g[ys[0]:ys[-1] + 1]]

# lowercase pixel letters, 5 wide, 9 tall (rows 7-8 are descenders)
FONT = {
    "e": [".....", ".....", ".###.", "#...#", "#####", "#....", ".###.", ".....", "....."],
    "z": [".....", ".....", "#####", "...#.", "..#..", ".#...", "#####", ".....", "....."],
    "r": [".....", ".....", "#.##.", "##..#", "#....", "#....", "#....", ".....", "....."],
    "p": [".....", ".....", "####.", "#...#", "#...#", "#...#", "####.", "#....", "#...."],
    "g": [".....", ".....", ".####", "#...#", "#...#", "#...#", ".####", "....#", "####."],
    " ": ["....."] * 9,
}

def put_grid(img, grid, x0, y0, s):
    for y, row in enumerate(grid):
        for x, c in enumerate(row):
            if c:
                for dy in range(s):
                    for dx in range(s):
                        img.putpixel((x0 + x * s + dx, y0 + y * s + dy), c)

def text_grid(text, color=(255, 255, 255)):
    rows = [[] for _ in range(9)]
    for i, ch in enumerate(text):
        for r in range(9):
            if i: rows[r].append(None)
            rows[r] += [color if p == "#" else None for p in FONT[ch][r]]
    return rows

def icon(grid, size, pad):
    n = max(len(grid), len(grid[0]))
    s = max(1, (size - 2 * pad) // n)
    img = Image.new("RGB", (size, size), (0, 0, 0))
    put_grid(img, grid, (size - len(grid[0]) * s) // 2, (size - len(grid) * s) // 2, s)
    return img

def main():
    grid = load_grid(ROOT / "art" / "icon" / "sword.txt")
    OUT.mkdir(exist_ok=True)
    icon(grid, 32, 0).save(OUT / "favicon-32.png")
    icon(grid, 180, 10).save(OUT / "apple-touch-icon.png")
    icon(grid, 192, 16).save(OUT / "icon-192.png")
    icon(grid, 512, 48).save(OUT / "icon-512.png")   # inside the maskable safe zone
    # crisp vector favicon
    rects = "".join(
        f'<rect x="{x}" y="{y}" width="1" height="1" fill="#{c[0]:02x}{c[1]:02x}{c[2]:02x}"/>'
        for y, row in enumerate(grid) for x, c in enumerate(row) if c)
    (OUT / "favicon.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.5 -0.5 16 16" shape-rendering="crispEdges">'
        f'<rect x="-0.5" y="-0.5" width="16" height="16" fill="#000"/>{rects}</svg>\n')
    # social image: sword + name, nothing else
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), (0, 0, 0))
    ss, ts = 20, 18
    gw, gh = len(grid[0]) * ss, len(grid) * ss
    txt = text_grid("ez rpg")
    tw = len(txt[0]) * ts
    gap = 64
    x0 = (W - (gw + gap + tw)) // 2
    put_grid(img, grid, x0, (H - gh) // 2, ss)
    # centre the letters' x-height (rows 2-6) on the middle of the image
    put_grid(img, txt, x0 + gw + gap, H // 2 - int(4.5 * ts), ts)
    img.save(OUT / "social.png")
    print("wrote", ", ".join(sorted(p.name for p in OUT.iterdir())))

main()
