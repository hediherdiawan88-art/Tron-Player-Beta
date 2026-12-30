import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Languages, Minus, Plus, Sparkles, Upload, Download } from 'lucide-react';
import { findActiveLyricIndex, formatTime, parseLyrics } from '../engine/lyricsParser';
import { replaceLyricText } from '../engine/lyricEdit';
import {canRepairLrc} from '../engine/repairLyrics';
import { DESKTOP } from '../engine/localEnhance';
import type { MediaTrack } from '../types/media';

interface LyricsPanelProps {
  track: MediaTrack;
  currentTime: number;
  offsetSec: number;
  compact?: boolean;
  onSeek: (time: number) => void;
  onOffsetChange: (nextOffset: number) => void;
  onSaveLyrics: (lrcText: string) => void;
  onAiLyricsAction: (mode: 'translate' | 'generate_sync' | 'format_lrc' | 'transcribe_online' | 'transcribe_offline', targetLang: string, startSeconds?:number) => Promise<void>;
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
  const [inline,setInline]=useState<{index:number;value:string}|null>(null);
  const [notice,setNotice]=useState('');
  const inlineRef=useRef<{index:number;value:string;raw:string;trackId:string}|null>(null);
  const seekTimer=useRef<number|null>(null);
  const followPausedUntil=useRef(0);
  const [targetLang, setTargetLang] = useState('Bahasa Indonesia');
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(track.lrcText || '');
    setEditing(false);
    inlineRef.current=null;setInline(null);
    if(seekTimer.current!==null){window.clearTimeout(seekTimer.current);seekTimer.current=null;}
  }, [track.id, track.lrcText]);
  useEffect(()=>()=>{if(seekTimer.current!==null)window.clearTimeout(seekTimer.current);},[]);
  useEffect(()=>setNotice(''),[track.id]);

  const lines = useMemo(() => parseLyrics(track.lrcText || ''), [track.lrcText]);
  const activeIdx = useMemo(
    () => findActiveLyricIndex(lines, currentTime, offsetSec),
    [lines, currentTime, offsetSec]
  );

  useEffect(() => {
    if (!editing && !inlineRef.current && Date.now()>=followPausedUntil.current && activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIdx, editing]);

  function clearSeek(){if(seekTimer.current!==null){window.clearTimeout(seekTimer.current);seekTimer.current=null;}}
  function seekRow(event:React.MouseEvent,time:number){
    clearSeek();followPausedUntil.current=Date.now()+1500;
    if(event.detail===0){onSeek(Math.max(0,time+offsetSec));return;}
    if(event.detail===1)seekTimer.current=window.setTimeout(()=>{seekTimer.current=null;onSeek(Math.max(0,time+offsetSec));},450);
  }
  function beginInline(index:number){
    if(isAiBusy||editing)return;
    clearSeek();const line=lines[index];if(!line)return;
    inlineRef.current={index,value:line.text,raw:track.lrcText||'',trackId:track.id};
    setInline({index,value:line.text});setNotice('');
  }
  function finishInline(save:boolean){
    const edit=inlineRef.current;
    if(!edit)return;
    inlineRef.current=null;setInline(null);followPausedUntil.current=Date.now()+4000;
    if(!save){setNotice('Perubahan dibatalkan.');return;}
    if(edit.trackId!==track.id||edit.raw!==(track.lrcText||'')){setNotice('Lirik telah berubah. Silakan edit ulang.');return;}
    const next=replaceLyricText(edit.raw,edit.index,edit.value);
    if(next===edit.raw){setNotice(edit.value.trim()?'Tidak ada perubahan.':'Baris kosong tidak disimpan.');return;}
    onSaveLyrics(next);setNotice('✓ Baris diperbarui; tersimpan bersama playlist.');
  }
  function inlineEditor(index:number,withTime:boolean){
    const line=lines[index];
    if(!line||inline?.index!==index)return null;
    return <div key={`edit-${index}`} className="lyric-inline-row">
      {withTime&&<span className="font-mono-tabular text-xs shrink-0 w-12 text-[#D65C26]">{formatTime(line.time+offsetSec)}</span>}
      <input aria-label={`Edit baris lirik ${index+1}`} className="lyric-inline-input" value={inline.value}
        autoFocus spellCheck={false} onFocus={e=>e.currentTarget.select()}
        onChange={e=>{const value=e.target.value;if(inlineRef.current)inlineRef.current.value=value;setInline({index,value});}}
        onBlur={()=>finishInline(true)}
        onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();finishInline(true);}else if(e.key==='Escape'){e.preventDefault();finishInline(false);}}}/>
    </div>;
  }
  function saveDraft(){onSaveLyrics(draft);setEditing(false);setNotice('✓ Lirik diperbarui; tersimpan bersama playlist.');}
  function openEditor(){clearSeek();setDraft(track.lrcText||'');setEditing(true);setNotice('');}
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
        <div className="flex items-center justify-between pb-3 border-b border-black/[0.08]">
          <span className="text-sm font-medium text-[#262B35]">Lirik Real-Time</span>
          <div className="flex items-center gap-1.5 font-mono-tabular text-xs text-[#58616F]">
            <button
              type="button"
              onClick={() => onOffsetChange(Math.round((offsetSec - 0.2) * 10) / 10)}
              className="p-1 hover:text-[#262B35] cursor-pointer"
              title="Mundurkan sinkronisasi lirik"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span>{offsetSec >= 0 ? `+${offsetSec.toFixed(1)}s` : `${offsetSec.toFixed(1)}s`}</span>
            <button
              type="button"
              onClick={() => onOffsetChange(Math.round((offsetSec + 0.2) * 10) / 10)}
              className="p-1 hover:text-[#262B35] cursor-pointer"
              title="Majukan sinkronisasi lirik"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="lyric-edit-hint" role="status">{notice||'Klik 2× untuk edit · klik luar untuk simpan'}</div>
        <div className="flex-1 overflow-y-auto tron-scroll py-4 space-y-2.5 pr-1" onWheel={()=>{followPausedUntil.current=Date.now()+4000;}}>
          {lines.length === 0 ? (
            <div className="text-center py-10 space-y-3">
              <p className="text-sm text-[#58616F]">Belum ada lirik untuk media ini.</p>
              <button
                type="button"
                onClick={() => onAiLyricsAction(DESKTOP?'transcribe_offline':'generate_sync', targetLang)}
                disabled={isAiBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isAiBusy ? 'Menyusun...' : 'Transkripsi Offline'}
              </button>
            </div>
          ) : (
            lines.map((line, i) => {
              const isActive = i === activeIdx;
              const isPast = i < activeIdx;
              if(inline?.index===i)return inlineEditor(i,false);
              return (
                <button
                  key={`${line.time}-${i}`}
                  ref={isActive ? activeRef : null}
                  type="button"
                  onClick={e=>seekRow(e,line.time)}
                  onDoubleClick={e=>{e.preventDefault();clearSeek();beginInline(i);}}
                  title="Klik untuk putar dari baris ini · dobel klik untuk edit"
                  className={`w-full text-left py-1 px-2 rounded-lg transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'text-[#262B35] font-semibold text-base bg-white/80'
                      : isPast
                      ? 'text-[#697380] hover:text-[#535B69] text-sm'
                      : 'text-[#58616F] hover:text-[#262B35] text-sm'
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
          <h2 className="font-display text-xl font-semibold text-[#262B35] tracking-tight">
            Lirik Tersinkronisasi Real-Time
          </h2>
          <p className="text-sm text-[#58616F] mt-0.5">
            Klik sekali untuk melompat waktu. Dobel klik untuk mengedit; klik di luar atau Enter untuk menyimpan, Esc untuk batal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-[#E5E9EE] border border-black/10 rounded-lg px-2 py-1 text-xs font-mono-tabular text-[#535B69]">
            <span className="text-[#697380] pr-1">Offset</span>
            <button
              type="button"
              onClick={() => onOffsetChange(Math.round((offsetSec - 0.1) * 10) / 10)}
              className="p-1 hover:text-[#262B35] cursor-pointer"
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
              className="p-1 hover:text-[#262B35] cursor-pointer"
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
            disabled={isAiBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#E5E9EE] border border-black/10 text-[#353B46] hover:border-black/25 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Impor Lirik
          </button>

          <button
            type="button"
            onClick={editing?saveDraft:openEditor}
            disabled={isAiBusy}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${editing?'pearl-primary bg-[#D65C26] text-white':'bg-[#E5E9EE] border border-black/10 text-[#353B46] hover:border-black/25'}`}
          >
            <FileText className="w-3.5 h-3.5" />
            {editing ? 'Simpan Lirik' : 'Edit Lirik'}
          </button>
        </div>
      </div>

      {/* AI Lyrics Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-black/[0.08]">
        <div className="flex items-center gap-2 text-xs text-[#58616F]">
          <span>Bahasa target AI</span>
          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="bg-[#E5E9EE] border border-black/10 rounded-md px-2.5 py-1 text-xs text-[#262B35] focus:outline-none focus:border-[#D65C26]"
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
            disabled={isAiBusy || !track.lrcText?.trim() || DESKTOP}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#E5E9EE] border border-black/10 text-[#353B46] hover:border-[#D65C26]/50 hover:text-[#262B35] disabled:opacity-50 cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            Terjemahkan AI
          </button>
          <button
            type="button"
            onClick={() => onAiLyricsAction('format_lrc', targetLang)}
            disabled={isAiBusy || !track.lrcText?.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#E5E9EE] border border-black/10 text-[#353B46] hover:border-[#D65C26]/50 hover:text-[#262B35] disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Sinkronkan LRC
          </button>
          <button
            type="button"
            onClick={() => onAiLyricsAction(DESKTOP?'transcribe_offline':'generate_sync', targetLang)}
            disabled={isAiBusy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {isAiBusy ? 'Memproses...' : 'Transkripsi Offline'}
          </button>
        </div>
      </div>

      {DESKTOP&&<div className="flex flex-wrap items-center gap-2 text-xs">
        <button className="pearl-pill" disabled={isAiBusy} onClick={()=>onAiLyricsAction('transcribe_online',targetLang)}>Transkripsi Online · Gemini</button>
        <button className="pearl-pill" disabled={!track.lrcText} onClick={()=>{const url=URL.createObjectURL(new Blob([track.lrcText||''],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download=(track.title.replace(/[<>:"/\|?*]/g,'_')||'lyrics')+'.lrc';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}><Download size={14}/> Ekspor LRC</button>
        {canRepairLrc(track.lrcText||'')&&currentTime-offsetSec>0&&<button className="pearl-pill" disabled={isAiBusy||editing} title="Perbaiki lirik mulai posisi saat ini hingga akhir; bagian sebelumnya tidak berubah" onClick={()=>{const at=Math.floor(Math.max(0,currentTime-offsetSec)*100)/100;void onAiLyricsAction('transcribe_offline',targetLang,at);}}>Perbaiki dari {formatTime(currentTime-offsetSec)}</button>}
        <span>Offline: Whisper lokal, potongan independen. Online: file pilihan Anda, API key dan izin upload. Repetisi mencurigakan disaring; hasil tetap draf.</span>
      </div>}
      <div className="lyric-edit-hint" role="status">{notice||'Dobel klik baris untuk koreksi langsung. Timestamp baris tidak berubah.'}</div>
      {editing ? (
        <div className="space-y-2">
          <div className="lyric-save-bar">
            <span className="text-xs text-[#58616F] mr-auto">Editor · Ctrl+S untuk simpan</span>
            <button type="button" className="pearl-pill" onClick={()=>{const c=Math.max(0,currentTime-offsetSec);const cs=Math.round(c*100);const stamp='['+String(Math.floor(cs/6000)).padStart(2,'0')+':'+String(Math.floor((cs%6000)/100)).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')+'] ';setDraft(d=>d+(d.endsWith('\n')||!d?'':'\n')+stamp);}}>+ Timestamp</button>
            <button type="button" onClick={()=>{setDraft(track.lrcText||'');setEditing(false);setNotice('Perubahan dibatalkan.');}} className="pearl-pill">Batal</button>
            <button type="button" aria-label="Simpan editor lirik" onClick={saveDraft} className="pearl-pill pearl-primary">Simpan Lirik</button>
          </div>
          <textarea
            value={draft}
            onChange={e=>setDraft(e.target.value)}
            onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveDraft();}}}
            spellCheck={false}
            aria-label="Editor lirik lengkap"
            placeholder="[00:02.00] Contoh baris lirik pertama&#10;[00:06.50] Baris berikutnya"
            className="lyric-full-editor w-full bg-[#F2F4F7] border border-black/[0.08] rounded-xl p-4 font-mono text-sm text-[#353B46] leading-relaxed focus:outline-none focus:border-[#D65C26]"
          />
        </div>
      ) : (
        <div className="bg-[#F2F4F7] border border-black/[0.08] rounded-xl p-6 max-h-[420px] overflow-y-auto tron-scroll space-y-2" onWheel={()=>{followPausedUntil.current=Date.now()+4000;}}>
          {lines.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <p className="text-[#58616F]">Belum ada lirik yang dimuat untuk "{track.title}".</p>
              <p className="text-xs text-[#697380]">
                Impor file .lrc / .srt / .vtt, tulis manual di editor, atau gunakan Transkripsi Offline.
              </p>
            </div>
          ) : (
            lines.map((line, idx) => {
              const isActive = idx === activeIdx;
              const isPast = idx < activeIdx;
              if(inline?.index===idx)return inlineEditor(idx,true);
              return (
                <button
                  key={`${line.time}-${idx}`}
                  ref={isActive ? activeRef : null}
                  type="button"
                  onClick={e=>seekRow(e,line.time)}
                  onDoubleClick={e=>{e.preventDefault();clearSeek();beginInline(idx);}}
                  title="Klik untuk putar dari baris ini · dobel klik untuk edit"
                  className={`w-full flex items-baseline gap-4 text-left px-3 py-2.5 rounded-lg transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'bg-white/80 text-[#262B35]'
                      : isPast
                      ? 'text-[#697380] hover:text-[#535B69] hover:bg-white/[0.02]'
                      : 'text-[#58616F] hover:text-[#262B35] hover:bg-white/[0.03]'
                  }`}
                >
                  <span
                    className={`font-mono-tabular text-xs shrink-0 w-12 ${
                      isActive ? 'text-[#D65C26]' : 'text-[#697380]'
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
