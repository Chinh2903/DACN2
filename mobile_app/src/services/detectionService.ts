import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer } from 'expo-video';
import * as VideoThumbnails from 'expo-video-thumbnails';
import {
  AppSettings,
  CountsState,
  DetectionBox,
  DetectionEvent,
  Direction,
  ObjectClass,
} from '../types';

export interface VideoFrameBoxes {
  timeSec: number;
  boxes: DetectionBox[];
}

export interface VideoDetectionResult {
  videoUrl: string;
  counts: CountsState;
  totalFrames: number;
  latencyMs: number;
  events?: DetectionEvent[];
  timeline?: VideoFrameBoxes[];
  aspectRatio?: number;
}

export function cleanBase64(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  const payload =
    trimmed.startsWith('data:') && commaIdx !== -1
      ? trimmed.slice(commaIdx + 1)
      : trimmed;
  return payload.replace(/\s+/g, '');
}

function xhrBlobToBase64(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      const blob = xhr.response;
      if (!blob) {
        reject(new Error('Không đọc được blob từ file tạm.'));
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        if (!res) {
          reject(new Error('FileReader trả về dữ liệu rỗng.'));
          return;
        }
        resolve(cleanBase64(res));
      };
      reader.onerror = () => reject(new Error('Lỗi FileReader khi đọc frame.'));
      reader.readAsDataURL(blob);
    };
    xhr.onerror = () => reject(new Error('Không mở được URI file cục bộ.'));
    xhr.responseType = 'blob';
    xhr.open('GET', uri, true);
    xhr.send(null);
  });
}

export async function readUriAsBase64(uri: string): Promise<string> {
  try {
    return await xhrBlobToBase64(uri);
  } catch {
    // Fall through
  }

  try {
    const raw = await LegacyFileSystem.readAsStringAsync(uri, {
      encoding: 'base64',
    });
    if (raw) return cleanBase64(raw);
  } catch {
    // Fall through
  }

  const raw = await new File(uri).base64();
  return cleanBase64(raw);
}

export function normalizeClassName(rawName: string): ObjectClass | null {
  const lower = rawName.trim().toLowerCase();
  if (
    !lower ||
    lower.includes('other') ||
    lower === 'background' ||
    lower === 'unknown' ||
    lower === 'none'
  ) {
    return null;
  }
  if (
    lower.includes('can') ||
    lower.includes('tin') ||
    lower.includes('lon') ||
    lower === '1'
  ) {
    return 'can';
  }
  if (
    lower.includes('bottle') ||
    lower.includes('plastic') ||
    lower.includes('pet') ||
    lower.includes('chai') ||
    lower === '0'
  ) {
    return 'bottle';
  }
  return 'bottle';
}

function sanitizeSlug(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const parts = trimmed.split('/').filter(Boolean);
    return parts[parts.length - 1] || trimmed;
  }
  return trimmed;
}

