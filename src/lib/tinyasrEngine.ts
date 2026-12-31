/**
 * On-device TinyASR WebAssembly engine for Orbito GPT.
 * - WASM binaries (~881 KB) served locally from `/tinyasr/*.wasm`
 * - Quantized INT4 models + Silero VAD fetched once from Hugging Face (CORS: *)
 *   and cached permanently in the browser Cache API (`orbito-tinyasr-v1`).
 */

const HF_MODELS_BASE =
  "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/";
const MODEL_CACHE_NAME = "orbito-tinyasr-v1";

export type TinyAsrWord = {
  text: string;
  start?: number;
  end?: number;
  join?: boolean;
};

type TinyAsrEvent =
  | { type: "commit"; words: TinyAsrWord[] }
  | { type: "replace"; words: TinyAsrWord[] }
  | { type: "partial"; open: TinyAsrWord[]; tail: TinyAsrWord[] };

type ModelPack = {
  file: string;
  code: string;
  label: string;
  mb: number;
};

export function resolveTinyAsrPack(lang: string): ModelPack {
  if (lang === "hi") {
    return {
      file: "hi-mr-ur.tzf.gz",
      code: "hi", // Hindi with inline English (great for Hinglish too!)
      label: "Hindi / Hinglish",
      mb: 31.8,
    };
  }
  return {
    file: "en-ru-uk.tzf.gz",
    code: "en",
    label: "English",
    mb: 33.4,
  };
}

let worker: Worker | null = null;
let readyPromise: Promise<void> | null = null;
const loadedFiles = new Set<string>();
const loadingFiles = new Map<string, Promise<void>>();
let eventListener: ((ev: TinyAsrEvent[]) => void) | null = null;
let stopResolve: (() => void) | null = null;
let fileResolve: (() => void) | null = null;
let fileReject: ((e: Error) => void) | null = null;
let progressCb: ((pct: number) => void) | null = null;
let initReject: ((e: Error) => void) | null = null;
let initResolve: (() => void) | null = null;
const loadedResolvers = new Map<string, { resolve: () => void; reject: (e: Error) => void }>();

function joinWords(words: TinyAsrWord[]): string {
  let out = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w?.text) continue;
    if (w.text === "\n" || w.text === "\n\n") {
      out += w.text;
    } else {
      if (out && !out.endsWith("\n") && !w.join) out += " ";
      out += w.text;
    }
  }
  return out;
}

export class TinyAsrTranscript {
  private committed: TinyAsrWord[] = [];
  private openW: TinyAsrWord[] = [];
  private tailW: TinyAsrWord[] = [];

  reset() {
    this.committed = [];
    this.openW = [];
    this.tailW = [];
  }

  apply(events: TinyAsrEvent[]) {
    for (const e of events) {
      if (e.type === "commit") {
        this.committed.push(...e.words);
        this.openW = [];
        this.tailW = [];
      } else if (e.type === "replace") {
        this.committed = [...e.words];
        this.openW = [];
        this.tailW = [];
      } else if (e.type === "partial") {
        this.openW = e.open || [];
        this.tailW = e.tail || [];
      }
    }
  }

  text(): string {
    return joinWords([...this.committed, ...this.openW, ...this.tailW]).trim();
  }
}

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf;
  return new Response(
    new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))
  ).arrayBuffer();
}

