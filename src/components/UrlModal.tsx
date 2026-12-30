import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { MediaKind } from '../types/media';

interface UrlModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (payload: { url: string; title: string; artist: string; kind: MediaKind }) => void;
}

export function UrlModal({ open, onClose, onAdd }: UrlModalProps) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [kind, setKind] = useState<MediaKind>('audio');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl) return;
    onAdd({
      url: cleanUrl,
      title: title.trim() || cleanUrl.split('/').pop()?.split('?')[0] || 'Stream Media',
      artist: artist.trim() || 'Stream Jaringan',
      kind,
    });
    setUrl('');
    setTitle('');
    setArtist('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="url-modal-title"
    >
      <div className="w-full max-w-md bg-[#F2F4F7] border border-black/10 rounded-xl p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <h3 id="url-modal-title" className="font-display text-lg font-semibold text-[#262B35]">
            Tambah URL Media
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#58616F] hover:text-[#262B35] hover:bg-white/5 cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#535B69]">URL Stream Langsung</span>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => {
                const v = e.target.value;
                setUrl(v);
                if (/\.(mp4|webm|mkv|mov|m4v)(\?|$)/i.test(v)) setKind('video');
                else if (/\.(mp3|wav|flac|ogg|m4a|aac|opus)(\?|$)/i.test(v)) setKind('audio');
              }}
              placeholder="https://contoh.com/audio.mp3 atau video.mp4"
              className="w-full bg-[#E6E9EE] border border-black/15 rounded-lg px-3 py-2 text-sm text-[#262B35] placeholder:text-[#697380] focus:outline-none focus:border-[#D65C26]"
              autoFocus
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#535B69]">Judul (opsional)</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nama lagu / video"
                className="w-full bg-[#E6E9EE] border border-black/15 rounded-lg px-3 py-2 text-sm text-[#262B35] focus:outline-none focus:border-[#D65C26]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#535B69]">Artis / Sumber</span>
              <input
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Sumber media"
                className="w-full bg-[#E6E9EE] border border-black/15 rounded-lg px-3 py-2 text-sm text-[#262B35] focus:outline-none focus:border-[#D65C26]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#535B69]">Jenis Media</span>
            <div className="flex gap-2">
              {(['audio', 'video'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`flex-1 py-2 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                    kind === k
                      ? 'bg-[#D65C26]/15 border-[#D65C26]/60 text-[#D65C26]'
                      : 'bg-[#E6E9EE] border-black/10 text-[#58616F] hover:text-[#262B35]'
                  }`}
                >
                  {k === 'audio' ? 'Audio' : 'Video'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-[#535B69] hover:text-[#262B35] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] cursor-pointer"
            >
              Tambahkan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
