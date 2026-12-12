# Opens the editor in headless Chrome, serving repo files straight from disk
# (no web server), clicks through every tab at landscape iPad size, tries
# undo, and saves screenshots.
# Usage: python3 tests/ui_check.py OUTDIR
import asyncio, json, mimetypes, pathlib, struct, sys, zlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp")
BASE = "https://ez-rpg.test/"

async def serve(route):
    path = ROOT / route.request.url[len(BASE):].split("?")[0]
    if path.is_file():
        ctype = "text/javascript" if path.suffix == ".js" else (mimetypes.guess_type(str(path))[0] or "application/octet-stream")
        await route.fulfill(body=path.read_bytes(), content_type=ctype)
    else:
        await route.fulfill(status=404, body="")

# A PNG made from rows of (r, g, b, a) pixels, each drawn s x s (pure Python).
def png(rows, s=1):
    raw = b""
    for row in rows:
        line = b"".join(bytes(c) * s for c in row)
        raw += (b"\0" + line) * s
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    w, h = len(rows[0]) * s, len(rows) * s
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))

def png_file(name, rows, s=1):
    return {"name": name, "mimeType": "image/png", "buffer": png(rows, s)}

# NES colors as RGBA (from src/core/nes.js)
NES = {0x0f: (0, 0, 0, 255), 0x16: (0xF8, 0x38, 0x00, 255), 0x1a: (0x00, 0xA8, 0x00, 255), 0x2a: (0x58, 0xD8, 0x54, 255),
       0x30: (0xFC, 0xFC, 0xFC, 255), 0x27: (0xFC, 0xA0, 0x44, 255), 0x12: (0x00, 0x58, 0xF8, 255)}
CLEAR = (0, 0, 0, 0)