function sanitizeModelId(input: string): string {
  let trimmed = input.trim().replace(/^\/+|\/+$/g, '');
  trimmed = trimmed.replace(/^https?:\/\/[^/]+\//i, '');
  return trimmed
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function mapPredictions(
  preds: any[],
  w: number,
  h: number,
  confThreshold: number
): DetectionBox[] {
  const results: DetectionBox[] = [];
  for (let idx = 0; idx < preds.length; idx++) {
    const p = preds[idx];
    const conf = Number(p?.confidence ?? 1);
    if (conf < confThreshold) continue;

    const rawCls = String(p?.class ?? p?.class_name ?? p?.label ?? '');
    const label = normalizeClassName(rawCls);
    if (!label) continue;

    const bw = (Number(p?.width) || 0) / w;
    const bh = (Number(p?.height) || 0) / h;
    const bx = (Number(p?.x) || 0) / w - bw / 2;
    const by = (Number(p?.y) || 0) / h - bh / 2;
    const trackId = Number(p?.tracker_id ?? p?.track_id ?? results.length + 1);

    results.push({
      id: `${Date.now()}-${idx}-${trackId}`,
      trackId,
      label,
      confidence: conf,
      x: Math.max(0, Math.min(1, bx)),
      y: Math.max(0, Math.min(1, by)),
      width: Math.max(0, Math.min(1, bw)),
      height: Math.max(0, Math.min(1, bh)),
    });
  }
  return results;
}

function extractWorkflowPredictions(
  firstOut: any,
  fallbackW: number,
  fallbackH: number
): { preds: any[]; w: number; h: number } {
  if (!firstOut || typeof firstOut !== 'object') {
    return { preds: [], w: fallbackW, h: fallbackH };
  }

  const tracked = firstOut.tracked_detections;
  if (
    tracked &&
    Array.isArray(tracked.predictions) &&
    tracked.predictions.length > 0
  ) {
    return {
      preds: tracked.predictions,
      w: tracked.image?.width || firstOut.predictions?.image?.width || fallbackW,
      h: tracked.image?.height || firstOut.predictions?.image?.height || fallbackH,
    };
  }

  const direct = firstOut.predictions ?? firstOut;
  if (Array.isArray(direct)) {
    return { preds: direct, w: fallbackW, h: fallbackH };
  }
  if (direct && typeof direct === 'object' && Array.isArray(direct.predictions)) {
    return {
      preds: direct.predictions,
      w: direct.image?.width || fallbackW,
      h: direct.image?.height || fallbackH,
    };
  }

  for (const val of Object.values(firstOut)) {
    if (val && typeof val === 'object' && Array.isArray((val as any).predictions)) {
      const v: any = val;
      if (v.predictions.length > 0) {
        return {
          preds: v.predictions,
          w: v.image?.width || fallbackW,
          h: v.image?.height || fallbackH,
        };
      }
    }
    if (Array.isArray(val) && val.length > 0) {
      return { preds: val, w: fallbackW, h: fallbackH };
    }
  }

  return { preds: [], w: fallbackW, h: fallbackH };
}

export async function detectImageBase64(
  base64: string,
  imgWidth: number,
  imgHeight: number,
  settings: AppSettings,
  minConfOverride?: number
): Promise<{ boxes: DetectionBox[]; latencyMs: number }> {
  const start = Date.now();
  const payloadBase64 = cleanBase64(base64);
  const effectiveConf = minConfOverride ?? settings.confThreshold;

  if (settings.mode === 'roboflow') {
    const apiKey = settings.roboflowApiKey.trim();
    if (!apiKey) {
      throw new Error('Vui lòng nhập Roboflow API Key trong Cài đặt.');
    }

    const workspace = sanitizeSlug(settings.roboflowWorkspace);
    const workflowId = sanitizeSlug(settings.roboflowWorkflowId);

    if (workspace && workflowId) {
      const url = `https://serverless.roboflow.com/${encodeURIComponent(
        workspace
      )}/workflows/${encodeURIComponent(workflowId)}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          inputs: {
            image: { type: 'base64', value: payloadBase64 },
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(
          `Roboflow Workflow lỗi (${res.status}): ${errText.slice(0, 160)}`
        );
      }

      const data = await res.json();
      const firstOut = Array.isArray(data.outputs) ? data.outputs[0] : data;
      const { preds, w, h } = extractWorkflowPredictions(
        firstOut,
        imgWidth || 640,
        imgHeight || 480
      );

      return {
        boxes: mapPredictions(preds, w, h, effectiveConf),
        latencyMs: Date.now() - start,
      };
    }

    if (!settings.roboflowModelId.trim()) {
      throw new Error(
        'Vui lòng nhập Workspace + Workflow ID hoặc Model ID (vd: project/1) trong Cài đặt.'
      );
    }

    const encodedModelPath = sanitizeModelId(settings.roboflowModelId);
    const confPercent = Math.max(5, Math.round(effectiveConf * 100));
    const url = `https://serverless.roboflow.com/${encodedModelPath}?api_key=${encodeURIComponent(
      apiKey
    )}&confidence=${confPercent}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: payloadBase64,
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(
        `Roboflow Model API lỗi (${res.status}): ${errText.slice(0, 160)}`
      );
    }

    const data = await res.json();
    const w = data.image?.width || imgWidth || 640;
    const h = data.image?.height || imgHeight || 480;
    const preds = Array.isArray(data.predictions) ? data.predictions : [];

    return {
      boxes: mapPredictions(preds, w, h, effectiveConf),
      latencyMs: Date.now() - start,
    };
  }

  if (settings.mode === 'custom_server') {
    if (!settings.customServerUrl.trim()) {
      throw new Error('Vui lòng nhập URL Server YOLOv8 trong Cài đặt.');
    }

    const res = await fetch(settings.customServerUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        image_base64: payloadBase64,
        conf: effectiveConf,
      }),
    });

    if (!res.ok) {
      throw new Error(`Server lỗi HTTP ${res.status}`);
    }

    const data = await res.json();
    const preds = Array.isArray(data.predictions) ? data.predictions : [];
    const boxes: DetectionBox[] = [];
    for (let idx = 0; idx < preds.length; idx++) {
      const p = preds[idx];
      const label = normalizeClassName(String(p.class || p.label || 'bottle'));
      if (!label) continue;
      boxes.push({
        id: `${Date.now()}-${idx}`,
        trackId: Number(p.track_id ?? idx + 1),
        label,
        confidence: Number(p.confidence || p.conf || 0),
        x: Number(p.x || 0),
        y: Number(p.y || 0),
        width: Number(p.width || 0),
        height: Number(p.height || 0),
      });
    }

    return { boxes, latencyMs: Date.now() - start };
  }

  return { boxes: [], latencyMs: 0 };
}

