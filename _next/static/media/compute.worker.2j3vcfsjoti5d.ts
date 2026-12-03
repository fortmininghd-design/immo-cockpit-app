/// <reference lib="webworker" />
/**
 * Rechen- und Bild-Worker (PROMPT v2 §3.5): Monte Carlo, Tornado, Foto-Verarbeitung.
 * Hält den Hauptthread frei (INP < 200 ms).
 */
import * as Comlink from "comlink";
import { monteCarlo, tornado, type AnalysisInput, type MonteCarloOptions } from "@immo/finance-core";

export interface ProcessedPhoto {
  sha256: string;
  width: number;
  height: number;
  takenAt: string | null;
  main: Blob;
  t1280: Blob;
  t320: Blob;
  mime: string;
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Liest nur DateTimeOriginal aus JPEG-EXIF (alles andere – GPS, Gerät – wird durch Neukodierung verworfen) */
function exifDate(buf: ArrayBuffer): string | null {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let off = 2;
  while (off + 4 < v.byteLength) {
    const marker = v.getUint16(off);
    const len = v.getUint16(off + 2);
    if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) {
      const tiff = off + 10;
      const le = v.getUint16(tiff) === 0x4949;
      const u16 = (o: number) => v.getUint16(o, le);
      const u32 = (o: number) => v.getUint32(o, le);
      const readAscii = (o: number, n: number) => {
        let s = "";
        for (let i = 0; i < n - 1 && o + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(o + i));
        return s;
      };
      const findTag = (ifd: number, tag: number): number | null => {
        const n = u16(ifd);
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12;
          if (u16(e) === tag) return e;
        }
        return null;
      };
      const ifd0 = tiff + u32(tiff + 4);
      const exifPtr = findTag(ifd0, 0x8769);
      if (exifPtr === null) return null;
      const exifIfd = tiff + u32(exifPtr + 8);
      const dt = findTag(exifIfd, 0x9003);
      if (dt === null) return null;
      const s = readAscii(tiff + u32(dt + 8), u32(dt + 4)); // "YYYY:MM:DD HH:MM:SS"
      const m = s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
      return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null;
    }
    off += 2 + len;
  }
  return null;
}

async function encode(bmp: ImageBitmap, maxEdge: number, quality: number): Promise<{ blob: Blob; w: number; h: number }> {
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, w, h);
  let blob = await canvas.convertToBlob({ type: "image/webp", quality });
  if (blob.type !== "image/webp") blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
  return { blob, w, h };
}

const api = {
  async processPhoto(file: Blob): Promise<ProcessedPhoto> {
    const buf = await file.arrayBuffer();
    const sha256 = await sha256Hex(buf);
    const takenAt = exifDate(buf);
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const main = await encode(bmp, 2560, 0.82);
    const t1280 = await encode(bmp, 1280, 0.8);
    const t320 = await encode(bmp, 320, 0.75);
    bmp.close();
    return { sha256, width: main.w, height: main.h, takenAt, main: main.blob, t1280: t1280.blob, t320: t320.blob, mime: main.blob.type };
  },
  monteCarlo(input: AnalysisInput, opts: MonteCarloOptions) {
    return monteCarlo(input, opts);
  },
  tornado(input: AnalysisInput) {
    return tornado(input);
  },
  async sha256(data: ArrayBuffer) {
    return sha256Hex(data);
  },
};

export type ComputeApi = typeof api;
Comlink.expose(api);