async def import_png(pg, button, file):
    async with pg.expect_file_chooser() as fc:
        await pg.click(button)
    await (await fc.value).set_files(file)
    await pg.wait_for_selector(".modal")

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path="/usr/bin/google-chrome")
        pg = await b.new_page(viewport={"width": 1180, "height": 820}, device_scale_factor=2)
        errs = []
        pg.on("console", lambda m: errs.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        await pg.route(BASE + "**", serve)
        await pg.goto(BASE + "index.html")
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=str(OUT / "ui_map.png"), full_page=True)
        # undo: paint a stroke on the map, undo it, redo it
        snap = lambda sel: pg.evaluate(f"document.querySelector('{sel}').toDataURL()")
        cv = pg.locator("canvas.mapcv")
        bb = await cv.bounding_box()
        await pg.click(".picker canvas >> nth=0")
        before = await snap("canvas.mapcv")
        await pg.mouse.move(bb["x"] + bb["width"] * 0.3, bb["y"] + bb["height"] * 0.5)
        await pg.mouse.down()
        await pg.mouse.move(bb["x"] + bb["width"] * 0.6, bb["y"] + bb["height"] * 0.5, steps=8)
        await pg.mouse.up()
        await pg.wait_for_timeout(200)
        painted = await snap("canvas.mapcv")
        await pg.screenshot(path=str(OUT / "ui_map_painted.png"), full_page=True)
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(200)
        undone = await snap("canvas.mapcv")
        await pg.keyboard.press("Control+Shift+z")
        await pg.wait_for_timeout(200)
        redone = await snap("canvas.mapcv")
        assert painted != before, "map stroke didn't paint"
        assert undone == before, "map undo didn't restore"
        assert redone == painted, "map redo didn't repaint"
        await pg.click("button:has-text('undo')")
        print("map undo/redo ok")
        # rename asks in an in-app box: Enter keeps the new name, Esc keeps the old
        name0 = await pg.locator(".side select >> nth=0").evaluate("s => s.selectedOptions[0].textContent")
        await pg.click(".side button:text-is('rename')")
        await pg.fill(".modal-input", "somewhere")
        await pg.screenshot(path=str(OUT / "ui_prompt.png"), full_page=True)
        await pg.keyboard.press("Enter")
        await pg.wait_for_timeout(200)
        assert await pg.locator(".side select >> nth=0").evaluate("s => s.selectedOptions[0].textContent") == "somewhere", "rename didn't take"
        await pg.click(".side button:text-is('rename')")
        await pg.fill(".modal-input", "nowhere")
        await pg.keyboard.press("Escape")
        await pg.wait_for_timeout(200)
        assert await pg.locator(".side select >> nth=0").evaluate("s => s.selectedOptions[0].textContent") == "somewhere", "Esc renamed anyway"
        await pg.click(".side button:text-is('rename')")
        await pg.fill(".modal-input", name0)
        await pg.click(".modal button:text-is('rename')")
        await pg.wait_for_timeout(200)
        print("rename box ok")
        await pg.click("text=people + events")
        await pg.wait_for_timeout(300)        # the map sizes itself to fit after it renders
        cv = pg.locator("canvas.mapcv")
        bb = await cv.bounding_box()
        await pg.mouse.click(bb["x"] + bb["width"] * (11.5 / 16), bb["y"] + bb["height"] * (5.5 / 15))
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_event.png"), full_page=True)
        await pg.click("button:has-text('+ ask yes/no')")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=str(OUT / "ui_ask.png"), full_page=True)
        await pg.click("button:has-text('+ move person')")
        await pg.wait_for_timeout(150)
        for arrow in ["\u2192", "\u2192", "\u2193"]:
            await pg.click(f".cmd button:text-is('{arrow}')")
            await pg.wait_for_timeout(100)
        await pg.click("button:has-text('+ wait')")
        await pg.wait_for_timeout(150)
        await pg.click("button:has-text('+ fade')")
        await pg.wait_for_timeout(150)
        await pg.screenshot(path=str(OUT / "ui_steps.png"), full_page=True)
        await pg.click(".tabs button:has-text('art')")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_tiles.png"), full_page=True)
        # undo: draw on a tile, undo it
        px = pg.locator("canvas.pixcv")
        pb = await px.bounding_box()
        await pg.click(".swatch >> nth=3")
        before = await snap("canvas.pixcv")
        await pg.mouse.move(pb["x"] + 10, pb["y"] + 10)
        await pg.mouse.down()
        await pg.mouse.move(pb["x"] + pb["width"] - 10, pb["y"] + pb["height"] - 10, steps=12)
        await pg.mouse.up()
        await pg.wait_for_timeout(200)
        drawn = await snap("canvas.pixcv")
        await pg.screenshot(path=str(OUT / "ui_tile_drawn.png"), full_page=True)
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(200)
        assert drawn != before, "tile stroke didn't draw"
        assert await snap("canvas.pixcv") == before, "tile undo didn't restore"
        print("tile undo ok")
        # the drawing tools: a fast stroke has no gaps; eraser, flip, fill, clear;
        # the lasso picks pixels up and moves them (each move undoes); keys
        async def tile1():
            await pg.wait_for_timeout(400)
            return await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).tiles[1].px")
        drawn0 = await tile1()
        S = pb["width"] / 16
        at = lambda x, y: (pb["x"] + (x + .5) * S, pb["y"] + (y + .5) * S)
        await pg.click("button:text-is('clear')")
        assert await tile1() == "0" * 256, "clear"
        await pg.click(".swatch >> nth=3")
        await pg.mouse.move(*at(0, 0)); await pg.mouse.down(); await pg.mouse.move(*at(15, 15), steps=1); await pg.mouse.up()
        t = await tile1()
        assert all(t[i * 17] == "3" for i in range(16)), "a fast stroke left gaps"
        await pg.click("button:text-is('flip ↔')")
        t = await tile1()
        assert t[15] == "3" and t[0] == "0", "flip"
        await pg.click("button:text-is('flip ↔')")
        await pg.keyboard.press("e")
        await pg.mouse.click(*at(5, 5))
        assert (await tile1())[5 * 17] == "0", "eraser (E key)"
        await pg.keyboard.press("g")
        await pg.click(".swatch >> nth=2")
        await pg.mouse.click(*at(15, 0))
        t = await tile1()
        assert t[15] == "2" and t[0] == "3", "fill (G key)"
        before = await tile1()
        await pg.keyboard.press("l")
        await pg.mouse.move(*at(0, 0)); await pg.mouse.down()
        for x, y in [(3, 0), (3, 3), (0, 3), (0, 0)]:
            await pg.mouse.move(*at(x, y), steps=4)
        await pg.mouse.up()
        assert await tile1() == before, "picking up changes nothing yet"
        await pg.mouse.move(*at(1, 1)); await pg.mouse.down(); await pg.mouse.move(*at(9, 1), steps=6); await pg.mouse.up()
        t = await tile1()
        assert t[0] == "0" and t[8] == "3" and t[16 + 9] == "3", "lasso move"
        await pg.mouse.move(*at(9, 1)); await pg.mouse.down(); await pg.mouse.move(*at(9, 9), steps=6); await pg.mouse.up()
        assert (await tile1())[8 * 16 + 8] == "3", "still picked up: moved again"
        await pg.screenshot(path=str(OUT / "ui_lasso.png"))
        await pg.click("button:has-text('undo')")
        await pg.click("button:has-text('undo')")
        assert await tile1() == before, "undo both lasso moves"
        await pg.click("button:text-is('pencil')")
        for _ in range(20):                         # undo the rest: the grass tile is back
            if await pg.locator("button:has-text('undo')").is_disabled(): break
            await pg.click("button:has-text('undo')")
        assert await tile1() == drawn0, "undo all the tool steps"
        print("drawing tools ok")
        await pg.click("text=characters")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_chars.png"), full_page=True)
        # frames: tap a frame to draw it; copy one frame into another, then undo
        fr = lambda: pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).chars[0].frames")
        await pg.click(".frames canvas[aria-label='left step 2']")
        assert "left step 2" in await pg.locator(".side h2:has-text('drawing')").text_content()
        before = await snap("canvas.pixcv")
        await pg.click(".frames canvas[aria-label='left step 1']")
        await pg.select_option("select[aria-label='copy this frame to']", "left:1")
        await pg.wait_for_timeout(400)
        f = await fr()
        assert f["left"][1] == f["left"][0], "copy didn't copy"
        assert "left step 2" in await pg.locator(".side h2:has-text('drawing')").text_content(), "copy should show the frame it changed"
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(200)
        assert await snap("canvas.pixcv") == before, "character undo didn't restore step 2"
        # mirror into another direction: jumps there; undo jumps back to it
        await pg.click(".frames canvas[aria-label='down step 1']")
        up0 = (await fr())["up"][0]
        await pg.select_option("select[aria-label='mirror this frame to']", "up:0")
        await pg.wait_for_timeout(400)
        f = await fr()
        assert f["up"][0] == "".join(f["down"][0][y * 16:y * 16 + 16][::-1] for y in range(16)), "mirror didn't mirror"
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(400)
        assert (await fr())["up"][0] == up0, "mirror undo"
        # the walk preview moves
        w1 = await snap("canvas.walk")
        await pg.wait_for_timeout(300)
        assert await snap("canvas.walk") != w1, "walk preview isn't moving"
        await pg.screenshot(path=str(OUT / "ui_chars_walk.png"), full_page=True)
        print("character frames + walk preview ok")
        # import a frame on a white background: the background is left see-through
        await pg.click(".frames canvas[aria-label='down step 1']")
        fig = [[NES[0x12] if 4 <= x < 12 and 2 <= y < 14 else NES[0x27] if 6 <= x < 10 and y < 2 else NES[0x30] for x in range(16)] for y in range(16)]
        await import_png(pg, ".side button:text-is('import picture')", png_file("guy.png", fig, 3))
        assert "background color" in await pg.locator(".modal").text_content()
        await pg.click(".modal button:text-is('replace')")
        await pg.wait_for_timeout(400)
        d0 = (await fr())["down"][0]
        assert d0[0] == "0" and d0[5 * 16 + 6] != "0", "frame import"
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(300)
        print("picture import: character frame ok")
        await pg.click("text=palettes")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_pals.png"), full_page=True)
        # the color picker is nesprite's: 4 rows of a gray plus 12 hues
        proj = lambda: pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1'))")
        assert await pg.locator(".nespal div").count() == 52, "color picker should have 52 colors"
        await pg.click(".swatch >> nth=1")
        old_col = (await proj())["palettes"]["bg"][0][1]
        await pg.click(".nespal [aria-label='color 21']")
        await pg.wait_for_timeout(400)
        assert (await proj())["palettes"]["bg"][0][1] == 0x21, "picking a color didn't set it"
        await pg.click(f".nespal [aria-label='color {old_col:02x}']")
        await pg.wait_for_timeout(400)
        assert (await proj())["palettes"]["bg"][0][1] == old_col
        print("color picker ok")
        # in-app boxes: Esc, cancel and tapping outside all keep things; ok goes ahead
        await pg.click("text=tiles")
        await pg.wait_for_timeout(200)
        ntiles = len((await proj())["tiles"])
        await pg.click(".side button:text-is('delete')")
        assert await pg.locator(".modal").is_visible(), "delete should ask first"
        await pg.screenshot(path=str(OUT / "ui_confirm.png"), full_page=True)
        await pg.keyboard.press("e")                     # drawing keys don't reach the editor underneath
        await pg.keyboard.press("Escape")
        assert await pg.locator(".modal-overlay").count() == 0, "Esc should close the box"
        assert await pg.locator(".seg button.on:text-is('pencil')").count() == 1, "a key went through the box"
        await pg.click(".side button:text-is('delete')")
        await pg.click(".modal button:text-is('cancel')")
        await pg.click(".side button:text-is('delete')")
        await pg.mouse.click(5, 5)
        await pg.wait_for_timeout(400)
        assert await pg.locator(".modal-overlay").count() == 0 and len((await proj())["tiles"]) == ntiles, "cancel deleted the tile"
        await pg.click(".side button:text-is('duplicate')")
        await pg.click(".side button:text-is('delete')")
        await pg.click(".modal button:text-is('delete')")
        await pg.wait_for_timeout(400)
        assert len((await proj())["tiles"]) == ntiles, "ok didn't delete the copy"
        await pg.click(".swatch >> nth=3")
        print("in-app boxes ok")
        # import a picture as a tile: drawn at 4x, it's shrunk back; preview first; one undo step
        await pg.click(".side .picker canvas >> nth=1")
        t0 = (await proj())["tiles"][1]
        art = [[NES[0x0f] if (x + y) % 5 == 0 else NES[0x1a] if x < 8 else NES[0x2a] for x in range(16)] for y in range(16)]
        await import_png(pg, ".side button:text-is('import picture')", png_file("grass.png", art, 4))
        assert "4 times bigger" in await pg.locator(".modal").text_content()
        await pg.screenshot(path=str(OUT / "ui_import_tile.png"), full_page=True)
        await pg.click(".modal button:text-is('replace')")
        await pg.wait_for_timeout(400)
        t1 = (await proj())["tiles"][1]
        assert t1["px"] != t0["px"] and t1["px"][0] == "0" and t1["px"][1] != "0", "tile import didn't draw"
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(400)
        assert (await proj())["tiles"][1] == t0, "tile import undo"
        # a tile sheet at 2x: 3 tiles across, one repeat and one blank on the 2nd row
        ta = [[NES[0x16] if x == y or x == 15 - y else NES[0x0f] for x in range(16)] for y in range(16)]
        tb = [[NES[0x30] if x % 4 == 0 else NES[0x12] for x in range(16)] for y in range(16)]
        tc = [[NES[0x27] if (x // 4 + y // 4) % 2 else NES[0x0f] for x in range(16)] for y in range(16)]
        blank = [[CLEAR] * 16 for _ in range(16)]
        sheet = [ta[y] + tb[y] + tc[y] for y in range(16)] + [blank[y] + ta[y] + blank[y] for y in range(16)]
        nt = len((await proj())["tiles"])
        await import_png(pg, ".side button:text-is('import tile sheet')", png_file("sheet.png", sheet, 2))
        txt = await pg.locator(".modal").text_content()
        assert "Add 3 new tiles" in txt and "1 repeated tile" in txt and "2 empty spots" in txt, txt
        await pg.screenshot(path=str(OUT / "ui_import_sheet.png"), full_page=True)
        await pg.click(".modal button:text-is('add 3')")
        await pg.wait_for_timeout(400)
        assert len((await proj())["tiles"]) == nt + 3, "sheet tiles not added"
        print("picture import: tile + tile sheet ok")
        await pg.click(".tabs button:has-text('play')")
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=str(OUT / "ui_title.png"), full_page=True)
        await pg.keyboard.down("KeyX")                  # NEW GAME
        await pg.wait_for_timeout(120)
        await pg.keyboard.up("KeyX")
        await pg.wait_for_timeout(1200)
        await pg.keyboard.down("ArrowRight")
        await pg.wait_for_timeout(400)
        await pg.keyboard.up("ArrowRight")
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=str(OUT / "ui_play.png"), full_page=True)
        sb = await pg.locator(".ss button").bounding_box()
        await pg.mouse.move(sb["x"] + sb["width"] / 2, sb["y"] + sb["height"] / 2)
        await pg.mouse.down()
        await pg.wait_for_timeout(120)
        await pg.mouse.up()
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=str(OUT / "ui_play_menu.png"), full_page=True)
        await pg.click("button:text-is('max stats')")
        await pg.wait_for_selector("text=Everyone is level 30")
        print("max stats ok")
        kept = await pg.evaluate("(localStorage.getItem('ez-rpg-saves-v1') || '').length")
        assert kept == 512, f"playtest saves not kept: {kept}"
        print("playtest saves kept")
        await pg.click(".tabs button:has-text('game')")
        await pg.wait_for_timeout(800)
        await pg.click("button:text-is('game over, back to the last save')")
        await pg.wait_for_timeout(300)
        lose = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).afterLosing")
        assert lose == "save", f"after losing not saved: {lose}"
        await pg.wait_for_selector("text=If they never saved")
        await pg.screenshot(path=str(OUT / "ui_game.png"), full_page=True)
        await pg.click("button:text-is('wake up, lose half the gold')")
        print("after losing ok")
        # title picture: the sample has one; "paint it" opens it with the
        # paint tool. Then pick none, and make a new one.
        await pg.click(".tabs button:has-text('game')")
        await pg.click("button:text-is('paint it')")
        await pg.wait_for_selector("text=This map is the title screen's picture")
        await pg.wait_for_selector(".seg button.on:text-is('paint')")
        await pg.screenshot(path=str(OUT / "ui_title_map.png"), full_page=True)
        await pg.click(".tabs button:has-text('game')")
        await pg.select_option("select[aria-label='title picture']", "")
        await pg.click("button:text-is('+ new picture')")
        await pg.wait_for_selector("text=This map is the title screen's picture")
        await pg.wait_for_timeout(600)
        tm = await pg.evaluate("(() => { const p = JSON.parse(localStorage.getItem('ez-rpg-v1')); return [p.titleMap, p.maps.length, p.maps.at(-1).name]; })()")
        assert tm[0] == tm[1] - 1 and tm[2].startswith("title picture"), f"title picture: {tm}"
        await pg.click(".tabs button:has-text('game')")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_game_title.png"), full_page=True)
        await pg.select_option("select[aria-label='title picture']", "4")
        await pg.wait_for_timeout(200)
        print("title picture ok")
        # party tab: rename a member, change a class's look
        await pg.click(".tabs button:has-text('party')")
        await pg.fill("input[aria-label='member 2 name']", "DAX")
        await pg.press("input[aria-label='member 2 name']", "Enter")
        await pg.click(".box:has(input[aria-label='class 2 name']) .picker canvas >> nth=1")
        await pg.wait_for_timeout(200)
        await pg.wait_for_timeout(400)
        saved = await pg.evaluate("(() => { const p = JSON.parse(localStorage.getItem('ez-rpg-v1')); return [p.party[1].name, p.classes[1].char]; })()")
        assert saved == ["DAX", 1], f"party edits not saved: {saved}"
        # spells: add one, teach it to the soldier
        await pg.click("button:has-text('+ new spell')")
        await pg.wait_for_timeout(100)
        await pg.click(".box:has(input[aria-label='class 2 name']) >> button:has-text('+ learn spell')")
        await pg.wait_for_timeout(100)
        await pg.select_option("select[aria-label='class 2 spell 1']", "4")
        await pg.wait_for_timeout(500)
        sp = await pg.evaluate("(() => { const p = JSON.parse(localStorage.getItem('ez-rpg-v1')); return [p.spells.length, p.classes[1].spells]; })()")
        assert sp == [5, [{"spell": 4, "level": 1}]], f"spell edits not saved: {sp}"
        await pg.screenshot(path=str(OUT / "ui_party.png"), full_page=True)
        print("party tab ok")
        # enemies tab: draw on the picture, undo it, change a stat
        await pg.click(".tabs button:has-text('enemies')")
        await pg.evaluate("window.scrollTo(0, 0)")
        await pg.wait_for_timeout(200)
        before = await snap("canvas.pixcv")
        box = await pg.locator("canvas.pixcv").bounding_box()
        await pg.mouse.move(box["x"] + 20, box["y"] + 20)
        await pg.mouse.down()
        await pg.mouse.move(box["x"] + 120, box["y"] + 40)
        await pg.mouse.up()
        await pg.wait_for_timeout(200)
        assert await snap("canvas.pixcv") != before, "drawing on the enemy didn't change it"
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(200)
        assert await snap("canvas.pixcv") == before, "undo didn't restore the enemy picture"
        await pg.fill(".stats input >> nth=0", "40")
        await pg.press(".stats input >> nth=0", "Enter")
        await pg.wait_for_timeout(400)
        hp = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).enemies[0].hp")
        assert hp == 40, f"enemy HP not saved: {hp}"
        # groups: the starter's group shows 2 enemies; add a third, take one out
        first = pg.locator(".lineup").first.locator("canvas")
        assert await first.count() == 2, "group lineup should show 2 enemies"
        await pg.select_option("select[aria-label='add enemy to group 1']", "0")
        await pg.wait_for_timeout(100)
        assert await first.count() == 3, "adding to the group didn't work"
        await first.first.click()
        await pg.wait_for_timeout(100)
        n = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).groups[0].enemies.length")
        assert n == 2, f"group not saved: {n}"
        # zones: make zone 1 come often and send group 4 too
        await pg.click(".box:has(input[aria-label='zone 1 name']) >> button:has-text('often')")
        await pg.select_option("select[aria-label='add group to zone 1']", "3")
        await pg.wait_for_timeout(400)
        z = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).zones[0]")
        assert z["rate"] == 3 and z["groups"][-1] == 3, f"zone not saved: {z}"
        await pg.screenshot(path=str(OUT / "ui_enemies.png"), full_page=True)
        print("enemies tab ok")
        # import an enemy picture with its own 3 colors on white; undo puts back picture and colors
        en = lambda: pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).enemies[0]")
        e0 = await en()
        def blob(x, y):
            dx, dy = x - 24, y - 26
            r = dx * dx + dy * dy
            if r > 400: return NES[0x30]
            if r > 340: return NES[0x0f]
            if abs(dx) in (6, 7) and -6 < dy < -1: return NES[0x0f]
            return NES[0x1a] if dy > 6 else NES[0x2a] if dy > -10 else NES[0x27]
        mon = [[blob(x, y) for x in range(48)] for y in range(48)]
        await pg.click(".tabs button:has-text('enemies')")
        await import_png(pg, ".side button:text-is('import picture')", png_file("blob.png", mon, 2))
        await pg.screenshot(path=str(OUT / "ui_import_enemy.png"), full_page=True)
        await pg.click(".modal button:text-is('replace')")
        await pg.wait_for_timeout(400)
        e1 = await en()
        assert sorted(e1["pal"]) == sorted([0x1a, 0x2a, 0x27]), f"enemy colors: {e1['pal']}"
        assert e1["px"][0] == "0" and e1["px"] != e0["px"]
        await pg.screenshot(path=str(OUT / "ui_import_enemy_done.png"), full_page=True)
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(400)
        e2 = await en()
        assert e2["px"] == e0["px"] and e2["pal"] == e0["pal"], "enemy import undo"
        print("picture import: enemy ok")
        # items tab: add an item, starting gold, give BRUNO a starting item
        await pg.click(".tabs button:has-text('items')")
        await pg.click("button:has-text('+ new item')")
        n = await pg.locator("input[aria-label^='item '][aria-label$=' name']").count()
        await pg.fill(f"input[aria-label='item {n} name']", "HELM")
        await pg.press(f"input[aria-label='item {n} name']", "Enter")
        # make it a helmet the mage can't wear
        await pg.select_option(f"select[aria-label='item {n} kind']", "helmet")
        await pg.click(f".box:has(input[aria-label='item {n} name']) button:text-is('mage')")
        await pg.fill(".side input.num >> nth=0", "120")
        await pg.press(".side input.num >> nth=0", "Enter")
        await pg.select_option("select[aria-label='add item to member 2']", "3")
        await pg.wait_for_timeout(500)
        got = await pg.evaluate(f"(() => {{ const p = JSON.parse(localStorage.getItem('ez-rpg-v1')); const it = p.items[{n - 1}]; return [it.name, it.kind, it.cant, p.gold, p.party[1].items]; }})()")
        assert got == ["HELM", "helmet", [2], 120, [5, 3]], f"items tab not saved: {got}"
        assert await pg.locator("text=Worn by: hero, soldier.").count() >= 1, "gear says who wears it"
        await pg.screenshot(path=str(OUT / "ui_items.png"), full_page=True)
        print("items tab ok")

        # music tab: import a nes-tracker song, play it on the title screen
        # and the village, then check the map tab and the play tab's sound
        await pg.click(".tabs button:has-text('music')")
        async with pg.expect_file_chooser() as fc:
            await pg.click("button:text-is('+ import song')")
        await (await fc.value).set_files(str(ROOT / "tests" / "test-tune.json"))
        await pg.wait_for_selector("input[aria-label='song 8 name']")   # after the sample's 7
        await pg.select_option("select[aria-label='title screen song']", "7")
        await pg.select_option("select[aria-label='song for map 1']", "7")
        await pg.select_option("select[aria-label='battle song']", "7")
        await pg.wait_for_timeout(600)
        got = await pg.evaluate("(() => { const p = JSON.parse(localStorage.getItem('ez-rpg-v1')); return [p.songs.length, p.songs[7].name, p.music.title, p.music.battle, p.maps[0].song]; })()")
        assert got == [8, "test tune", 7, 7, 7], f"music not saved: {got}"
        assert await pg.locator("text=Plays on: title screen, battles, village.").count() == 1
        await pg.click("button[aria-label='play test tune']")
        await pg.wait_for_selector("text=playing part")
        await pg.wait_for_timeout(1200)
        await pg.screenshot(path=str(OUT / "ui_music_play.png"), full_page=True)
        await pg.click("button[aria-label='stop test tune']")
        await pg.wait_for_selector("button[aria-label='play test tune']")
        async with pg.expect_download() as dl:
            await pg.click("button[aria-label='save village as a nes-tracker file']")
        d = await dl.value
        assert d.suggested_filename == "village.json", d.suggested_filename
        saved = json.loads(open(await d.path()).read())
        assert saved["format"] == "nestracker-v2" and saved["name"] == "village" and saved["chans"]["p1"]["shape"] == "long", saved["chans"]
        await pg.click("button[aria-label='play sound menu pick']")
        await pg.click("button[aria-label='play sound hurt']")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_music.png"), full_page=True)
        await pg.click(".tabs button:has-text('map')")
        await pg.locator("select.grow").first.select_option("0")
        assert await pg.input_value("select[aria-label='map song']") == "7", "the map tab shows the village's song"
        await pg.click(".tabs button:has-text('play')")
        await pg.wait_for_selector(".seg button.on:text-is('on')")
        await pg.wait_for_timeout(1500)
        await pg.click(".tabs button:has-text('music')")
        print("music tab ok")
        # big map: zoom, and a second finger cancels the stroke and pans
        await pg.click(".tabs button:has-text('map')")
        await pg.click("text=paint")
        await pg.select_option("select >> nth=0", label="field")
        await pg.wait_for_timeout(400)
        await pg.screenshot(path=str(OUT / "ui_bigmap.png"), full_page=True)
        # battles tool: paint the top-left square with "no battles", then undo
        await pg.click("button:text-is('battles')")
        await pg.click("button:text-is('no battles')")
        bb = await pg.locator("canvas.mapcv").bounding_box()
        grid0 = "JSON.parse(localStorage.getItem('ez-rpg-v1')).maps[2].battles.grid[0]"
        assert await pg.evaluate(grid0) == 0, "field's top-left square should start as zone 1"
        await pg.mouse.click(bb["x"] + 40, bb["y"] + 40)
        await pg.wait_for_timeout(400)
        assert await pg.evaluate(grid0) == -1, "painting a battle square didn't save"
        await pg.screenshot(path=str(OUT / "ui_battles.png"), full_page=True)
        await pg.click("button:has-text('undo')")
        await pg.wait_for_timeout(400)
        assert await pg.evaluate(grid0) == 0, "undo didn't restore the battle square"
        print("battles tool ok")
        # a chest on the field
        await pg.click("button:text-is('people + events')")
        n0 = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).maps[2].events.length")
        cell = bb["width"] / 48
        await pg.mouse.click(bb["x"] + cell * 3.5, bb["y"] + cell * 3.5)
        await pg.click("button:has-text('+ chest')")
        await pg.wait_for_timeout(400)
        ev = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).maps[2].events.at(-1)")
        assert len(ev["pages"]) == 2 and [c["op"] for c in ev["pages"][0]["script"]] == ["sfx", "give", "switch"], f"chest not made: {ev}"
        await pg.screenshot(path=str(OUT / "ui_chest.png"), full_page=True)
        print("chest ok")
        # shop and inn steps on that page
        await pg.click("button:text-is('+ shop')")
        await pg.select_option("select[aria-label='add item to shop']", "3")
        await pg.click("button:text-is('+ inn')")
        await pg.click("button:text-is('+ save game')")
        await pg.click("button:text-is('+ game over')")
        await pg.click("button:text-is('+ the end')")
        await pg.fill("textarea[aria-label='ending text']", "Peace came back.")
        await pg.press("textarea[aria-label='ending text']", "Tab")
        await pg.wait_for_timeout(400)
        sc = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).maps[2].events.at(-1).pages[0].script")
        assert sc[-5] == {"op": "shop", "items": [0, 3]} and sc[-4] == {"op": "inn", "price": 10} and sc[-3] == {"op": "save"}, f"shop/inn/save steps: {sc}"
        assert sc[-2] == {"op": "gameover"} and sc[-1] == {"op": "theend", "text": "Peace came back."}, f"game over / the end steps: {sc}"
        await pg.locator("text=a night costs").scroll_into_view_if_needed()
        await pg.screenshot(path=str(OUT / "ui_shop.png"))
        await pg.locator("textarea[aria-label='ending text']").scroll_into_view_if_needed()
        await pg.screenshot(path=str(OUT / "ui_end.png"))
        print("shop + inn + save + game over + the end steps ok")
        await pg.click("button:text-is('+ play song')")
        await pg.click("button:text-is('+ play fanfare')")
        await pg.wait_for_timeout(400)
        sc = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).maps[2].events.at(-1).pages[0].script")
        assert sc[-2] == {"op": "song", "song": 0} and sc[-1] == {"op": "fanfare", "song": 0}, f"song steps: {sc}"
        await pg.locator("text=like a jingle").scroll_into_view_if_needed()
        await pg.screenshot(path=str(OUT / "ui_song_steps.png"))
        print("play song + play fanfare steps ok")
        await pg.click("button:text-is('+ play sound effect')")
        await pg.select_option("select[aria-label='sound effect'] >> nth=-1", "4")
        await pg.wait_for_timeout(400)
        sc = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).maps[2].events.at(-1).pages[0].script")
        assert sc[-1] == {"op": "sfx", "sfx": 4}, f"sound step: {sc}"
        await pg.locator("text=goes straight on").last.scroll_into_view_if_needed()
        await pg.screenshot(path=str(OUT / "ui_sfx_step.png"))
        print("play sound effect step ok")
        await pg.click("button:text-is('paint')")
        width = lambda: pg.evaluate("document.querySelector('canvas.mapcv').getBoundingClientRect().width")
        w0 = await width()
        await pg.click("button:has-text('zoom +')")
        assert await width() > w0, "zoom + didn't zoom"
        await pg.click("button:has-text('fit')")
        await pg.wait_for_timeout(100)
        fit = await pg.evaluate("(() => { const c = document.querySelector('canvas.mapcv').getBoundingClientRect(), v = document.querySelector('.mapview').getBoundingClientRect(); return c.width <= v.width && c.height <= v.height; })()")
        assert fit, "fit doesn't show the whole map"
        await pg.click("button:has-text('zoom +')")
        await pg.click("button:has-text('zoom +')")
        before = await snap("canvas.mapcv")
        pinched = await pg.evaluate("""(() => {
          const cv = document.querySelector('canvas.mapcv'), view = document.querySelector('.mapview');
          const r = cv.getBoundingClientRect(), vr = view.getBoundingClientRect();
          const x = vr.left + 100, y = vr.top + 100;
          const ev = (type, id, cx, cy) => cv.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: cx, clientY: cy, bubbles: true, isPrimary: id === 1 }));
          const w0 = r.width, s0 = view.scrollLeft;
          ev('pointerdown', 1, x, y); ev('pointermove', 1, x + 40, y);     // starts painting
          ev('pointerdown', 2, x + 120, y);                                // second finger
          ev('pointermove', 1, x - 20, y); ev('pointermove', 2, x + 200, y);  // spread = pinch out
          ev('pointerup', 1, x - 20, y); ev('pointerup', 2, x + 200, y);
          return { zoomed: cv.getBoundingClientRect().width > w0 };
        })()""")
        await pg.wait_for_timeout(200)
        assert pinched["zoomed"], "pinch didn't zoom"
        assert await snap("canvas.mapcv") == before, "a two-finger gesture left paint behind"
        assert await pg.locator("button:has-text('undo')").is_disabled(), "a two-finger gesture recorded an undo step"
        print("big map zoom + pinch ok")
        for name, vw, vh in [("laptop", 1440, 900), ("ipad", 1180, 820), ("phone", 375, 740)]:
            await pg.set_viewport_size({"width": vw, "height": vh})
            await pg.click(".tabs button:has-text('game')")
            await pg.click(".tabs button:has-text('map')")
            await pg.wait_for_timeout(300)
            await pg.screenshot(path=str(OUT / f"ui_bigmap_{name}.png"))
            await pg.click(".tabs button:has-text('party')")
            await pg.wait_for_timeout(200)
            await pg.screenshot(path=str(OUT / f"ui_party_{name}.png"))
            await pg.click(".tabs button:has-text('enemies')")
            await pg.wait_for_timeout(200)
            await pg.screenshot(path=str(OUT / f"ui_enemies_{name}.png"))
        # live budgets: map tiles at exactly 128 pieces; a stroke that would make a 129th
        # is dropped with a message, and a tile sheet can't add any
        await pg.set_viewport_size({"width": 1180, "height": 820})
        await pg.evaluate("""() => {
          const p = JSON.parse(localStorage.getItem('ez-rpg-v1'));
          // each quarter's top row spells a different number (1-128) in binary
          const tile = (n) => { let px = ''; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            const code = n * 4 + (y >= 8 ? 2 : 0) + (x >= 8 ? 1 : 0) + 1;
            px += y % 8 === 0 ? (code >> (7 - x % 8)) & 1 : 0; }
            return { name: 't' + n, pal: 0, solid: false, px }; };
          p.tiles = Array.from({ length: 32 }, (_, n) => tile(n));
          p.tiles.push({ ...p.tiles[1], name: 'copy' });
          localStorage.setItem('ez-rpg-v1', JSON.stringify(p));
        }""")
        await pg.reload()
        await pg.wait_for_timeout(800)
        await pg.click(".tabs button:has-text('art')")
        await pg.click("text=map tiles")
        await pg.wait_for_timeout(300)
        tm = pg.locator(".meter[aria-label='map tile pieces (8x8)']")
        assert await tm.get_attribute("aria-valuenow") == "128", await tm.get_attribute("aria-valuenow")
        assert not await pg.locator(".side button:text-is('+ new')").is_enabled(), "+ new would add a 129th piece (a blank one)"
        assert await pg.locator(".side button:text-is('duplicate')").is_enabled(), "a copy adds no pieces"
        await pg.click(".side .picker canvas >> nth=1")
        await pg.wait_for_timeout(200)
        before = (await proj())["tiles"][1]["px"]
        await pg.click("button:text-is('clear')")
        await pg.wait_for_timeout(300)
        assert await pg.locator(".modal").is_visible(), "going over the budget should say so"
        txt = await pg.locator(".modal").text_content()
        assert "limit is 128" in txt and "most pieces of their own" in txt, txt
        await pg.screenshot(path=str(OUT / "ui_budget_tiles.png"), full_page=True)
        await pg.click(".modal button:text-is('ok')")
        await pg.wait_for_timeout(300)
        assert (await proj())["tiles"][1]["px"] == before, "the stroke should be dropped"
        await import_png(pg, ".side button:text-is('import tile sheet')", png_file("sheet.png", sheet, 2))
        assert "None of those tiles fit" in await pg.locator(".modal").text_content()
        await pg.click(".modal button:text-is('ok')")
        print("tile budget ok")
        # enemies: the ogre (big) and batlings share group 6; filling both with noise is too much
        import random
        rnd = random.Random(7)
        cols = [NES[0x0f], NES[0x16], NES[0x27], NES[0x30]]
        noise = lambda n: [[rnd.choice(cols) for x in range(n)] for y in range(n)]
        await pg.click(".tabs button:has-text('enemies')")
        await pg.click(".picker.enemies canvas >> nth=2")
        await pg.wait_for_timeout(200)
        await import_png(pg, ".side button:text-is('import picture')", png_file("ogre.png", noise(80)))
        await pg.click(".modal button:text-is('replace')")
        await pg.wait_for_timeout(400)
        em = pg.locator(".meter[aria-label=\"this picture's pieces (8x8)\"]")
        assert await em.get_attribute("aria-valuenow") == "100", await em.get_attribute("aria-valuenow")
        await pg.screenshot(path=str(OUT / "ui_budget_enemy.png"), full_page=True)
        await pg.click(".picker.enemies canvas >> nth=1")
        await pg.wait_for_timeout(200)
        bat = (await proj())["enemies"][1]["px"]
        await import_png(pg, ".side button:text-is('import picture')", png_file("bat.png", noise(48)))
        await pg.click(".modal button:text-is('replace')")
        await pg.wait_for_timeout(300)
        txt = await pg.locator(".modal").text_content()
        assert "group 6" in txt and "limit is 128" in txt, txt
        await pg.click(".modal button:text-is('ok')")
        await pg.wait_for_timeout(300)
        assert (await proj())["enemies"][1]["px"] == bat, "the import should be dropped"
        print("enemy budget ok")
        # ship + airship: place both on the field, a switch for the ship, tile toggles
        await pg.set_viewport_size({"width": 1180, "height": 820})
        await pg.click(".tabs button:has-text('map')")
        await pg.select_option("select >> nth=0", label="field")
        await pg.click("button:text-is('ship + airship')")
        await pg.click("button:text-is('fit')")
        await pg.wait_for_timeout(300)
        bb = await pg.locator("canvas.mapcv").bounding_box()
        cell = bb["width"] / 48
        await pg.mouse.click(bb["x"] + cell * 2.5, bb["y"] + cell * 2.5)
        await pg.wait_for_timeout(300)
        ship = (await proj())["vehicles"]["ship"]
        assert ship and [ship["map"], ship["x"], ship["y"]] == [2, 2, 2], ship
        assert (await proj())["chars"][ship["char"]]["name"] == "ship"
        await pg.select_option("select[aria-label='ship appears']", "sw")
        await pg.wait_for_timeout(400)
        assert (await proj())["vehicles"]["ship"]["sw"] == 0, (await proj())["vehicles"]
        await pg.screenshot(path=str(OUT / "ui_ship.png"), full_page=True)
        await pg.click(".side .seg button:text-is('airship')")
        await pg.mouse.click(bb["x"] + cell * 2.5, bb["y"] + cell * 2.5)
        await pg.wait_for_timeout(300)
        assert "other vehicle" in await pg.locator(".modal").text_content()
        await pg.click(".modal button:text-is('ok')")
        await pg.wait_for_timeout(300)
        bb = await pg.locator("canvas.mapcv").bounding_box()
        await pg.mouse.click(bb["x"] + cell * 4.5, bb["y"] + cell * 3.5)
        await pg.wait_for_timeout(300)
        assert "different looks" in await pg.locator(".modal").text_content(), "the field has 4 looks + the ship"
        await pg.click(".modal button:text-is('ok')")
        assert (await proj())["vehicles"]["airship"] is None
        await pg.select_option("select >> nth=0", label="village")
        await pg.click("button:text-is('fit')")
        await pg.wait_for_timeout(300)
        bb = await pg.locator("canvas.mapcv").bounding_box()
        cell = bb["width"] / 16
        await pg.mouse.click(bb["x"] + cell * 4.5, bb["y"] + cell * 3.5)
        await pg.wait_for_timeout(300)
        air = (await proj())["vehicles"]["airship"]
        assert air and [air["map"], air["x"], air["y"]] == [0, 4, 3], air
        await pg.screenshot(path=str(OUT / "ui_airship.png"), full_page=True)
        await pg.set_viewport_size({"width": 375, "height": 740})
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_airship_phone.png"), full_page=True)
        await pg.set_viewport_size({"width": 1180, "height": 820})
        await pg.click(".tabs button:has-text('art')")
        await pg.click(".seg button:has-text('tiles')")
        await pg.click(".picker canvas >> nth=0")
        t0 = (await proj())["tiles"][0]
        await pg.wait_for_timeout(300)
        await pg.click("button:text-is('airship can land')")
        await pg.wait_for_timeout(500)
        assert (await proj())["tiles"][0]["land"] == (not t0["land"])
        await pg.screenshot(path=str(OUT / "ui_tile_flags.png"), full_page=True)
        print("ship + airship ok")
        # common events: make "inn" with an inn step, run it from someone in the village
        await pg.click(".tabs button:has-text('map')")
        await pg.select_option("select >> nth=0", label="village")
        await pg.click("button:text-is('people + events')")
        await pg.click(".side .seg button:text-is('common events')")
        await pg.click(".side button:text-is('+ new')")
        await pg.fill(".modal input", "inn")
        await pg.click(".modal button:text-is('add')")
        await pg.wait_for_timeout(300)
        await pg.click(".side button:text-is('+ inn')")
        await pg.wait_for_timeout(400)
        ce = (await proj())["commons"]
        assert ce[0]["name"] == "inn" and ce[0]["script"][0]["op"] == "inn", ce
        await pg.screenshot(path=str(OUT / "ui_common.png"), full_page=True)
        await pg.click(".side .seg button:text-is('on this map')")
        await pg.click("button:text-is('fit')")
        await pg.wait_for_timeout(300)
        bb = await pg.locator("canvas.mapcv").bounding_box()
        cell = bb["width"] / 16
        await pg.mouse.click(bb["x"] + cell * 4.5, bb["y"] + cell * 6.5)
        await pg.wait_for_timeout(300)
        await pg.click(".side button:text-is('+ run common event')")
        await pg.wait_for_timeout(400)
        ev = [e for e in (await proj())["maps"][0]["events"] if e["x"] == 4 and e["y"] == 6][0]
        assert ev["pages"][0]["script"][-1] == {"op": "common", "ev": 0}, ev
        await pg.screenshot(path=str(OUT / "ui_common_step.png"), full_page=True)
        await pg.click(".side button:text-is('edit it')")
        await pg.wait_for_timeout(300)
        assert await pg.locator("select[aria-label='common event']").count() == 1
        await pg.set_viewport_size({"width": 375, "height": 740})
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_common_phone.png"), full_page=True)
        await pg.set_viewport_size({"width": 1180, "height": 820})
        print("common events ok")
        # test tools in the play tab
        await pg.click(".tabs button:has-text('play')")
        await pg.wait_for_timeout(1500)
        await pg.keyboard.down("KeyX")                  # NEW GAME
        await pg.wait_for_timeout(120)
        await pg.keyboard.up("KeyX")
        await pg.wait_for_timeout(1200)
        await pg.select_option("select[aria-label='go to map']", label="house")
        await pg.click(".side button:text-is('go')")
        await pg.wait_for_selector("text=Off to house")
        await pg.wait_for_timeout(600)
        await pg.click("button:text-is('walk through walls')")
        await pg.wait_for_selector("text=Walking through anything")
        assert await pg.get_attribute("button:text-is('walk through walls')", "aria-pressed") == "true"
        await pg.click("button:text-is('heal')")
        await pg.wait_for_selector("text=Everyone has full HP")
        await pg.click("button:text-is('+ 1000 gold')")
        await pg.wait_for_selector("text=gold.")
        sw = (await proj())["switches"][0]
        await pg.click(f".side button:text-is('{sw}')")
        await pg.wait_for_timeout(1000)                 # the switches follow the game
        assert await pg.get_attribute(f".side button:text-is('{sw}')", "aria-pressed") == "true"
        await pg.screenshot(path=str(OUT / "ui_play_tools.png"), full_page=True)
        await pg.set_viewport_size({"width": 375, "height": 740})
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_play_tools_phone.png"), full_page=True)
        await pg.set_viewport_size({"width": 1180, "height": 820})
        print("test tools ok")
        # battle simulator on the first zone that sends groups
        await pg.click(".tabs button:has-text('enemies')")
        await pg.wait_for_timeout(300)
        await pg.click("button:text-is('fight 300 times') >> nth=0")
        await pg.wait_for_selector("text=of battles here")
        await pg.click("button:text-is('count battles') >> nth=0")
        await pg.wait_for_selector("text=to reach level 5")
        box = pg.locator("button:text-is('count battles') >> nth=0").locator("xpath=ancestor::div[contains(@class,'box')][1]")
        await box.scroll_into_view_if_needed()
        await box.screenshot(path=str(OUT / "ui_sim.png"))
        await pg.set_viewport_size({"width": 375, "height": 740})
        await pg.wait_for_timeout(300)
        await box.screenshot(path=str(OUT / "ui_sim_phone.png"))
        await pg.set_viewport_size({"width": 1180, "height": 820})
        print("battle simulator ok")
        # the library: add an enemy, a map tile, a character and a song
        n0 = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).enemies.length")
        await pg.click("button[aria-label='library: enemies']")
        await pg.click("button[aria-label='add BONEMAN']")
        await pg.wait_for_timeout(300)
        n1 = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).enemies.length")
        assert n1 == n0 + 1, (n0, n1)
        await pg.screenshot(path=str(OUT / "ui_lib_enemies.png"))
        await pg.click(".tabs button:has-text('art')")
        await pg.click(".seg button:has-text('tiles')")
        await pg.click("button[aria-label='library: map tiles']")
        await pg.click("button[aria-label='add castle']")
        await pg.wait_for_timeout(300)
        # (the tile budget check above filled the 8x8 pieces: the library says so)
        assert "8x8 pieces" in await pg.locator(".modal-overlay").inner_text()
        await pg.screenshot(path=str(OUT / "ui_lib_tiles_full.png"))
        await pg.click(".modal-overlay button:text-is('ok')")
        lib = pg.locator(".lib").first.locator("xpath=ancestor::div[contains(@class,'box')][1]")
        await lib.scroll_into_view_if_needed()
        await pg.screenshot(path=str(OUT / "ui_lib_tiles.png"))
        await pg.click(".seg button:has-text('characters')")
        await pg.click("button[aria-label='library: characters']")
        await pg.click("button[aria-label='add king']")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_lib_chars.png"))
        await pg.set_viewport_size({"width": 375, "height": 740})
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=str(OUT / "ui_lib_chars_phone.png"), full_page=True)
        await pg.set_viewport_size({"width": 1180, "height": 820})
        await pg.click(".tabs button:has-text('music')")
        await pg.click("button[aria-label='library: songs']")
        s0 = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).songs.length")
        await pg.click("button[aria-label='add castle']")
        await pg.wait_for_timeout(300)
        s1 = await pg.evaluate("JSON.parse(localStorage.getItem('ez-rpg-v1')).songs.length")
        assert s1 == s0 + 1, (s0, s1)
        await pg.screenshot(path=str(OUT / "ui_lib_songs.png"), full_page=True)
        print("library ok")
        print("\n".join(errs) or "no console errors")
        await b.close()

asyncio.run(main())