/**
 * 2-Stage ByteTrack implementation (motion prediction + High/Low confidence IoU & centroid association)
 * for live Camera streams and on-device video tracking.
 */
interface ByteTrackState {
  trackId: number;
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  confidence: number;
  votes: ObjectClass[];
  counted: boolean;
  lostFrames: number;
}

function boxIoU(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): number {
  const x1 = Math.max(ax, bx);
  const y1 = Math.max(ay, by);
  const x2 = Math.min(ax + aw, bx + bw);
  const y2 = Math.min(ay + ah, by + bh);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  const union = aw * ah + bw * bh - inter;
  return union > 0 ? inter / union : 0;
}

export class ByteTracker {
  private nextId = 1;
  private tracks: ByteTrackState[] = [];
  public counts: CountsState = { bottle: 0, can: 0 };

  reset() {
    this.nextId = 1;
    this.tracks = [];
    this.counts = { bottle: 0, can: 0 };
  }

  private majorityLabel(votes: ObjectClass[]): ObjectClass {
    const bottleCount = votes.filter((v) => v === 'bottle').length;
    return bottleCount >= votes.length - bottleCount ? 'bottle' : 'can';
  }

  update(
    detections: DetectionBox[],
    direction: Direction,
    lineRatio: number,
    maxMatchDist = 0.42,
    highThresh = 0.35,
    trackBuffer = 8
  ): { boxes: DetectionBox[]; crossedEvents: DetectionEvent[] } {
    const crossedEvents: DetectionEvent[] = [];
    const outBoxes: DetectionBox[] = [];

    // 1. Predict next state of existing tracks using velocity (Kalman linear motion step)
    const predicted = this.tracks.map((tr) => ({
      px: tr.x + tr.vx,
      py: tr.y + tr.vy,
      pcx: tr.cx + tr.vx,
      pcy: tr.cy + tr.vy,
    }));

    // 2. Split detections into high-confidence and low-confidence sets (ByteTrack 2-stage split)
    const highDets: DetectionBox[] = [];
    const lowDets: DetectionBox[] = [];
    for (const d of detections) {
      if (d.confidence >= highThresh) highDets.push(d);
      else lowDets.push(d);
    }

    const matchedTracks = new Set<number>();
    const matchedHigh = new Set<number>();

    const applyMatch = (tIdx: number, det: DetectionBox) => {
      const tr = this.tracks[tIdx];
      const prevCx = tr.cx;
      const prevCy = tr.cy;
      const cx = det.x + det.width / 2;
      const cy = det.y + det.height / 2;

      tr.vx = 0.5 * tr.vx + 0.5 * (cx - prevCx);
      tr.vy = 0.5 * tr.vy + 0.5 * (cy - prevCy);
      tr.x = det.x;
      tr.y = det.y;
      tr.width = det.width;
      tr.height = det.height;
      tr.cx = cx;
      tr.cy = cy;
      tr.confidence = det.confidence;
      tr.lostFrames = 0;

      tr.votes.push(det.label);
      if (tr.votes.length > 5) tr.votes.shift();
      const smoothedLabel = this.majorityLabel(tr.votes);

      if (!tr.counted) {
        const crossed =
          (direction === 'left_to_right' && prevCx < lineRatio && cx >= lineRatio) ||
          (direction === 'right_to_left' && prevCx > lineRatio && cx <= lineRatio) ||
          (direction === 'top_to_bottom' && prevCy < lineRatio && cy >= lineRatio) ||
          (direction === 'bottom_to_top' && prevCy > lineRatio && cy <= lineRatio);

        if (crossed) {
          tr.counted = true;
          this.counts[smoothedLabel] += 1;
          crossedEvents.push({
            id: `${Date.now()}-${tr.trackId}-${Math.random().toString(36).slice(2, 6)}`,
            trackId: tr.trackId,
            label: smoothedLabel,
            confidence: det.confidence,
            timestamp: new Date().toLocaleTimeString('vi-VN'),
          });
        }
      }

      outBoxes.push({
        ...det,
        id: `bt-${tr.trackId}`,
        trackId: tr.trackId,
        label: smoothedLabel,
        crossed: tr.counted,
      });
    };

    // 3. Stage 1 Association: Match high-confidence detections to all tracks (active + recently lost)
    const pairs1: { tIdx: number; dIdx: number; score: number }[] = [];
    for (let tIdx = 0; tIdx < this.tracks.length; tIdx++) {
      const tr = this.tracks[tIdx];
      const pred = predicted[tIdx];
      for (let dIdx = 0; dIdx < highDets.length; dIdx++) {
        const det = highDets[dIdx];
        const cx = det.x + det.width / 2;
        const cy = det.y + det.height / 2;
        const dist = Math.hypot(cx - pred.pcx, cy - pred.pcy);
        const iou = boxIoU(
          pred.px,
          pred.py,
          tr.width,
          tr.height,
          det.x,
          det.y,
          det.width,
          det.height
        );
        if (iou >= 0.12 || dist <= maxMatchDist) {
          const distScore = Math.max(0, 1 - dist / Math.max(0.05, maxMatchDist));
          pairs1.push({ tIdx, dIdx, score: 0.6 * iou + 0.4 * distScore });
        }
      }
    }
    pairs1.sort((a, b) => b.score - a.score);
    for (const p of pairs1) {
      if (matchedTracks.has(p.tIdx) || matchedHigh.has(p.dIdx)) continue;
      matchedTracks.add(p.tIdx);
      matchedHigh.add(p.dIdx);
      applyMatch(p.tIdx, highDets[p.dIdx]);
    }

    // 4. Stage 2 Association (ByteTrack): Match low-confidence detections to remaining active tracks
    const pairs2: { tIdx: number; dIdx: number; score: number }[] = [];
    for (let tIdx = 0; tIdx < this.tracks.length; tIdx++) {
      if (matchedTracks.has(tIdx)) continue;
      const tr = this.tracks[tIdx];
      if (tr.lostFrames > 1) continue; // Only active tracks participate in low-conf recovery
      const pred = predicted[tIdx];
      for (let dIdx = 0; dIdx < lowDets.length; dIdx++) {
        const det = lowDets[dIdx];
        const cx = det.x + det.width / 2;
        const cy = det.y + det.height / 2;
        const dist = Math.hypot(cx - pred.pcx, cy - pred.pcy);
        const iou = boxIoU(
          pred.px,
          pred.py,
          tr.width,
          tr.height,
          det.x,
          det.y,
          det.width,
          det.height
        );
        if (iou >= 0.18 || dist <= maxMatchDist * 0.65) {
          const distScore = Math.max(0, 1 - dist / Math.max(0.05, maxMatchDist));
          pairs2.push({ tIdx, dIdx, score: 0.65 * iou + 0.35 * distScore });
        }
      }
    }
    pairs2.sort((a, b) => b.score - a.score);
    const matchedLow = new Set<number>();
    for (const p of pairs2) {
      if (matchedTracks.has(p.tIdx) || matchedLow.has(p.dIdx)) continue;
      matchedTracks.add(p.tIdx);
      matchedLow.add(p.dIdx);
      applyMatch(p.tIdx, lowDets[p.dIdx]);
    }

    // 5. Initialize new tracks from unmatched high-confidence detections
    for (let dIdx = 0; dIdx < highDets.length; dIdx++) {
      if (matchedHigh.has(dIdx)) continue;
      const det = highDets[dIdx];
      const cx = det.x + det.width / 2;
      const cy = det.y + det.height / 2;
      const newTrack: ByteTrackState = {
        trackId: this.nextId++,
        x: det.x,
        y: det.y,
        width: det.width,
        height: det.height,
        cx,
        cy,
        vx: 0,
        vy: 0,
        confidence: det.confidence,
        votes: [det.label],
        counted: false,
        lostFrames: 0,
      };
      this.tracks.push(newTrack);
      matchedTracks.add(this.tracks.length - 1);

      outBoxes.push({
        ...det,
        id: `bt-${newTrack.trackId}`,
        trackId: newTrack.trackId,
        crossed: false,
      });
    }

    // 6. Age unmatched tracks & prune beyond trackBuffer
    const surviving: ByteTrackState[] = [];
    for (let i = 0; i < this.tracks.length; i++) {
      const tr = this.tracks[i];
      if (!matchedTracks.has(i)) {
        tr.lostFrames += 1;
        tr.x += tr.vx;
        tr.y += tr.vy;
        tr.cx += tr.vx;
        tr.cy += tr.vy;
      }
      if (tr.lostFrames <= trackBuffer) {
        surviving.push(tr);
      }
    }
    this.tracks = surviving;

    return { boxes: outBoxes, crossedEvents };
  }
}

