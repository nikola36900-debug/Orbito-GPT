/* eslint-disable */
// Self-contained TinyASR WebAssembly worker (runs single-threaded everywhere, including Vercel without COOP/COEP).
let MEM = null;
let x = null;
let vad = null;
let S = 0;
let M = 0;
const models = {};
const BEAM = 1;

const mem = () => new Uint8Array(MEM.buffer);
function str(p) {
  if (!p) return "";
  const m = mem();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}
function put(b) {
  const p = x.tinyasr_alloc(b.length);
  mem().set(b, p);
  return [p, b.length];
}
function cstr(s) {
  return put(new TextEncoder().encode(s + "\0"));
}
function free(pair) {
  x.tinyasr_dealloc(pair[0], pair[1]);
}
function withPcm(a, f) {
  const p = x.tinyasr_alloc(a.length * 4);
  new Float32Array(MEM.buffer, p, a.length).set(a);
  try {
    return f(p);
  } finally {
    x.tinyasr_dealloc(p, a.length * 4);
  }
}
function createSession(make, lang) {
  const l = cstr(lang || "");
  const err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const ptr = make(l[0], err, 512);
  const e = str(err);
  free(l);
  x.tinyasr_dealloc(err, 512);
  if (!ptr) throw new Error(e || "Could not start TinyASR session");
  return ptr;
}
function loadModel(file, buf) {
  if (models[file]) return;
  const a = put(new Uint8Array(buf));
  const v = put(vad);
  const err = x.tinyasr_alloc(256);
  mem()[err] = 0;
  const ptr = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a);
  free(v);
  const e = str(err);
  x.tinyasr_dealloc(err, 256);
  if (!ptr) throw new Error(e || "Could not load model " + file);
  models[file] = ptr;
}
function stopSession() {
  if (!S) return;
  const evJson = str(x.tinyasr_session_finish(S));
  x.tinyasr_session_free(S);
  S = 0;
  if (evJson) {
    postMessage({ type: "events", ev: JSON.parse(evJson) });
  }
}

onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      vad = new Uint8Array(m.vad);
      const ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), {
        env: { now: () => performance.now() / 1000 },
      }).exports;
      x = ex;
      MEM = ex.memory;
      postMessage({ type: "ready" });
    } else if (m.type === "model") {
      loadModel(m.file, m.buf);
      postMessage({ type: "loaded", file: m.file });
    } else if (m.type === "start") {
      stopSession();
      M = models[m.file];
      if (!M) throw new Error("Model not loaded: " + m.file);
      S = createSession(
        (l, err, n) => x.tinyasr_session_new(M, l, x.tinyasr_clock(), BEAM, 0, err, n),
        m.lang
      );
      postMessage({ type: "started" });
    } else if (m.type === "audio") {
      if (!S) return;
      const evJson = str(withPcm(m.x, (p) => x.tinyasr_session_push(S, p, m.x.length)));
      if (evJson) {
        postMessage({ type: "events", ev: JSON.parse(evJson) });
      }
    } else if (m.type === "stop") {
      stopSession();
      postMessage({ type: "stopped" });
    } else if (m.type === "file") {
      stopSession();
      const modelPtr = models[m.file];
      if (!modelPtr) throw new Error("Model not loaded: " + m.file);
      const totalSec = m.x.length / 16000;
      const f = createSession(
        (l, err, n) => x.tinyasr_file_new(modelPtr, l, BEAM, err, n),
        m.lang
      );
      const drain = () => {
        for (let r; (r = x.tinyasr_file_next(f)); ) {
          postMessage({ type: "events", ev: [{ type: "commit", words: JSON.parse(str(r)) }] });
          postMessage({
            type: "progress",
            done: totalSec > 0 ? Math.min(1, x.tinyasr_file_position(f) / totalSec) : 1,
          });
        }
      };
      for (let off = 0; off < m.x.length; off += 80000) {
        const ch = m.x.subarray(off, Math.min(off + 80000, m.x.length));
        withPcm(ch, (p) => x.tinyasr_file_push(f, p, ch.length));
        drain();
      }
      x.tinyasr_file_finish(f);
      drain();
      x.tinyasr_file_free(f);
      postMessage({ type: "filedone" });
    }
  } catch (err) {
    postMessage({ type: "error", text: String((err && err.message) || err) });
  }
};
