import zlib from "node:zlib";
import { NextResponse } from "next/server";

const MAX_PDF_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_OUT_CHARS = 40_000;

/**
 * Unescapes PDF literal strings: \(, \), \\, \n, \r, \t, \b, \f, octal \ddd.
 */
function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\([0-7]{1,3})/g, (_, oct) =>
      String.fromCharCode(parseInt(oct, 8))
    )
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\b/g, "\b")
    .replace(/\\f/g, "\f")
    .replace(/\\([()\\])/g, "$1")
    .replace(/\\\r?\n/g, "");
}

function decodeHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (!clean) return "";
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const buf = Buffer.from(padded, "hex");
  // Handle UTF-16BE BOM
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString("latin1");
}

/**
 * Extracts text tokens from a PDF content stream (BT ... ET blocks).
 */
function extractFromContentStream(content: string): string {
  const parts: string[] = [];
  const btEt = /BT([\s\S]*?)ET/g;
  let block: RegExpExecArray | null;

  while ((block = btEt.exec(content)) !== null) {
    const body = block[1];
    // Match TJ arrays, Tj literal strings, or Tj hex strings
    const tokenRe =
      /\[([\s\S]*?)\]\s*TJ|\(([^\\()]*(?:\\.[^\\()]*)*)\)\s*Tj|<([0-9A-Fa-f\s]+)>\s*Tj|\(([^\\()]*(?:\\.[^\\()]*)*)\)\s*'|Td|TD|T\*/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(body)) !== null) {
      if (m[1] !== undefined) {
        const arr = m[1];
        const innerRe =
          /\(([^\\()]*(?:\\.[^\\()]*)*)\)|<([0-9A-Fa-f\s]+)>|(-?\d+(?:\.\d+)?)/g;
        let im: RegExpExecArray | null;
        let seg = "";
        while ((im = innerRe.exec(arr)) !== null) {
          if (im[1] !== undefined) {
            seg += unescapePdfString(im[1]);
          } else if (im[2] !== undefined) {
            seg += decodeHexString(im[2]);
          } else if (im[3] !== undefined && parseFloat(im[3]) < -180) {
            seg += " ";
          }
        }
        if (seg.trim()) parts.push(seg);
      } else if (m[2] !== undefined) {
        const s = unescapePdfString(m[2]);
        if (s.trim()) parts.push(s);
      } else if (m[3] !== undefined) {
        const s = decodeHexString(m[3]);
        if (s.trim()) parts.push(s);
      } else if (m[4] !== undefined) {
        const s = unescapePdfString(m[4]);
        if (s.trim()) parts.push(`\n${s}`);
      } else if (m[0] === "T*" || m[0] === "Td" || m[0] === "TD") {
        parts.push("\n");
      }
    }
    parts.push("\n");
  }

  return parts.join("");
}

/**
 * Zero-dependency server-side PDF text extractor (supports uncompressed &
 * FlateDecode compressed text PDFs reliably on Vercel serverless).
 */
function extractPdfText(pdfBuffer: Buffer): { text: string; pages: number } {
  const latin = pdfBuffer.toString("latin1");
  const pageMatches = latin.match(/\/Type\s*\/Page(?!s)\b/g);
  const pages = pageMatches ? pageMatches.length : 1;

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < pdfBuffer.length) {
    const startIdx = latin.indexOf("stream", cursor);
    if (startIdx === -1) break;

    let dataStart = startIdx + 6;
    if (latin[dataStart] === "\r" && latin[dataStart + 1] === "\n") {
      dataStart += 2;
    } else if (latin[dataStart] === "\n" || latin[dataStart] === "\r") {
      dataStart += 1;
    } else {
      cursor = startIdx + 6;
      continue;
    }

    const endIdx = latin.indexOf("endstream", dataStart);
    if (endIdx === -1) break;

    const headerSlice = latin.slice(Math.max(0, startIdx - 400), startIdx);
    const isFlate = /\/FlateDecode\b/.test(headerSlice);
    const isImage = /\/Subtype\s*\/Image\b/.test(headerSlice);

    if (!isImage) {
      let rawEnd = endIdx;
      if (latin[rawEnd - 1] === "\n") rawEnd--;
      if (latin[rawEnd - 1] === "\r") rawEnd--;
      const slice = pdfBuffer.subarray(dataStart, Math.max(dataStart, rawEnd));

      let decoded = "";
      if (isFlate) {
        try {
          decoded = zlib.inflateSync(slice).toString("latin1");
        } catch {
          try {
            decoded = zlib.inflateRawSync(slice).toString("latin1");
          } catch {
            decoded = "";
          }
        }
      } else {
        decoded = slice.toString("latin1");
      }

      if (decoded.includes("BT") && decoded.includes("ET")) {
        const extracted = extractFromContentStream(decoded);
        if (extracted.trim()) chunks.push(extracted);
      }
    }

    cursor = endIdx + 9;
    if (chunks.join("").length >= MAX_OUT_CHARS) break;
  }

  const normalized = chunks
    .join("\n")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F\u0900-\u097F]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_OUT_CHARS);

  return { text: normalized, pages };
}

export async function POST(req: Request) {
  try {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return NextResponse.json(
        { error: "Invalid PDF upload." },
        { status: 400 }
      );
    }

    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "No PDF file received." },
        { status: 400 }
      );
    }

    if (file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: "PDF is too large (max 12 MB)." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!buffer.subarray(0, 5).toString("ascii").startsWith("%PDF-")) {
      return NextResponse.json(
        { error: "Uploaded file is not a valid PDF document." },
        { status: 400 }
      );
    }

    const { text, pages } = extractPdfText(buffer);
    if (!text || text.length < 3) {
      return NextResponse.json(
        {
          error:
            "This PDF appears to be scanned/image-only or uses custom font encoding. Snap a screenshot or photo of the page for instant Qwen Vision OCR!",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      name: file.name,
      size: file.size,
      pages,
      text,
    });
  } catch (error) {
    console.error("Orbito GPT PDF Extract Error:", error);
    return NextResponse.json(
      { error: "Could not extract text from PDF." },
      { status: 500 }
    );
  }
}