export { ByteTracker as LineCrossingTracker };

interface ExtractedFrame {
  timeSec: number;
  base64: string;
  width: number;
  height: number;
}

async function extractWebVideoFrames(
  uri: string,
  maxSamples: number
): Promise<{ frames: ExtractedFrame[]; aspectRatio: number }> {
  const doc: any = (globalThis as any).document;
  if (!doc) {
    throw new Error('Không hỗ trợ trích xuất video trên môi trường này.');
  }

  const video = doc.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.playsInline = true;
  video.src = uri;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Không đọc được metadata của video.'));
  });

  const durationSec =
    Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const scale = Math.min(1, 640 / Math.max(vw, vh));
  const cw = Math.max(1, Math.round(vw * scale));
  const ch = Math.max(1, Math.round(vh * scale));

  const canvas = doc.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');

  const stepSec = Math.max(0.16, durationSec / maxSamples);
  const times: number[] = [];
  for (let t = 0; t < durationSec; t += stepSec) {
    times.push(Number(t.toFixed(3)));
  }

  const frames: ExtractedFrame[] = [];
  for (const t of times) {
    video.currentTime = t;
    await new Promise<void>((resolve) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
    });
    ctx.drawImage(video, 0, 0, cw, ch);
    const dataUrl: string = canvas.toDataURL('image/jpeg', 0.65);
    frames.push({
      timeSec: t,
      base64: cleanBase64(dataUrl),
      width: cw,
      height: ch,
    });
  }

  return { frames, aspectRatio: vw / vh };
}

