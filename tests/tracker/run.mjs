// Plays a song through nes-tracker's own exported 6502 driver: assembles
// its song.s with ca65 and runs it on a small 6502 interpreter (the one in
// nes-tracker's tests/driver.test.mjs). Returns the sound chip writes:
// init (music_init) and frames[f] (music_play call f), each [addr, value].
import { export6502 } from "./export6502.js";
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function trackerWrites(doc, nFrames) {
  const dir = mkdtempSync(join(tmpdir(), "ezrpg-trk-"));
  writeFileSync(join(dir, "song.s"), export6502(doc));
  writeFileSync(join(dir, "t.cfg"),
    "MEMORY { ZP: start=$0000, size=$100, type=rw; PRG: start=$8000, size=$8000, type=ro; }\n" +
    "SEGMENTS { ZEROPAGE: load=ZP, type=zp; CODE: load=PRG, type=ro; }\n");
  execFileSync("ca65", ["song.s", "-o", "song.o"], { cwd: dir });
  execFileSync("ld65", ["-C", "t.cfg", "song.o", "-o", "song.bin", "-Ln", "song.lbl"], { cwd: dir });
  const prg = readFileSync(join(dir, "song.bin"));
  const labels = {};
  for (const line of readFileSync(join(dir, "song.lbl"), "utf8").split("\n")) {
    const m = line.match(/^al ([0-9A-F]+) \.(\w+)/);
    if (m) labels[m[2]] = parseInt(m[1], 16);
  }
  rmSync(dir, { recursive: true, force: true });

  const mem = new Uint8Array(0x10000);
  mem.set(prg, 0x8000);
  let log = [];
  const cpu = { a: 0, y: 0, z: false, c: false };
  const rd = (a) => mem[a];
  const wr = (a, v) => { mem[a] = v; if (a >= 0x4000 && a <= 0x4017) log.push([a, v]); };
  const setZ = (v) => { cpu.z = (v & 0xff) === 0; return v & 0xff; };
  function run(entry) {
    let pc = entry;
    const stack = [];
    for (let n = 0; n < 200000; n++) {
      const op = mem[pc++];
      const imm = () => mem[pc++];
      const zp = () => mem[pc++];
      const abs = () => { const a = mem[pc] | (mem[pc + 1] << 8); pc += 2; return a; };
      const branch = (take) => { const d = mem[pc++]; if (take) pc += d < 128 ? d : d - 256; };
      switch (op) {
        case 0xa9: cpu.a = setZ(imm()); break;
        case 0xa5: cpu.a = setZ(rd(zp())); break;
        case 0xad: cpu.a = setZ(rd(abs())); break;
        case 0xb9: cpu.a = setZ(rd((abs() + cpu.y) & 0xffff)); break;
        case 0xb1: { const z = zp(); cpu.a = setZ(rd(((mem[z] | (mem[(z + 1) & 0xff] << 8)) + cpu.y) & 0xffff)); break; }
        case 0xa0: cpu.y = setZ(imm()); break;
        case 0xa4: cpu.y = setZ(rd(zp())); break;
        case 0x85: wr(zp(), cpu.a); break;
        case 0x8d: wr(abs(), cpu.a); break;
        case 0x09: cpu.a = setZ(cpu.a | imm()); break;
        case 0xc9: { const r = cpu.a - imm(); cpu.c = r >= 0; cpu.z = (r & 0xff) === 0; break; }
        case 0xc0: { const r = cpu.y - imm(); cpu.c = r >= 0; cpu.z = (r & 0xff) === 0; break; }
        case 0xe6: { const a = zp(); wr(a, setZ(rd(a) + 1)); break; }
        case 0xc6: { const a = zp(); wr(a, setZ(rd(a) - 1)); break; }
        case 0x69: { const r = cpu.a + imm() + (cpu.c ? 1 : 0); cpu.c = r > 0xff; cpu.a = setZ(r); break; }
        case 0x18: cpu.c = false; break;
        case 0x48: stack.push({ d: cpu.a }); break;
        case 0x68: cpu.a = setZ(stack.pop().d); break;
        case 0xf0: branch(cpu.z); break;
        case 0xd0: branch(!cpu.z); break;
        case 0x90: branch(!cpu.c); break;
        case 0xb0: branch(cpu.c); break;
        case 0x4c: pc = mem[pc] | (mem[pc + 1] << 8); break;
        case 0x20: { const t = abs(); stack.push({ r: pc }); pc = t; break; }
        case 0x60: { const e = stack.pop(); if (!e) return; pc = e.r; break; }
        default: throw new Error(`unhandled opcode $${op.toString(16)} at $${(pc - 1).toString(16)}`);
      }
    }
    throw new Error("runaway execution");
  }
  run(labels.music_init);
  const init = log;
  const frames = [];
  for (let f = 0; f < nFrames; f++) { log = []; run(labels.music_play); frames.push(log); }
  return { init, frames };
}
