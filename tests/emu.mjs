// Headless NES runner for tests: plays a ROM in the vendored jsnes,
// presses buttons, reads RAM by engine label, saves screenshots.
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { NES, Controller } from "../vendor/jsnes/index.js";

const root = new URL("..", import.meta.url).pathname;

export function labels() {
  const out = {};
  for (const line of readFileSync(root + "engine/engine.lbl", "utf8").split("\n")) {
    const m = line.match(/^al ([0-9A-F]+) \.(\w+)/i);
    if (m) out[m[2]] = parseInt(m[1], 16);
  }
  return out;
}

export const BTN = {
  a: Controller.BUTTON_A, b: Controller.BUTTON_B, start: Controller.BUTTON_START,
  up: Controller.BUTTON_UP, down: Controller.BUTTON_DOWN, left: Controller.BUTTON_LEFT, right: Controller.BUTTON_RIGHT,
};

// new Emu(rom) starts a new game from the title screen. Options:
// title: true stops at the title screen instead; sram: the saves ($7800-
// $7FFF, from e.sram()) as if the cartridge had been switched off and on.
export class Emu {
  constructor(rom, { title = false, sram = null } = {}) {
    this.fb = null;
    this.nes = new NES({ onFrame: (fb) => { this.fb = fb.slice ? fb.slice() : Array.from(fb); }, onAudioSample: () => {} });
    let s = "";
    for (const b of rom) s += String.fromCharCode(b);
    this.nes.loadROM(s);
    if (sram) this.nes.cpu.mem.set(sram, 0x7800);
    this.lbl = labels();
    if (!title) {                                // NEW GAME, once the title has faded in
      for (let i = 0; i < 300 && !(this.ram("mn_n") && !this.ram("fade_lv")); i++) this.frames(1);
      this.frames(2);
      this.press("a", 2, 10);
    }
  }
  sram() { return Uint8Array.from(this.nes.cpu.mem.slice(0x7800, 0x8000)); }
  frames(n) { for (let i = 0; i < n; i++) this.nes.frame(); }
  press(btn, hold = 4, after = 30) {
    this.nes.buttonDown(1, BTN[btn]);
    this.frames(hold);
    this.nes.buttonUp(1, BTN[btn]);
    this.frames(after);
  }
  hold(btn, n) {
    this.nes.buttonDown(1, BTN[btn]);
    this.frames(n);
    this.nes.buttonUp(1, BTN[btn]);
  }
  ram(name, off = 0) { return this.nes.cpu.mem[this.lbl[name] + off]; }
  screenshot(file) {
    const w = 256, h = 240, raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) {
      raw[y * (w * 3 + 1)] = 0;
      for (let x = 0; x < w; x++) {
        const c = this.fb[y * w + x];   // jsnes: 0xBBGGRR
        const o = y * (w * 3 + 1) + 1 + x * 3;
        raw[o] = c & 0xff; raw[o + 1] = (c >> 8) & 0xff; raw[o + 2] = (c >> 16) & 0xff;
      }
    }
    writeFileSync(file, png(w, h, raw));
  }
}

function png(w, h, raw) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export function engineBytes() { return new Uint8Array(readFileSync(root + "engine/engine.nes")); }
