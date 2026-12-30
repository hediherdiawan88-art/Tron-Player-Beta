import type { LyricLine } from '../types/media';

function parseTimestamp(str: string): number {
  const clean = str.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

export function parseLyrics(raw: string): LyricLine[] {
  if (!raw || !raw.trim()) return [];
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();

  // Detect SRT / VTT cue blocks
  if (normalized.includes('-->')) {
    const blocks = normalized.replace(/^WEBVTT[^\n]*\n*/i, '').split(/\n{2,}/);
    const lines: LyricLine[] = [];
    for (const block of blocks) {
      const rows = block.split('\n').map((r) => r.trim()).filter(Boolean);
      const timeIdx = rows.findIndex((r) => r.includes('-->'));
      if (timeIdx === -1) continue;
      const startPart = rows[timeIdx].split('-->')[0];
      const text = rows.slice(timeIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (text) {
        lines.push({ time: parseTimestamp(startPart), text });
      }
    }
    return lines.sort((a, b) => a.time - b.time);
  }

  // Detect LRC timestamps [mm:ss.xx]
  const lrcRegex = /\[(\d{1,3}:\d{2}(?:[.,]\d{1,3})?)\]/g;
  const parsed: LyricLine[] = [];

  for (const row of normalized.split('\n')) {
    const trimmed = row.trim();
    if (!trimmed) continue;

    // Skip metadata tags like [ar:...], [ti:...], [al:...]
    if (/^\[(ar|ti|al|by|offset|length|re|ve):/i.test(trimmed)) continue;

    const matches = [...trimmed.matchAll(lrcRegex)];
    if (matches.length > 0) {
      const body = trimmed.replace(lrcRegex, '').trim();
      const wordRE=/<(\d{1,3}:\d{2}(?:[.,]\d{1,3})?)>([^<]*)/g;
      const words=[...body.matchAll(wordRE)].map(m=>({time:parseTimestamp(m[1]),text:m[2]})).filter(w=>w.text.trim());
      const text=body.replace(/<\d{1,3}:\d{2}(?:[.,]\d{1,3})?>/g,'').trim();
      if (!text) continue;
      for (const m of matches) {
        parsed.push({ time: parseTimestamp(m[1]), text, ...(words.length&&matches.length===1?{words}:{}) });
      }
    }
  }

  if (parsed.length > 0) {
    return parsed.sort((a, b) => a.time - b.time);
  }

  // Plain text fallback — evenly spaced every 4.5s
  return normalized
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((text, idx) => ({ time: idx * 4.5, text }));
}

export function findActiveLyricIndex(lines: LyricLine[], currentTime: number, offsetSec: number): number {
  if (lines.length === 0) return -1;
  const t = currentTime - offsetSec;
  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].time <= t) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return result;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