async function fetchCachedWithProgress(
  url: string,
  expectedMb: number,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<ArrayBuffer> {
  const cache =
    typeof caches !== "undefined" ? await caches.open(MODEL_CACHE_NAME) : null;
  if (cache) {
    const hit = await cache.match(url);
    if (hit) {
      const buf = await hit.arrayBuffer();
      onProgress?.(buf.byteLength, buf.byteLength);
      return buf;
    }
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Download failed (${res.status}) for ${url}`);
  }

  const total = Number(res.headers.get("content-length")) || expectedMb * 1e6;
  if (!res.body) {
    const buf = await res.arrayBuffer();
    if (cache) {
      void cache.put(url, new Response(buf.slice(0))).catch(() => {});
    }
    onProgress?.(buf.byteLength, buf.byteLength);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  onProgress?.(0, total);
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      got += value.byteLength;
      onProgress?.(got, Math.max(total, got));
    }
  }

  const blob = new Blob(chunks as BlobPart[]);
  const buf = await blob.arrayBuffer();
  if (cache) {
    void cache.put(url, new Response(buf.slice(0))).catch(() => {});
  }
  return buf;
}

async function pickWasm(): Promise<ArrayBuffer> {
  try {
    const r = await fetch("/tinyasr/tinyasr-relaxed.wasm");
    if (r.ok) {
      const b = await r.arrayBuffer();
      if (WebAssembly.validate(b)) return b;
    }
  } catch {
    // Fall back to baseline SIMD build
  }
  const r2 = await fetch("/tinyasr/tinyasr.wasm");
  if (!r2.ok) {
    throw new Error("Could not load TinyASR WebAssembly binary.");
  }
  return r2.arrayBuffer();
}

function handleWorkerMessage(ev: MessageEvent) {
  const m = ev.data;
  if (m.type === "ready") {
    initResolve?.();
    initResolve = null;
    initReject = null;
  } else if (m.type === "loaded") {
    loadedFiles.add(m.file);
    const r = loadedResolvers.get(m.file);
    if (r) {
      loadedResolvers.delete(m.file);
      r.resolve();
    }
  } else if (m.type === "events") {
    eventListener?.(m.ev || []);
  } else if (m.type === "stopped") {
    stopResolve?.();
    stopResolve = null;
  } else if (m.type === "progress") {
    progressCb?.(m.done ?? 0);
  } else if (m.type === "filedone") {
    fileResolve?.();
    fileResolve = null;
    fileReject = null;
  } else if (m.type === "error") {
    const err = new Error(m.text || "TinyASR error");
    if (initReject) {
      initReject(err);
      initResolve = null;
      initReject = null;
    }
    if (fileReject) {
      fileReject(err);
      fileResolve = null;
      fileReject = null;
    }
    for (const [, r] of loadedResolvers) r.reject(err);
    loadedResolvers.clear();
  }
}

export async function ensureTinyAsrReady(
  lang: string,
  onDownload?: (status: string, pct: number) => void
): Promise<ModelPack> {
  if (!readyPromise) {
    readyPromise = (async () => {
      onDownload?.("Loading TinyASR runtime…", 0.05);
      const [wasm, vadGz] = await Promise.all([
        pickWasm(),
        fetchCachedWithProgress(
          `${HF_MODELS_BASE}silero_vad.onnx.gz`,
          1.9,
          (a, b) => onDownload?.("Downloading VAD…", b ? a / b : 0.2)
        ),
      ]);
      const vad = await gunzip(vadGz);

      worker = new Worker("/tinyasr/worker.js");
      worker.onmessage = handleWorkerMessage;

      await new Promise<void>((resolve, reject) => {
        initResolve = resolve;
        initReject = reject;
        worker!.postMessage({ type: "init", wasm, vad }, [wasm, vad]);
      });
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }

  await readyPromise;
  const pack = resolveTinyAsrPack(lang);

  if (!loadedFiles.has(pack.file)) {
    let p = loadingFiles.get(pack.file);
    if (!p) {
      p = (async () => {
        const gz = await fetchCachedWithProgress(
          `${HF_MODELS_BASE}${pack.file}`,
          pack.mb,
          (a, b) =>
            onDownload?.(
              `Downloading TinyASR ${pack.label} (${(a / 1e6).toFixed(1)}/${(
                b / 1e6
              ).toFixed(1)} MB)`,
              b ? a / b : 0
            )
        );
        onDownload?.(`Initializing TinyASR ${pack.label}…`, 1);
        const buf = await gunzip(gz);
        await new Promise<void>((resolve, reject) => {
          loadedResolvers.set(pack.file, { resolve, reject });
          worker!.postMessage({ type: "model", file: pack.file, buf }, [buf]);
        });
      })().finally(() => {
        loadingFiles.delete(pack.file);
      });
      loadingFiles.set(pack.file, p);
    }
    await p;
  }

  return pack;
}

export async function startTinyAsrSession(
  pack: ModelPack,
  onEvents: (ev: TinyAsrEvent[]) => void
): Promise<void> {
  eventListener = onEvents;
  worker!.postMessage({ type: "start", file: pack.file, lang: pack.code });
}

export function pushTinyAsrAudio(pcm16k: Float32Array): void {
  if (!worker) return;
  worker.postMessage({ type: "audio", x: pcm16k }, [pcm16k.buffer]);
}

export async function stopTinyAsrSession(): Promise<void> {
  if (!worker) return;
  await new Promise<void>((resolve) => {
    stopResolve = resolve;
    worker!.postMessage({ type: "stop" });
    // Safety timeout in case worker already stopped
    window.setTimeout(() => {
      if (stopResolve === resolve) {
        stopResolve = null;
        resolve();
      }
    }, 4000);
  });
  eventListener = null;
}

/**
 * Transcribes any browser-decodable audio file 100% locally using TinyASR WASM.
 */
export async function transcribeFileWithTinyAsr(
  file: File,
  lang: string,
  onStatus?: (label: string, pct: number) => void
): Promise<string> {
  const pack = await ensureTinyAsrReady(lang, onStatus);
  onStatus?.(`Decoding ${file.name}…`, 0.1);

  const tmp = new AudioContext();
  const decoded = await tmp.decodeAudioData(await file.arrayBuffer());
  void tmp.close();

  const off = new OfflineAudioContext(
    1,
    Math.ceil(decoded.duration * 16000),
    16000
  );
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0).slice();

  const acc = new TinyAsrTranscript();
  eventListener = (ev) => acc.apply(ev);
  progressCb = (p) => onStatus?.(`Transcribing locally… ${Math.round(p * 100)}%`, p);

  await new Promise<void>((resolve, reject) => {
    fileResolve = resolve;
    fileReject = reject;
    worker!.postMessage({ type: "file", file: pack.file, lang: pack.code, x: pcm }, [
      pcm.buffer,
    ]);
  });

  eventListener = null;
  progressCb = null;
  return acc.text();
}

/**
 * Opens the microphone at native rate and resamples to 16 kHz mono chunks via AudioWorklet.
 */
export async function openTinyAsrMic(
  onChunk: (pcm16k: Float32Array) => void,
  onLevel?: (lv: number) => void
): Promise<{ stream: MediaStream; ctx: AudioContext }> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const ctx = new AudioContext();
  const workletSrc = `class P extends AudioWorkletProcessor{constructor(){super();this.r=sampleRate/16000;this.t=0;this.p=0;this.q=0;this.o=[]}
process(i){const c=i[0][0];if(!c)return true;const r=this.r,n=c.length,x=new Float32Array(n);
for(let j=0;j<n;j++){const a=j>0?c[j-1]:this.p,b=c[j],d=j+1<n?c[j+1]:c[j];x[j]=r>=2?(a+b+d)/3:b}
let t=this.t;while(t<n-1){const k=Math.floor(t),f=t-k,a=k<0?this.q:x[k];this.o.push(a+(x[k+1]-a)*f);t+=r}
this.t=t-n;this.p=c[n-1];this.q=x[n-1];
if(this.o.length>=640){const o=Float32Array.from(this.o);this.o=[];this.port.postMessage(o,[o.buffer])}return true}}
registerProcessor("tinyasr-p",P)`;

  const blobUrl = URL.createObjectURL(
    new Blob([workletSrc], { type: "text/javascript" })
  );
  await ctx.audioWorklet.addModule(blobUrl);
  URL.revokeObjectURL(blobUrl);

  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "tinyasr-p");
  node.port.onmessage = (ev) => {
    const pcm: Float32Array = ev.data;
    if (onLevel) {
      let sum = 0;
      for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
      onLevel(Math.min(1, Math.max(0.08, Math.sqrt(sum / pcm.length) * 6)));
    }
    onChunk(pcm);
  };
  src.connect(node);
  if (ctx.state === "suspended") await ctx.resume();
  return { stream, ctx };
}
