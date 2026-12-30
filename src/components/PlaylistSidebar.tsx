import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Film,
  Link2,
  Music,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { formatTime } from '../engine/lyricsParser';
import type { MediaTrack } from '../types/media';

interface PlaylistSidebarProps {
  tracks: MediaTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  onSelect: (track: MediaTrack) => void;
  onAddFiles: () => void;
  onOpenUrlModal: () => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: 'up' | 'down') => void;
  onClearAll: () => void;
}

export function PlaylistSidebar({
  tracks,
  currentTrackId,
  isPlaying,
  onSelect,
  onAddFiles,
  onOpenUrlModal,
  onRemove,
  onMove,
  onClearAll,
}: PlaylistSidebarProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'audio' | 'video'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tracks.filter((t) => {
      if (filter !== 'all' && t.kind !== filter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.format.toLowerCase().includes(q)
      );
    });
  }, [tracks, query, filter]);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3">
        <div>
          <h2 className="font-display text-base font-semibold text-[#262B35]">Playlist</h2>
          <p className="text-xs text-[#697380] font-mono-tabular">
            {tracks.length} item media
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenUrlModal}
            className="p-2 rounded-lg bg-[#E5E9EE] border border-black/10 text-[#535B69] hover:text-[#262B35] hover:border-black/25 transition-colors cursor-pointer"
            title="Tambah dari URL stream"
            aria-label="Tambah dari URL stream"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onAddFiles}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E5E9EE] border border-black/10 text-xs font-medium text-[#262B35] hover:border-[#D65C26]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            File
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#697380]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari judul, artis, format..."
          className="w-full bg-[#E6E9EE] border border-black/[0.08] rounded-lg pl-9 pr-3 py-2 text-xs text-[#353B46] placeholder:text-[#697380] focus:outline-none focus:border-[#D65C26]"
        />
      </div>

      {/* Filter Segmented Control */}
      <div className="flex items-center gap-1 p-1 bg-[#E6E9EE] rounded-lg mb-3 border border-black/[0.06]">
        {(['all', 'audio', 'video'] as const).map((f) => {
          const active = filter === f;
          const label = f === 'all' ? 'Semua' : f === 'audio' ? 'Audio' : 'Video';
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active ? 'bg-[#FFFFFF] text-[#262B35]' : 'text-[#58616F] hover:text-[#262B35]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Track List */}
      <div className="flex-1 overflow-y-auto tron-scroll space-y-1 pr-1 min-h-[200px]">
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <p className="text-xs text-[#58616F]">Tidak ada media yang cocok.</p>
            <button
              type="button"
              onClick={onAddFiles}
              className="text-xs font-medium text-[#D65C26] hover:underline cursor-pointer"
            >
              Tambahkan audio atau video
            </button>
          </div>
        ) : (
          filtered.map((track, idx) => {
            const isActive = track.id === currentTrackId;
            return (
              <div
                key={track.id}
                className={`group flex items-center gap-3 p-2 rounded-lg transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white/85 text-[#262B35]'
                    : 'hover:bg-white/65 text-[#535B69]'
                }`}
                onClick={() => onSelect(track)}
              >
                {/* Thumbnail */}
                <div className="relative w-10 h-10 rounded-md overflow-hidden bg-[#E5E9EE] shrink-0 flex items-center justify-center">
                  {track.coverUrl ? (
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      style={track.coverScale ? { transform: `scale(${track.coverScale})` } : undefined}
                    />
                  ) : track.kind === 'video' ? (
                    <Film className="w-4 h-4 text-[#58616F]" />
                  ) : (
                    <Music className="w-4 h-4 text-[#58616F]" />
                  )}
                  {isActive && isPlaying && (
                    <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                      <div className="flex items-end gap-[2px] h-3.5">
                        <span className="w-[2px] h-full bg-[#D65C26] animate-pulse" />
                        <span className="w-[2px] h-2 bg-[#D65C26]" />
                        <span className="w-[2px] h-3 bg-[#D65C26] animate-pulse" />
                      </div>
                    </div>
                  )}
                </div>

                {/* Metadata */}
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-sm font-medium truncate ${
                      isActive ? 'text-[#D65C26]' : 'text-[#353B46]'
                    }`}
                  >
                    {track.title}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#697380] truncate">
                    <span className="truncate">{track.artist}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular shrink-0">{track.duration > 0 ? formatTime(track.duration) : track.kind === 'video' ? 'Video' : 'Audio'}</span>
                  </div>
                </div>

                {/* Actions (hover) */}
                <div
                  className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onMove(track.id, 'up')}
                    disabled={idx === 0}
                    className="p-1 text-[#697380] hover:text-[#262B35] disabled:opacity-30 cursor-pointer"
                    aria-label="Geser ke atas"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(track.id, 'down')}
                    disabled={idx === filtered.length - 1}
                    className="p-1 text-[#697380] hover:text-[#262B35] disabled:opacity-30 cursor-pointer"
                    aria-label="Geser ke bawah"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(track.id)}
                    className="p-1 text-[#697380] hover:text-rose-400 cursor-pointer"
                    aria-label="Hapus dari playlist"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer action */}
      {tracks.length > 0 && (
        <div className="pt-3 mt-2 border-t border-black/[0.06] flex items-center justify-between text-xs text-[#697380]">
          <span>Seret file ke layar untuk memutar</span>
          <button
            type="button"
            onClick={onClearAll}
            className="hover:text-rose-400 transition-colors cursor-pointer"
          >
            Bersihkan
          </button>
        </div>
      )}
    </div>
  );
}
