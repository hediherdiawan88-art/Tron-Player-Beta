import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Languages, Minus, Plus, Sparkles, Upload } from 'lucide-react';
import { findActiveLyricIndex, formatTime, parseLyrics } from '../engine/lyricsParser';
import type { MediaTrack } from '../types/media';

interface LyricsPanelProps {
  track: MediaTrack;
  currentTime: number;
  offsetSec: number;
  compact?: boolean;
  onSeek: (time: number) => void;
  onOffsetChange: (nextOffset: number) => void;
  onSaveLyrics: (lrcText: string) => void;
  onAiLyricsAction: (mode: 'translate' | 'generate_sync' | 'format_lrc', targetLang: string) => Promise<void>;
  isAiBusy: boolean;
}

export function LyricsPanel({
  track,
  currentTime,
  offsetSec,
  compact = false,
  onSeek,
  onOffsetChange,
  onSaveLyrics,
  onAiLyricsAction,
  isAiBusy,
}: LyricsPanelProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(track.lrcText || '');
  const [targetLang, setTargetLang] = useState('Bahasa Indonesia');
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(track.lrcText || '');
    setEditing(false);
  }, [track.id, track.lrcText]);

  const lines = useMemo(() => parseLyrics(track.lrcText || ''), [track.lrcText]);
  const activeIdx = useMemo(
    () => findActiveLyricIndex(lines, currentTime, offsetSec),
    [lines, currentTime, offsetSec]
  );

  useEffect(() => {
    if (!editing && activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIdx, editing]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSaveLyrics(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  if (compact) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <span className="text-sm font-medium text-white">Lirik Real-Time</span>
          <div className="flex items-center gap-1.5 font-mono-tabular text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onOffsetChange(Math.round((offsetSec - 0.2) * 10) / 10)}
              className="p-1 hover:text-white cursor-pointer"
              title="Mundurkan sinkronisasi lirik"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span>{offsetSec >= 0 ? `+${offsetSec.toFixed(1)}s` : `${offsetSec.toFixed(1)}s`}</span>
            <button
              type="button"
              onClick={() => onOffsetChange(Math.round((offsetSec + 0.2) * 10) / 10)}
              className="p-1 hover:text-white cursor-pointer"
              title="Majukan sinkronisasi lirik"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto tron-scroll py-4 space-y-2.5 pr-1">
          {lines.length === 0 ? (
            <div className="text-center py-10 space-y-3">
              <p className="text-sm text-slate-400">Belum ada lirik untuk media ini.</p>
              <button
                type="button"
                onClick={() => onAiLyricsAction('generate_sync', targetLang)}
                disabled={isAiBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#38BDF8] text-[#0A0B0E] hover:bg-[#7DD3FC] disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isAiBusy ? 'Menyusun...' : 'Buat Lirik AI'}
              </button>
            </div>
          ) : (
            lines.map((line, i) => {
              const isActive = i === activeIdx;
              const isPast = i < activeIdx;
              return (
                <button
                  key={`${line.time}-${i}`}
                  ref={isActive ? activeRef : null}
                  type="button"
                  onClick={() => onSeek(Math.max(0, line.time + offsetSec))}
                  className={`w-full text-left py-1 px-2 rounded-lg transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'text-white font-semibold text-base bg-white/[0.06]'
                      : isPast
                      ? 'text-slate-500 hover:text-slate-300 text-sm'
                      : 'text-slate-400 hover:text-white text-sm'
                  }`}
                >
                  {line.text}
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white tracking-tight">
            Lirik Tersinkronisasi Real-Time
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            Klik baris mana saja untuk melompat ke waktu tersebut. Mendukung format .lrc, .srt, dan .vtt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-[#171A22] border border-white/10 rounded-lg px-2 py-1 text-xs font-mono-tabular text-slate-300">
            <span className="text-slate-500 pr-1">Offset</span>
            <button
              type="button"
              onClick={() => onOffsetChange(Math.round((offsetSec - 0.1) * 10) / 10)}
              className="p-1 hover:text-white cursor-pointer"
              aria-label="Kurangi offset lirik"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[44px] text-center">
              {offsetSec >= 0 ? `+${offsetSec.toFixed(1)}s` : `${offsetSec.toFixed(1)}s`}
            </span>
            <button
              type="button"
              onClick={() => onOffsetChange(Math.round((offsetSec + 0.1) * 10) / 10)}
              className="p-1 hover:text-white cursor-pointer"
              aria-label="Tambah offset lirik"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".lrc,.srt,.vtt,.txt"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#171A22] border border-white/10 text-slate-200 hover:border-white/25 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Impor Lirik
          </button>

          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#171A22] border border-white/10 text-slate-200 hover:border-white/25 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            {editing ? 'Tutup Editor' : 'Edit Lirik'}
          </button>
        </div>
      </div>

      {/* AI Lyrics Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-white/[0.08]">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>Bahasa target AI</span>
          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="bg-[#171A22] border border-white/10 rounded-md px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#38BDF8]"
          >
            <option value="Bahasa Indonesia">Bahasa Indonesia</option>
            <option value="English">English</option>
            <option value="日本語">Jepang</option>
            <option value="한국어">Korea</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onAiLyricsAction('translate', targetLang)}
            disabled={isAiBusy || !track.lrcText?.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#171A22] border border-white/10 text-slate-200 hover:border-[#38BDF8]/50 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            Terjemahkan AI
          </button>
          <button
            type="button"
            onClick={() => onAiLyricsAction('format_lrc', targetLang)}
            disabled={isAiBusy || !track.lrcText?.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#171A22] border border-white/10 text-slate-200 hover:border-[#38BDF8]/50 hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Sinkronkan LRC
          </button>
          <button
            type="button"
            onClick={() => onAiLyricsAction('generate_sync', targetLang)}
            disabled={isAiBusy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#38BDF8] text-[#0A0B0E] hover:bg-[#7DD3FC] disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isAiBusy ? 'Memproses...' : 'Buat Lirik AI'}
          </button>
        </div>
      </div>

      {editing ? (
        <div className="space-y-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="[00:02.00] Contoh baris lirik pertama&#10;[00:06.50] Baris berikutnya"
            className="w-full h-80 bg-[#111318] border border-white/[0.08] rounded-xl p-4 font-mono text-sm text-slate-200 leading-relaxed focus:outline-none focus:border-[#38BDF8]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveLyrics(draft);
                setEditing(false);
              }}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-[#38BDF8] text-[#0A0B0E] hover:bg-[#7DD3FC] cursor-pointer"
            >
              Simpan Lirik
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-6 max-h-[420px] overflow-y-auto tron-scroll space-y-2">
          {lines.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <p className="text-slate-400">Belum ada lirik yang dimuat untuk "{track.title}".</p>
              <p className="text-xs text-slate-500">
                Impor file .lrc / .srt / .vtt, tulis manual di editor, atau gunakan Buat Lirik AI.
              </p>
            </div>
          ) : (
            lines.map((line, idx) => {
              const isActive = idx === activeIdx;
              const isPast = idx < activeIdx;
              return (
                <button
                  key={`${line.time}-${idx}`}
                  ref={isActive ? activeRef : null}
                  type="button"
                  onClick={() => onSeek(Math.max(0, line.time + offsetSec))}
                  className={`w-full flex items-baseline gap-4 text-left px-3 py-2.5 rounded-lg transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'bg-white/[0.06] text-white'
                      : isPast
                      ? 'text-slate-500 hover:text-slate-300 hover:bg-white/[0.02]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.03]'
                  }`}
                >
                  <span
                    className={`font-mono-tabular text-xs shrink-0 w-12 ${
                      isActive ? 'text-[#38BDF8]' : 'text-slate-600'
                    }`}
                  >
                    {formatTime(line.time + offsetSec)}
                  </span>
                  <span className={isActive ? 'font-display text-xl sm:text-2xl font-semibold leading-snug' : 'text-base sm:text-lg leading-snug'}>
                    {line.text}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