async function extractNativeExactFrames(
  uri: string,
  fallbackDurationMs?: number | null,
  maxSamples = 48,
  onExtractProgress?: (current: number, total: number) => void
): Promise<{ frames: ExtractedFrame[]; aspectRatio: number }> {
  const tempPlayer = createVideoPlayer(null);
  let aspectRatio = 16 / 9;

  try {
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          sub?.remove();
          resolve();
        }
      };
      const sub = tempPlayer.addListener('statusChange', (ev) => {
        if (ev.status === 'readyToPlay' || ev.status === 'error') {
          finish();
        }
      });
      tempPlayer.replaceAsync(uri).catch(() => finish());
      setTimeout(finish, 2500);
    });

    let durationSec =
      Number.isFinite(tempPlayer.duration) && tempPlayer.duration > 0
        ? tempPlayer.duration
        : 0;

    if (durationSec <= 0 && fallbackDurationMs && fallbackDurationMs > 0) {
      durationSec =
        fallbackDurationMs > 200
          ? fallbackDurationMs / 1000
          : fallbackDurationMs;
    }
    if (durationSec <= 0) {
      durationSec = 6;
    }

    const endSec = Math.max(0.05, durationSec - 0.06);
    const targetCount = Math.min(
      maxSamples,
      Math.max(12, Math.ceil(durationSec * 6))
    );
    const stepSec = endSec / Math.max(1, targetCount - 1);

    const sampleTimesSec: number[] = [];
    for (let i = 0; i < targetCount; i++) {
      sampleTimesSec.push(Number(Math.min(endSec, i * stepSec).toFixed(3)));
    }

    const frames: ExtractedFrame[] = [];
    let useKotlinRawInlineDuration = false;

    for (let i = 0; i < sampleTimesSec.length; i++) {
      const tSec = sampleTimesSec[i];
      onExtractProgress?.(i + 1, sampleTimesSec.length);

      try {
        // Workaround for Android List<kotlin.time.Duration> inline value class Long erasure
        const timeArg = useKotlinRawInlineDuration
          ? Math.round(tSec * 1_000_000_000) * 2
          : tSec;

        let thumbs = await tempPlayer.generateThumbnailsAsync([timeArg], {
          maxWidth: 640,
          maxHeight: 640,
        });
        let thumb = thumbs[0];

        if (
          thumb &&
          !useKotlinRawInlineDuration &&
          tSec >= 0.2 &&
          typeof thumb.actualTime === 'number' &&
          thumb.actualTime < 0.02
        ) {
          (thumb as any).release?.();
          useKotlinRawInlineDuration = true;
          const rawArg = Math.round(tSec * 1_000_000_000) * 2;
          thumbs = await tempPlayer.generateThumbnailsAsync([rawArg], {
            maxWidth: 640,
            maxHeight: 640,
          });
          thumb = thumbs[0];
        }

        if (!thumb) continue;

        if (thumb.width && thumb.height) {
          aspectRatio = thumb.width / thumb.height;
        }

        const ctx = ImageManipulator.manipulate(thumb);
        const imgRef = await ctx.renderAsync();
        const saved = await imgRef.saveAsync({
          base64: true,
          compress: 0.62,
          format: SaveFormat.JPEG,
        });

        (imgRef as any).release?.();
        (ctx as any).release?.();
        (thumb as any).release?.();

        if (saved.uri) {
          LegacyFileSystem.deleteAsync(saved.uri, { idempotent: true }).catch(
            () => {}
          );
        }

        if (saved.base64) {
          frames.push({
            timeSec: tSec,
            base64: cleanBase64(saved.base64),
            width: saved.width || thumb.width || 640,
            height: saved.height || thumb.height || 480,
          });
        }
      } catch {
        // Skip unreadable tail frame
      }
    }

    return { frames, aspectRatio };
  } finally {
    try {
      (tempPlayer as any).release?.();
    } catch {
      // Ignore player release errors
    }
  }
}

