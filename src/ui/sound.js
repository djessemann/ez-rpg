// One sound output for the editor, shared by the playtest (the emulator's
// sound) and song previews. Producers push blocks of samples (-1..1) with
// push(); an AudioWorklet plays them in order and drops old ones if the
// queue gets long. Browsers only allow sound after a tap or key, so wake()
// runs on the first one.
const WORKLET = `
class EzOut extends AudioWorkletProcessor {
  constructor() {
    super();
    this.q = []; this.off = 0;
    this.port.onmessage = (e) => { if (e.data === "clear") { this.q = []; this.off = 0; } else this.q.push(e.data); };
  }
  process(inputs, outputs) {
    const out = outputs[0][0];
    let queued = -this.off;
    for (const b of this.q) queued += b.length;
    while (queued > sampleRate / 6 && this.q.length > 1) { queued -= this.q[0].length - this.off; this.q.shift(); this.off = 0; }
    let i = 0;
    while (i < out.length && this.q.length) {
      const b = this.q[0], n = Math.min(out.length - i, b.length - this.off);
      out.set(b.subarray(this.off, this.off + n), i);
      i += n; this.off += n;
      if (this.off >= b.length) { this.q.shift(); this.off = 0; }
    }
    out.fill(0, i);
    return true;
  }
}
registerProcessor("ez-out", EzOut);
`;

let ctx = null, node = null, ready = null;

function open() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, wake, true);
  if (ctx.audioWorklet) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    ready = ctx.audioWorklet.addModule(url).then(() => {
      URL.revokeObjectURL(url);
      node = new AudioWorkletNode(ctx, "ez-out", { numberOfInputs: 0, outputChannelCount: [1] });
      node.connect(ctx.destination);
    }).catch(() => { node = null; });
  } else {
    // pages not served over https (or from this computer) get no worklet:
    // the same queue, run by an older kind of node
    const q = [];
    let off = 0;
    const sp = ctx.createScriptProcessor(1024, 0, 1);
    sp.onaudioprocess = (e) => {
      const out = e.outputBuffer.getChannelData(0);
      let i = 0;
      while (i < out.length && q.length) {
        const b = q[0], n = Math.min(out.length - i, b.length - off);
        out.set(b.subarray(off, off + n), i);
        i += n; off += n;
        if (off >= b.length) { q.shift(); off = 0; }
      }
      out.fill(0, i);
    };
    sp.connect(ctx.destination);
    node = { port: { postMessage: (m) => {
      if (m === "clear") { q.length = 0; off = 0; return; }
      q.push(m);
      while (q.length > 1 && q.reduce((n, b) => n + b.length, -off) > ctx.sampleRate / 6) { q.shift(); off = 0; }
    } } };
  }
  return ctx;
}

export function soundRate() {
  return open()?.sampleRate ?? 48000;
}

export function wake() {
  if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
}

// queue a block of samples (a Float32Array; it's handed over, don't reuse
// it). Returns false if sound isn't on yet (the block is dropped).
export function push(block) {
  if (!node || ctx.state !== "running") return false;
  node.port.postMessage(block, [block.buffer]);
  return true;
}

// the sound output's clock, in samples (stands still while sound is off)
export const soundClock = () => (ctx ? ctx.currentTime * ctx.sampleRate : 0);

export function clear() {
  if (node) node.port.postMessage("clear");
}

// sound on or off, remembered in this browser
const KEY = "ez-rpg-sound";
export const soundOn = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
export const setSoundOn = (on) => { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* storage blocked */ } };