async function isByteTrackServerReachable(baseUrl: string): Promise<boolean> {
  if (!baseUrl) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.roboflow_bytetrack);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function detectVideoViaServerRoboflowByteTrack(
  uri: string,
  baseUrl: string,
  settings: AppSettings
): Promise<VideoDetectionResult> {
  const start = Date.now();
  const endpoint = `${baseUrl}/predict_video_roboflow`;

  const formData = new FormData();
  formData.append('file', {
    uri,
    name: 'upload.mp4',
    type: 'video/mp4',
  } as any);
  formData.append('roboflow_api_key', settings.roboflowApiKey.trim());
  formData.append('roboflow_workspace', sanitizeSlug(settings.roboflowWorkspace));
  formData.append(
    'roboflow_workflow_id',
    sanitizeSlug(settings.roboflowWorkflowId)
  );
  formData.append('roboflow_model_id', settings.roboflowModelId.trim());
  formData.append('conf', String(settings.confThreshold));
  formData.append('direction', settings.direction);
  formData.append('line_ratio', String(settings.lineRatio));

  const data: any = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Phản hồi server ByteTrack không hợp lệ.'));
        }
      } else {
        reject(
          new Error(
            `Server Roboflow+ByteTrack lỗi (${xhr.status}): ${(
              xhr.responseText || ''
            ).slice(0, 160)}`
          )
        );
      }
    };
    xhr.onerror = () => {
      reject(new Error('Không thể kết nối server ByteTrack để xử lý video.'));
    };
    xhr.send(formData);
  });

  const nowStr = new Date().toLocaleTimeString('vi-VN');
  const events: DetectionEvent[] = Array.isArray(data.events)
    ? data.events.map((ev: any, idx: number) => ({
        id: `${Date.now()}-${idx}-${ev.trackId}`,
        trackId: Number(ev.trackId ?? idx + 1),
        label: ev.label === 'can' ? 'can' : 'bottle',
        confidence: Number(ev.confidence ?? settings.confThreshold),
        timestamp: `${nowStr} (F#${ev.frame ?? idx + 1})`,
      }))
    : [];

  return {
    videoUrl: `${baseUrl}${data.video_path}`,
    counts: {
      bottle: Number(data.counts?.bottle ?? 0),
      can: Number(data.counts?.can ?? 0),
    },
    totalFrames: Number(data.total_frames ?? 0),
    latencyMs: Date.now() - start,
    events,
  };
}

async function detectVideoWithOnDeviceRoboflowByteTrack(
  uri: string,
  settings: AppSettings,
  durationMs?: number | null,
  onProgress?: (
    current: number,
    total: number,
    phase?: 'extract' | 'infer' | 'server'
  ) => void
): Promise<VideoDetectionResult> {
  const start = Date.now();
  const maxSamples = 48;
  const tracker = new ByteTracker();
  const timeline: VideoFrameBoxes[] = [];
  const allEvents: DetectionEvent[] = [];

  const extracted =
    Platform.OS === 'web'
      ? await extractWebVideoFrames(uri, maxSamples)
      : await extractNativeExactFrames(
          uri,
          durationMs,
          maxSamples,
          (cur, total) => onProgress?.(cur, total, 'extract')
        );

  const { frames, aspectRatio } = extracted;
  if (frames.length === 0) {
    throw new Error('Không trích xuất được frame nào từ video.');
  }

  const lowThresh = Math.min(0.15, Math.max(0.08, settings.confThreshold * 0.45));
  const rawDetections: DetectionBox[][] = new Array(frames.length);
  let completed = 0;
  let cursor = 0;
  const concurrency = Math.min(4, frames.length);

  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= frames.length) break;
      const f = frames[idx];
      const det = await detectImageBase64(
        f.base64,
        f.width,
        f.height,
        settings,
        lowThresh
      );
      rawDetections[idx] = det.boxes;
      completed += 1;
      onProgress?.(completed, frames.length, 'infer');
    }
  });

  await Promise.all(workers);

  for (let i = 0; i < frames.length; i++) {
    const tracked = tracker.update(
      rawDetections[i] || [],
      settings.direction,
      settings.lineRatio,
      0.44,
      settings.confThreshold,
      8
    );
    timeline.push({ timeSec: frames[i].timeSec, boxes: tracked.boxes });
    allEvents.push(...tracked.crossedEvents);
  }

  return {
    videoUrl: uri,
    counts: { ...tracker.counts },
    totalFrames: frames.length,
    latencyMs: Date.now() - start,
    events: allEvents,
    timeline,
    aspectRatio,
  };
}

export async function testRoboflowConnection(
  settings: AppSettings
): Promise<string> {
  const testPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const res = await detectImageBase64(testPngBase64, 64, 64, {
    ...settings,
    mode: 'roboflow',
  });
  const baseUrl = settings.customServerUrl.trim().replace(/\/predict\/?$/, '');
  const hasBtServer = await isByteTrackServerReachable(baseUrl);
  const btNote = hasBtServer
    ? ' • Server Full-Frame ByteTrack: Sẵn sàng!'
    : '';
  const usingWorkflow =
    settings.roboflowWorkspace.trim() && settings.roboflowWorkflowId.trim();
  return usingWorkflow
    ? `Roboflow Workflow OK (${res.latencyMs} ms)${btNote}`
    : `Roboflow Model OK (${res.latencyMs} ms)${btNote}`;
}

export async function detectVideoUri(
  uri: string,
  settings: AppSettings,
  options?: {
    durationMs?: number | null;
    onProgress?: (
      current: number,
      total: number,
      phase?: 'extract' | 'infer' | 'server'
    ) => void;
  }
): Promise<VideoDetectionResult> {
  const baseUrl = settings.customServerUrl.trim().replace(/\/predict\/?$/, '');

  if (settings.mode === 'roboflow') {
    if (!settings.roboflowApiKey.trim()) {
      throw new Error('Vui lòng nhập Roboflow API Key trong Cài đặt.');
    }

    // Prefer 100% full-frame OpenCV + Ultralytics BYTETracker server pipeline when reachable
    if (await isByteTrackServerReachable(baseUrl)) {
      options?.onProgress?.(0, 0, 'server');
      return detectVideoViaServerRoboflowByteTrack(uri, baseUrl, settings);
    }

    return detectVideoWithOnDeviceRoboflowByteTrack(
      uri,
      settings,
      options?.durationMs,
      options?.onProgress
    );
  }

  const start = Date.now();
  const endpoint = `${baseUrl}/predict_video`;

  const formData = new FormData();
  formData.append('file', {
    uri,
    name: 'upload.mp4',
    type: 'video/mp4',
  } as any);
  formData.append('conf', String(settings.confThreshold));
  formData.append('direction', settings.direction);
  formData.append('line_ratio', String(settings.lineRatio));

  const data: any = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Phản hồi server không hợp lệ.'));
        }
      } else {
        reject(
          new Error(
            `Server xử lý video lỗi (${xhr.status}): ${(
              xhr.responseText || ''
            ).slice(0, 120)}`
          )
        );
      }
    };
    xhr.onerror = () => {
      reject(new Error('Không thể kết nối tới server để upload video.'));
    };
    xhr.send(formData);
  });

  return {
    videoUrl: `${baseUrl}${data.video_path}`,
    counts: {
      bottle: Number(data.counts?.bottle ?? 0),
      can: Number(data.counts?.can ?? 0),
    },
    totalFrames: Number(data.total_frames ?? 0),
    latencyMs: Date.now() - start,
  };
}
