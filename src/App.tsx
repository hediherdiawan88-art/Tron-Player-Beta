import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  AlignLeft,
  X,
} from 'lucide-react';
import { EnginePanel } from './components/EnginePanel';
import { EqualizerPanel } from './components/EqualizerPanel';
import { LyricsPanel } from './components/LyricsPanel';
import { PlaylistSidebar } from './components/PlaylistSidebar';
import { UrlModal } from './components/UrlModal';
import { VideoStage } from './components/VideoStage';
import { Splash, OrbitDisc, MiniPlayer, MiniButton, TrayButton, ThemePicker } from './components/PearlStudio';
import { storeFile, removeFile, removeAllFiles, savePlaylist, restorePlaylist } from './engine/playlistStore';
import {normalizeTheme,THEME_STORAGE} from './engine/studioThemes';
import { KaraokeCaption } from './components/KaraokeCaption';
import { SmartSubtitleCaption, SmartSubtitlePanel } from './components/SmartSubtitle';
import { DEFAULT_SUBTITLE, registerSubtitleSource, removeSubtitleSource, clearSubtitleSources, type SubtitleSettings } from './engine/smartSubtitle';
import { useSmartSubtitle } from './engine/useSmartSubtitle';
import { desktopHost, transcribe, hostCommand } from './engine/nativeBridge';
import {repairLrcTail} from './engine/repairLyrics';
import { AUDIO_EXT, VIDEO_EXT, CODEC_ACCEPT, requiresCodec, prepareCodec, deleteCodec, clearCodec } from './engine/codec';
import { VisualizerCanvas } from './components/VisualizerCanvas';
import { audioEngine } from './engine/audioEngine';
import { DESKTOP,localEnhance,localFormatLyrics } from './engine/localEnhance';
import { INITIAL_DEMO_TRACKS, synthesizeDemoWav } from './engine/demoMedia';
import { probeHardwareCapabilities, resolveActivePipeline } from './engine/hardwareEngine';
import { findActiveLyricIndex, formatTime, parseLyrics } from './engine/lyricsParser';
import { sampleVideoFrameStats } from './engine/videoShader';
import {
  DEFAULT_AUDIO_DSP,
  DEFAULT_PRESETS,
  DEFAULT_VIDEO_SHADER,
  type AiEnhanceResponse,
  type AudioDspSettings,
  type ComputeMode,
  type EqPreset,
  type HardwareCapabilities,
  type MediaKind,
  type MediaTrack,
  type RepeatMode,
  type VideoShaderSettings,
  type VisualizerMode,
  type WorkspaceTab,
} from './types/media';

const STORAGE_KEYS = {
  dsp: 'tron_player_dsp_v1',
  presets: 'tron_player_presets_v1',
  shader: 'tron_player_shader_v1',
  compute: 'tron_player_compute_v1',
  visualizer: 'tron_player_vis_v1',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const LYRIC_EXT = /\.(lrc|srt|vtt|txt)$/i;

const VISUALIZER_MODES: { id: VisualizerMode; label: string }[] = [
  { id: 'bars', label: 'Spektrum' },
  { id: 'wave', label: 'Gelombang' },
  { id: 'radial', label: 'Radial' },
  { id: 'particles', label: 'Partikel' },
  { id: 'spectrum-eq', label: 'EQ Live' },
  { id: 'tunnel', label: 'Neon Tunnel' },
  { id: 'prism', label: 'Prisma' },
  { id: 'ribbons', label: 'Pita Aurora' },
  { id: 'orbit', label: 'Orbit Kosmik' },
  { id: 'milkdrop', label: 'MilkDrop Studio' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('player');
  const [rightTab, setRightTab] = useState<'playlist' | 'lyrics'>('playlist');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [urlModalOpen, setUrlModalOpen] = useState(false);

  const [theme,setTheme]=useState(()=>normalizeTheme(loadJson(THEME_STORAGE,'pearl')));
  useEffect(()=>{try{localStorage.setItem(THEME_STORAGE,JSON.stringify(theme))}catch{}},[theme]);
  const [splash,setSplash]=useState(true);
  const dismissSplash=useCallback(()=>setSplash(false),[]);
  const [mini,setMini]=useState(false);
  const [inTray,setInTray]=useState(false);
  const [captionOn,setCaptionOn]=useState(()=>loadJson("tron_caption_on_v1",true));
  const [captionLead,setCaptionLead]=useState(()=>Math.max(0,Math.min(5,loadJson("tron_caption_lead_v1",2))));
  const [captionStage,setCaptionStage]=useState("");
  const [codecStage,setCodecStage]=useState("");
  const [subtitleSettings,setSubtitleSettings]=useState<SubtitleSettings>(()=>({...DEFAULT_SUBTITLE,...loadJson('tron_smart_subtitle_v1',DEFAULT_SUBTITLE)}));
  const [lyricsView,setLyricsView]=useState<'karaoke'|'subtitle'>('karaoke');
  const changeSubtitle=useCallback((patch:Partial<SubtitleSettings>)=>setSubtitleSettings(v=>({...v,...patch})),[]);
  useEffect(()=>{try{localStorage.setItem('tron_smart_subtitle_v1',JSON.stringify(subtitleSettings));}catch{}},[subtitleSettings]);
  const importJob=useRef<AbortController|null>(null);
  const [playlistReady,setPlaylistReady]=useState(false);
  const persistSafe=useRef(true);
  const [playlistNotice,setPlaylistNotice]=useState('Memuat pustaka…');
  const [tracks, setTracks] = useState<MediaTrack[]>(INITIAL_DEMO_TRACKS);
  const localUrls=useRef(new Set<string>());
  const [currentTrackId, setCurrentTrackId] = useState<string>(INITIAL_DEMO_TRACKS[0].id);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(INITIAL_DEMO_TRACKS[0].duration);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [lyricOffset, setLyricOffset] = useState(0);

  const [dsp, setDsp] = useState<AudioDspSettings>(() => loadJson(STORAGE_KEYS.dsp, DEFAULT_AUDIO_DSP));
  const [customPresets, setCustomPresets] = useState<EqPreset[]>(() => loadJson(STORAGE_KEYS.presets, []));
  const [shader, setShader] = useState<VideoShaderSettings>(() => loadJson(STORAGE_KEYS.shader, DEFAULT_VIDEO_SHADER));
  const [computeMode, setComputeMode] = useState<ComputeMode>(() => loadJson(STORAGE_KEYS.compute, 'auto'));
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>(() => loadJson(STORAGE_KEYS.visualizer, 'bars'));

  const [capabilities, setCapabilities] = useState<HardwareCapabilities | null>(null);
  const [aiGoal, setAiGoal] = useState('Keseimbangan studio jernih dan detail alami');
  const [aiSummary, setAiSummary] = useState<AiEnhanceResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isAiBusy, setIsAiBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone?: 'info' | 'error' } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.id === currentTrackId) ?? tracks[0] ?? null,
    [tracks, currentTrackId]
  );

  const updateSubtitleTrack=useCallback((id:string,fn:(track:MediaTrack)=>MediaTrack)=>setTracks(prev=>prev.map(t=>t.id===id?fn(t):t)),[]);
  const smart=useSmartSubtitle(currentTrack,currentTime,subtitleSettings,DESKTOP&&!!desktopHost()&&playlistReady&&!isAiBusy&&!codecStage&&!importJob.current,updateSubtitleTrack);
  const smartStop=smart.stop;
  const allPresets = useMemo(() => [...DEFAULT_PRESETS, ...customPresets], [customPresets]);

  const activePipeline = useMemo(
    () => resolveActivePipeline(computeMode, capabilities),
    [computeMode, capabilities]
  );

  const isProceduralDemoVideo = Boolean(
    currentTrack?.isDemo && currentTrack.demoSynthId === 'cinema_shader'
  );
  const usesVideoElement = Boolean(currentTrack?.kind === 'video' && !isProceduralDemoVideo);

  const getActiveMediaEl = useCallback((): HTMLMediaElement | null => {
    return usesVideoElement ? videoRef.current : audioRef.current;
  }, [usesVideoElement]);

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(()=>{
    let alive=true;
    restorePlaylist().then(result=>{
      if(!alive)return;
      if(result){for(const track of result.tracks)if(track.isLocalFile)localUrls.current.add(track.src);setTracks(result.tracks);setCurrentTrackId(result.current);if(result.missing)showToast('Sebagian file lokal tidak tersedia.', 'error');}
      setPlaylistReady(true);
    }).catch(()=>{if(alive){persistSafe.current=false;setPlaylistReady(true);showToast('Gagal membuka playlist lama; penyimpanan lama tidak ditimpa.', 'error');}});
    return()=>{alive=false;};
  },[showToast]);
  useEffect(()=>{
    if(!playlistReady)return;
    if(!persistSafe.current){setPlaylistNotice('Pustaka lama gagal dibuka; tidak ditimpa');return;}
    try{savePlaylist(tracks,currentTrackId);setPlaylistNotice(tracks.some(t=>t.isLocalFile&&!t.savedLocal)?'File sedang disimpan / belum tersimpan':'Playlist tersimpan otomatis');}
    catch{setPlaylistNotice('Penyimpanan playlist gagal');}
  },[tracks,currentTrackId,playlistReady]);
  useEffect(()=>{
    const host=desktopHost();if(!host)return;
    const cb=(e:MessageEvent)=>{if(e.data?.type==='mini'){setMini(Boolean(e.data.active));setInTray(Boolean(e.data.tray));}};
    host.addEventListener('message',cb);return()=>host.removeEventListener('message',cb);
  },[]);
  useEffect(()=>{try{localStorage.setItem("tron_caption_on_v1",JSON.stringify(captionOn));localStorage.setItem("tron_caption_lead_v1",JSON.stringify(captionLead));}catch{}},[captionOn,captionLead]);
  const cycleVisualizer=useCallback(()=>setVisualizerMode(old=>VISUALIZER_MODES[(VISUALIZER_MODES.findIndex(m=>m.id===old)+1)%VISUALIZER_MODES.length].id),[]);
  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.dsp, JSON.stringify(dsp));
    } catch {
      // ignore storage quota errors
    }
  }, [dsp]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.presets, JSON.stringify(customPresets));
    } catch {
      // ignore
    }
  }, [customPresets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.shader, JSON.stringify(shader));
    } catch {
      // ignore
    }
  }, [shader]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.compute, JSON.stringify(computeMode));
    } catch {
      // ignore
    }
  }, [computeMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.visualizer, JSON.stringify(visualizerMode));
    } catch {
      // ignore
    }
  }, [visualizerMode]);

  // Probe hardware capabilities (WebNN NPU, WebGPU, WebGL2)
  useEffect(() => {
    let alive = true;
    probeHardwareCapabilities(audioEngine.getSampleRate()).then((caps) => {
      if (alive) setCapabilities(caps);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Apply DSP settings & FFT size
  useEffect(() => {
    audioEngine.applySettings(dsp);
  }, [dsp]);

  useEffect(() => {
    audioEngine.setFftSize(activePipeline.fftSize);
  }, [activePipeline.fftSize]);

  // Sync volume & playback rate to both elements
  useEffect(() => {
    const effVol = isMuted ? 0 : volume;
    if (audioRef.current) {
      audioRef.current.volume = effVol;
      audioRef.current.playbackRate = playbackRate;
    }
    if (videoRef.current) {
      videoRef.current.volume = effVol;
      videoRef.current.playbackRate = playbackRate;
    }
  }, [volume, isMuted, playbackRate]);

  // Load media src when currentTrack changes
  useEffect(() => {
    if (!currentTrack) {audioRef.current?.pause();videoRef.current?.pause();return;}

    const el = usesVideoElement ? videoRef.current : audioRef.current;
    const other = usesVideoElement ? audioRef.current : videoRef.current;

    if (other) {
      other.pause();
    }
    if (!el) return;

    let src = currentTrack.src;
    if (currentTrack.isDemo && currentTrack.demoSynthId && !src) {
      src = synthesizeDemoWav(currentTrack.demoSynthId);
      setTracks((prev) =>
        prev.map((t) => (t.id === currentTrack.id ? { ...t, src } : t))
      );
    }

    if (el.src !== src) {
      el.src = src;
      el.load();
    }
    el.volume = isMuted ? 0 : volume;
    el.playbackRate = playbackRate;

    setCurrentTime(0);
    setDuration(currentTrack.duration || 0);

    if (isPlaying) {
      audioEngine.attachElement(el);
      el.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, [currentTrack?.id, usesVideoElement]);

  // Bind HTMLMediaElement playback events
  const handleTimeUpdate = useCallback(() => {
    const el = getActiveMediaEl();
    if (!el) return;
    setCurrentTime(el.currentTime);
  }, [getActiveMediaEl]);

  const handleLoadedMetadata = useCallback(() => {
    const el = getActiveMediaEl();
    if (!el || !currentTrack) return;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDuration(el.duration);
      setTracks((prev) =>
        prev.map((t) => (t.id === currentTrack.id ? { ...t, duration: el.duration } : t))
      );
    }
  }, [getActiveMediaEl, currentTrack]);

  const playTrackByIndex = useCallback(
    (index: number) => {
      if (tracks.length === 0) return;
      const safeIdx = ((index % tracks.length) + tracks.length) % tracks.length;
      const next = tracks[safeIdx];
      if(next.id===currentTrackId) {
        const el=getActiveMediaEl();if(el){el.currentTime=0;audioEngine.attachElement(el);el.play().catch(()=>setIsPlaying(false));}
        return;
      }
      setCurrentTrackId(next.id);
      setIsPlaying(true);
    },
    [tracks,currentTrackId,getActiveMediaEl]
  );

  const handleNext = useCallback(() => {
    if (tracks.length === 0) return;
    if (shuffle && tracks.length > 1) {
      const candidates = tracks.filter((t) => t.id !== currentTrackId);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      setCurrentTrackId(pick.id);
      setIsPlaying(true);
      return;
    }
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    playTrackByIndex(idx + 1);
  }, [tracks, shuffle, currentTrackId, playTrackByIndex]);

  const handlePrev = useCallback(() => {
    const el = getActiveMediaEl();
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    playTrackByIndex(idx - 1);
  }, [tracks, currentTrackId, playTrackByIndex, getActiveMediaEl]);

  const handleEnded = useCallback(() => {
    if (repeat === 'one') {
      const el = getActiveMediaEl();
      if (el) {
        el.currentTime = 0;
        el.play().catch(() => {});
      }
      return;
    }
    const idx = tracks.findIndex((t) => t.id === currentTrackId);
    if (repeat === 'off' && idx === tracks.length - 1 && !shuffle) {
      setIsPlaying(false);
      return;
    }
    handleNext();
  }, [repeat, tracks, currentTrackId, shuffle, handleNext, getActiveMediaEl]);

  const togglePlay = useCallback(() => {
    const el = getActiveMediaEl();
    if (!el || !currentTrack) return;

    audioEngine.attachElement(el);
    audioEngine.applySettings(dsp);
    const sr = audioEngine.getSampleRate();
    if (sr && capabilities && !capabilities.sampleRate) {
      setCapabilities({ ...capabilities, sampleRate: sr });
    }

    if (el.paused) {
      if (!el.src && currentTrack.isDemo && currentTrack.demoSynthId) {
        el.src = synthesizeDemoWav(currentTrack.demoSynthId);
      }
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          showToast('Tidak dapat memutar file media ini. Pastikan format didukung browser.', 'error');
        });
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [getActiveMediaEl, currentTrack, dsp, capabilities, showToast]);

  useEffect(()=>{
    const host=desktopHost();if(!host)return;
    const cb=(e:MessageEvent)=>{
      if(e.data?.type!=="transport")return;
      if(e.data.action==="toggle")togglePlay();
      else if(e.data.action==="next")handleNext();
      else if(e.data.action==="prev")handlePrev();
    };
    host.addEventListener('message',cb);return()=>host.removeEventListener('message',cb);
  },[togglePlay,handleNext,handlePrev]);

  const handleSeek = useCallback(
    (time: number) => {
      const el = getActiveMediaEl();
      if (!el) return;
      const clamped = Math.max(0, Math.min(duration || 0, time));
      el.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [getActiveMediaEl, duration]
  );

  useEffect(()=>{
    if(!('mediaSession' in navigator))return;
    const ms=navigator.mediaSession;
    if(currentTrack) ms.metadata=new MediaMetadata({title:currentTrack.title,artist:currentTrack.artist,album:currentTrack.album});
    else ms.metadata=null;
    ms.playbackState=isPlaying?'playing':currentTrack?'paused':'none';
    const handlers: Array<[MediaSessionAction,MediaSessionActionHandler]>= [
      ['play',()=>{if(getActiveMediaEl()?.paused)togglePlay();}],
      ['pause',()=>{getActiveMediaEl()?.pause();setIsPlaying(false);}],
      ['nexttrack',handleNext],['previoustrack',handlePrev],
      ['seekbackward',()=>handleSeek((getActiveMediaEl()?.currentTime||0)-5)],
      ['seekforward',()=>handleSeek((getActiveMediaEl()?.currentTime||0)+5)]
    ];
    for(const [a,h] of handlers)try{ms.setActionHandler(a,h);}catch{}
    return ()=>{for(const [a] of handlers)try{ms.setActionHandler(a,null);}catch{}};
  },[currentTrack,isPlaying,togglePlay,handleNext,handlePrev,handleSeek,getActiveMediaEl]);

  // Import local files (audio, video, lyrics)
  const importFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if(!playlistReady){showToast('Tunggu pustaka selesai dibuka.');return;}
      const files = Array.from(fileList);
      if (files.length === 0) return;
      if(importJob.current){showToast('Tunggu media sebelumnya selesai disiapkan.');return;}
      const job=new AbortController();importJob.current=job;
      await smartStop();
      let failures=0;
      const addedTracks: MediaTrack[] = [];
      const pendingFiles: Array<[string,File]>=[];
      let attachedLyrics = 0;

      try{
      for (const file of files) {
        if(job.signal.aborted)break;
        const name = file.name;
        if (LYRIC_EXT.test(name)) { attachedLyrics++; continue; }

        const isVideo = file.type.startsWith('video/') || VIDEO_EXT.test(name);
        const isAudio = file.type.startsWith('audio/') || AUDIO_EXT.test(name);
        if (!isVideo && !isAudio) continue;

        const cleanTitle = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const ext = name.split('.').pop()?.toUpperCase() || (isVideo ? 'VIDEO' : 'AUDIO');
        let result:Awaited<ReturnType<typeof prepareCodec>>|undefined;
        const kind:MediaKind=isVideo?'video':'audio';
        if(DESKTOP&&desktopHost()){
          setCodecStage('Memeriksa '+name+'…');
          if(await requiresCodec(file,kind,job.signal)&&!job.signal.aborted){
            try{result=await prepareCodec(file,setCodecStage,job.signal);}
            catch(err){if(!job.signal.aborted){failures++;showToast(err instanceof Error?err.message:'Codec gagal menyiapkan media.', 'error');}continue;}
          }
        }
        if(job.signal.aborted){if(result)deleteCodec(result.name);break;}
        const url = result?.src||URL.createObjectURL(file);
        if(!result)localUrls.current.add(url);

        const subtitleSource=!result&&DESKTOP&&desktopHost()&&kind==='video'?crypto.randomUUID():undefined;
        if(subtitleSource)void registerSubtitleSource(subtitleSource,file);
        addedTracks.push({
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleanTitle,
          artist: (result?.kind||kind)==='video' ? 'Video Lokal' : 'Audio Lokal',
          album: result?'Codec Engine · '+result.mode:'Pustaka Perangkat',
          duration: result?.duration||0,
          kind: result?.kind||kind,
          format: result?ext+' · '+result.mode:ext,
          src: url,
          isLocalFile: !result,
          ...(result?{codecCache:result.name,codecMode:result.mode}:{}),
          ...(subtitleSource?{subtitleSource,subtitleSize:file.size}:{}),
        });
        if(!result)pendingFiles.push([addedTracks[addedTracks.length-1].id,file]);
      }

      if(job.signal.aborted){
        for(const track of addedTracks){removeSubtitleSource(track.subtitleSource);if(track.codecCache)deleteCodec(track.codecCache);else{URL.revokeObjectURL(track.src);localUrls.current.delete(track.src);}}
        showToast('Impor media dibatalkan.');return;
      }
      for(const file of files.filter(f=>LYRIC_EXT.test(f.name))){
        const base=file.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').toLowerCase();
        const target=addedTracks.find(t=>t.title.toLowerCase()===base)?.id??addedTracks[0]?.id??currentTrackId;
        if(!target||file.size>2*1024*1024)continue;
        file.text().then(lrcText=>{setTracks(prev=>prev.map(t=>t.id===target?{...t,lrcText}:t));showToast(`Lirik "${file.name}" dipasang.`);}).catch(()=>showToast('Gagal membaca lirik.', 'error'));
      }
      if (addedTracks.length > 0) {
        setTracks((prev) => [...addedTracks, ...prev]);
        for(const [id,file] of pendingFiles)storeFile(id,file).then(()=>{setTracks(prev=>{if(!prev.some(t=>t.id===id)){void removeFile(id);return prev;}return prev.map(t=>t.id===id?{...t,savedLocal:true}:t);});}).catch(()=>showToast('Media dapat diputar, tetapi gagal disimpan permanen (ruang penyimpanan).','error'));
        setCurrentTrackId(addedTracks[0].id);
        setIsPlaying(true);
        setActiveTab('player');
        showToast(`${addedTracks.length} file media ditambahkan${failures?`; ${failures} gagal`: ''}.`);
      } else if (attachedLyrics === 0&&!failures) {
        showToast('Format file belum dikenali. Pilih audio, video, atau lirik (.lrc/.srt/.vtt).', 'error');
      }
      }finally{importJob.current=null;setCodecStage('');}
    },
    [currentTrackId, showToast,playlistReady,smartStop]
  );

  // Add stream URL
  const handleAddUrl = useCallback(
    (payload: { url: string; title: string; artist: string; kind: MediaKind }) => {
      const ext = payload.url.split('?')[0].split('.').pop()?.toUpperCase() || 'STREAM';
      const newTrack: MediaTrack = {
        id: `url-${Date.now()}`,
        title: payload.title,
        artist: payload.artist,
        album: 'Stream Jaringan',
        duration: 0,
        kind: payload.kind,
        format: ext.length <= 5 ? `${ext} · Stream` : 'Stream',
        src: payload.url,
        isStreamUrl: true,
      };
      setTracks((prev) => [newTrack, ...prev]);
      setCurrentTrackId(newTrack.id);
      setIsPlaying(true);
      setActiveTab('player');
      showToast(`Menambahkan "${newTrack.title}" ke playlist.`);
    },
    [showToast]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o') {e.preventDefault();fileInputRef.current?.click();return;}
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag==='BUTTON') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleSeek(currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleSeek(currentTime - 5);
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        setVolume((v) => Math.min(1, Math.round((v + 0.05) * 100) / 100));
        setIsMuted(false);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        setVolume((v) => Math.max(0, Math.round((v - 0.05) * 100) / 100));
      } else if (e.key.toLowerCase() === 'm') {
        setIsMuted((m) => !m);
      } else if (e.key.toLowerCase() === 'f') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          stageContainerRef.current?.requestFullscreen?.().catch(() => {});
        }
      } else if (e.key.toLowerCase() === 'e') {
        setActiveTab((prev) => (prev === 'equalizer' ? 'player' : 'equalizer'));
      } else if (e.key.toLowerCase() === 'l') {
        setActiveTab((prev) => (prev === 'lyrics' ? 'player' : 'lyrics'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, handleSeek, currentTime]);

  // AI Auto-Enhance handler calling real server-side Gemini API
  const handleAiAutoEnhance = useCallback(async () => {
    if (!currentTrack || isAiBusy) return;
    setIsAiBusy(true);
    setAiError(null);

    try {
      const audioStats = audioEngine.sampleAudioStats();
      const videoSource = isProceduralDemoVideo ? sourceCanvasRef.current : videoRef.current;
      const videoStats = currentTrack.kind === 'video' ? sampleVideoFrameStats(videoSource) : null;

      let result:AiEnhanceResponse;
      if(DESKTOP){
        result=await localEnhance(aiGoal,computeMode,isPlaying?audioStats:null,videoStats);
        if(result.recommendedEngine==='npu'){
          setCapabilities(c=>c?{...c,npuAvailable:true,npuLabel:'WebNN NPU: hasil proyeksi tervalidasi; cek Task Manager'}:c);
        } else if(computeMode==='auto'||computeMode==='npu') {
          setCapabilities(c=>c?{...c,npuAvailable:false,npuLabel:'Inferensi NPU belum tervalidasi; profil CPU'}:c);
        }
      } else {
      const res = await fetch('/api/ai-enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: currentTrack.title,
          artist: currentTrack.artist,
          mediaType: currentTrack.kind,
          duration: duration || currentTrack.duration,
          goal: aiGoal,
          audioStats,
          videoStats: videoStats ?? undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menjalankan optimasi AI.');
      }

      result = data as AiEnhanceResponse;
      }
      setAiSummary(result);

      if (result.audio && Array.isArray(result.audio.eqBands) && result.audio.eqBands.length === 10) {
        setDsp({
          enabled: true,
          bands: result.audio.eqBands.map((n) => Math.max(-12, Math.min(12, Math.round(n * 2) / 2))),
          preamp: Math.max(-12, Math.min(12, result.audio.preamp)),
          bassBoost: Math.max(0, Math.min(12, result.audio.bassBoost)),
          vocalClarity: Math.max(0, Math.min(10, result.audio.vocalClarity)),
          trebleAir: Math.max(0, Math.min(10, result.audio.trebleAir)),
          stereoWidth: Math.max(0, Math.min(1.8, result.audio.stereoWidth)),
          compressorEnabled: true,
          compressorThreshold: Math.max(-40, Math.min(0, result.audio.compressorThreshold)),
          compressorRatio: Math.max(1, Math.min(12, result.audio.compressorRatio)),
          activePresetId: 'ai-auto',
        });
      }

      if (result.video && currentTrack.kind === 'video') {
        setShader((prev) => ({
          ...prev,
          enabled: true,
          sharpness: Math.max(0, Math.min(1.5, result.video.sharpness)),
          contrast: Math.max(0.6, Math.min(1.6, result.video.contrast)),
          brightness: Math.max(-0.35, Math.min(0.35, result.video.brightness)),
          saturation: Math.max(0, Math.min(2, result.video.saturation)),
          gamma: Math.max(0.6, Math.min(1.6, result.video.gamma)),
          denoise: Math.max(0, Math.min(1, result.video.denoise)),
          hdrToneMap: Math.max(0, Math.min(1, result.video.hdrToneMap)),
        }));
      }

      showToast(`Profil "${result.profileName}" diterapkan.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal menghubungi layanan AI.';
      setAiError(msg);
      showToast(msg, 'error');
    } finally {
      setIsAiBusy(false);
    }
  }, [currentTrack, isAiBusy, isProceduralDemoVideo, duration, aiGoal, showToast,computeMode,isPlaying]);

  // AI Lyrics handler
  const handleAiLyricsAction = useCallback(
    async (mode: 'translate' | 'generate_sync' | 'format_lrc' | 'transcribe_online' | 'transcribe_offline', targetLanguage: string, startSeconds=0) => {
      if (!currentTrack || isAiBusy) return;
      setIsAiBusy(true);
      try {
        if(DESKTOP){
          if(mode==='transcribe_online'||mode==='transcribe_offline'||mode==='generate_sync'){
            setCaptionStage('Menyiapkan caption…');
            const result=await transcribe(mode==='transcribe_online'?'online':'offline',currentTrack.title,setCaptionStage,startSeconds);
            if(!result.lrc.trim())throw Error('Tidak ada teks vokal yang terdeteksi.');
            const lrc=startSeconds>0?repairLrcTail(currentTrack.lrcText||'',result.lrc,startSeconds):result.lrc;
            setTracks(prev=>prev.map(t=>t.id===currentTrack.id?{...t,lrcText:lrc}:t));
            setCaptionOn(true);
            showToast(result.removed>0?'Caption tersimpan. '+result.removed+' baris berulang mencurigakan disaring; periksa bagian tersebut.':startSeconds>0?'Bagian lirik diperbaiki; lirik sebelumnya tetap utuh.':'Caption tersimpan. Periksa ketepatan teks dan waktu di tab Lirik.');return;
          }
          if(mode!=='format_lrc') throw Error('Terjemahan offline belum tersedia. Gunakan teks dari file lirik.');
          const lrc=localFormatLyrics(currentTrack.lrcText||'',duration||currentTrack.duration);
          if(!lrc)throw Error('Masukkan teks lirik terlebih dahulu.');
          setTracks(prev=>prev.map(t=>t.id===currentTrack.id?{...t,lrcText:lrc}:t));
          showToast('Format LRC lokal diterapkan; timestamp estimasi dapat diedit.');
          return;
        }
        const res = await fetch('/api/ai-lyrics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode,
            title: currentTrack.title,
            artist: currentTrack.artist,
            duration: duration || currentTrack.duration,
            lyricsText: currentTrack.lrcText || '',
            targetLanguage,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memproses lirik AI.');
        }
        if (data.lrc) {
          setTracks((prev) =>
            prev.map((t) => (t.id === currentTrack.id ? { ...t, lrcText: data.lrc } : t))
          );
          showToast('Lirik tersinkronisasi berhasil diperbarui.');
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Terjadi kesalahan pada AI lirik.';
        showToast(msg, 'error');
      } finally {
        setIsAiBusy(false);setCaptionStage("");
      }
    },
    [currentTrack, isAiBusy, duration, showToast]
  );

  const handleBandChange = (idx: number, gain: number) => {
    setDsp((prev) => {
      const bands = [...prev.bands];
      bands[idx] = gain;
      return { ...prev, bands, activePresetId: 'custom' };
    });
  };

  const handleApplyPreset = (preset: EqPreset) => {
    setDsp({
      enabled: true,
      bands: [...preset.bands],
      preamp: preset.preamp,
      bassBoost: preset.bassBoost,
      vocalClarity: preset.vocalClarity,
      trebleAir: preset.trebleAir,
      stereoWidth: preset.stereoWidth,
      compressorEnabled: preset.compressorEnabled,
      compressorThreshold: preset.compressorThreshold,
      compressorRatio: preset.compressorRatio,
      activePresetId: preset.id,
    });
    showToast(`Preset "${preset.name}" aktif.`);
  };

  const handleSavePreset = (name: string) => {
    const newPreset: EqPreset = {
      id: `custom-${Date.now()}`,
      name,
      bands: [...dsp.bands],
      preamp: dsp.preamp,
      bassBoost: dsp.bassBoost,
      vocalClarity: dsp.vocalClarity,
      trebleAir: dsp.trebleAir,
      stereoWidth: dsp.stereoWidth,
      compressorEnabled: dsp.compressorEnabled,
      compressorThreshold: dsp.compressorThreshold,
      compressorRatio: dsp.compressorRatio,
      isCustom: true,
    };
    setCustomPresets((prev) => [...prev, newPreset]);
    setDsp((prev) => ({ ...prev, activePresetId: newPreset.id }));
    showToast(`Preset "${name}" tersimpan.`);
  };

  const handleDeletePreset = (id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    if (dsp.activePresetId === id) {
      handleApplyPreset(DEFAULT_PRESETS[0]);
    }
  };

  const handleToggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      stageContainerRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  const handleTogglePip = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await vid.requestPictureInPicture();
      }
    } catch {
      showToast('Picture-in-Picture tidak tersedia pada media ini.', 'error');
    }
  };

  const clearAll=()=>{if(!window.confirm('Hapus playlist dan salinan media tersimpan? File asli tetap aman.'))return;persistSafe.current=true;importJob.current?.abort();void smartStop();clearSubtitleSources();clearCodec();void removeAllFiles().catch(()=>showToast('Gagal membersihkan salinan tersimpan.','error'));getActiveMediaEl()?.pause();for(const el of [audioRef.current,videoRef.current])if(el){el.removeAttribute('src');el.load();}for(const url of localUrls.current) URL.revokeObjectURL(url);localUrls.current.clear();setTracks([]);setCurrentTrackId('');setIsPlaying(false);};
  useEffect(()=>()=>{for(const url of localUrls.current) URL.revokeObjectURL(url);},[]);
  const handleRemoveTrack = (id: string) => {
    const removed=tracks.find(t=>t.id===id);
    removeSubtitleSource(removed?.subtitleSource);
    if(id===currentTrackId)void smartStop();
    if(removed?.codecCache)deleteCodec(removed.codecCache);
    if(removed?.isLocalFile){void removeFile(id).catch(()=>showToast('Gagal menghapus salinan tersimpan.','error'));URL.revokeObjectURL(removed.src);localUrls.current.delete(removed.src);}
    if(id===currentTrackId)getActiveMediaEl()?.pause();
    setTracks((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (id === currentTrackId) {
        if (next.length > 0) setCurrentTrackId(next[0].id);
        else setIsPlaying(false);
      }
      return next;
    });
  };

  const handleMoveTrack = (id: string, dir: 'up' | 'down') => {
    setTracks((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx === -1) return prev;
      const target = dir === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const currentLyrics = useMemo(
    () => parseLyrics(currentTrack?.lrcText || ''),
    [currentTrack?.lrcText]
  );
  const activeLyricIdx = useMemo(
    () => findActiveLyricIndex(currentLyrics, currentTime, lyricOffset),
    [currentLyrics, currentTime, lyricOffset]
  );
  const activeLyricText = activeLyricIdx >= 0 ? currentLyrics[activeLyricIdx]?.text : null;

  const captionControl=(
    <button type="button" className={"caption-cc "+(captionOn&&currentLyrics.length?"caption-active":"")} title={currentLyrics.length?"Aktif/nonaktifkan caption karaoke":"Buat caption otomatis di tab Lirik"} aria-label="Caption karaoke" onClick={()=>{if(currentTrack?.kind==='video')changeSubtitle({enabled:false});if(currentLyrics.length)setCaptionOn(v=>!v);else{setLyricsView('karaoke');setActiveTab('lyrics');}}}>CC</button>
  );
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      data-theme={theme}
      className={'pearl-app h-screen flex flex-col bg-[#E6E9EE] text-[#22252C] overflow-hidden '+(mini?'mini-mode':'')}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFiles(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFiles(false);
        if (e.dataTransfer.files?.length) importFiles(e.dataTransfer.files);
      }}
    >
      {/* Hidden global file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={CODEC_ACCEPT}
        onChange={(e) => {
          if (e.target.files?.length) importFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Hidden audio element for audio tracks & procedural video soundtrack */}
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        onTimeUpdate={!usesVideoElement ? handleTimeUpdate : undefined}
        onLoadedMetadata={!usesVideoElement ? handleLoadedMetadata : undefined}
        onEnded={!usesVideoElement ? handleEnded : undefined}
        onError={()=>{if(!usesVideoElement){setIsPlaying(false);showToast(currentTrack?.codecCache?'Cache codec tidak tersedia atau tidak dapat diputar. Impor ulang file asli.':'Media tidak dapat didekode. Periksa format/codec atau URL.', 'error');}}}
        onPlay={() => !usesVideoElement && setIsPlaying(true)}
        onPause={() => !usesVideoElement && setIsPlaying(false)}
      />

      {/* Bind video element listeners cleanly when VideoStage mounts */}
      <VideoEventBridge
        videoRef={videoRef}
        active={usesVideoElement}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={()=>{setIsPlaying(false);showToast(currentTrack?.codecCache?'Cache codec tidak tersedia atau tidak dapat diputar. Impor ulang file asli.':'Video tidak dapat didekode. Periksa codec atau URL.', 'error');}}
      />

      {codecStage&&!mini&&<div role="status" className="fixed z-[90] bottom-20 left-1/2 -translate-x-1/2 max-w-[90vw] w-max rounded-2xl shadow-xl bg-white/95 text-[#3c3430] border border-orange-200 px-4 py-3 flex items-center gap-4 text-xs">
        <span className="w-2 h-2 shrink-0 rounded-full bg-orange-500 animate-pulse"/><span className="max-w-[60vw] truncate">{codecStage}</span>
        <button type="button" className="text-orange-700 font-bold" onClick={()=>importJob.current?.abort()}>Batalkan</button>
      </div>}
      {splash&&!mini&&<Splash onDone={dismissSplash}/>}
      {mini&&!inTray&&<MiniPlayer track={currentTrack} playing={isPlaying} onToggle={togglePlay} onPrev={handlePrev} onNext={handleNext} mode={visualizerMode} onCycle={cycleVisualizer}/>}
      <div className="pearl-dashboard contents">
      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="h-16 shrink-0 flex items-center justify-between gap-8 px-5 sm:px-7 border-b border-black/[0.08] bg-[#E6E9EE]">
        {/* Zone 1: Brand wordmark only */}
        <button
          type="button"
          onClick={() => setActiveTab('player')}
          className="font-display text-lg font-bold tracking-tight text-[#262B35] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Tron Player{DESKTOP?' · Windows':''}
        </button>

        {/* Zone 2: 4 clean single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {(
            [
              ['player', 'Pemutar'],
              ['equalizer', 'Equalizer'],
              ['lyrics', 'Lirik'],
              ['engine', 'Mesin AI'],
            ] as const
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-[#262B35]' : 'text-[#58616F] hover:text-[#262B35]'
                }`}
              >
                {label}
                {active && (
                  <span className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#D65C26]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary CTA */}
        <div className='flex items-center gap-2'><ThemePicker theme={theme} onChange={setTheme}/>{DESKTOP&&desktopHost()&&<><MiniButton/><TrayButton/></>}<button type='button' className='pearl-mini-button hidden md:inline-flex lg:hidden' aria-label='Buka playlist' title='Playlist' onClick={()=>setMobileDrawerOpen(true)}><ListMusic size={16}/></button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-white text-[#22252C] hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          Tambah Media
        </button></div>
      </header>

      {/* Mobile Tab Bar */}
      <div className="flex md:hidden items-center justify-between gap-1 px-3 py-2 border-b border-black/[0.08] bg-[#E9ECF1] shrink-0 overflow-x-auto">
        {(
          [
            ['player', 'Pemutar'],
            ['equalizer', 'Equalizer'],
            ['lyrics', 'Lirik'],
            ['engine', 'Mesin AI'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === id ? 'bg-[#FFFFFF] text-[#262B35]' : 'text-[#58616F]'
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="px-3 py-1.5 rounded-md text-xs font-medium text-[#D65C26] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Playlist
        </button>
      </div>

      {captionStage&&<div className="caption-task"><span>{captionStage}</span><button type="button" onClick={()=>hostCommand("lyrics-cancel")}>Batalkan</button></div>}
      {/* Main Content Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[minmax(0,1fr)_360px] pearl-workspace">
        {/* Left Primary Stage */}
        <main className={activeTab==='player'?"player-fit tron-scroll":"overflow-y-auto tron-scroll px-5 sm:px-7 py-6"}>
          <div className="max-w-5xl mx-auto pearl-content">
            {currentTrack && (
              <div className={activeTab==='player'?'player-visible':'hidden'}>
                {/* Video Stage OR Audio Studio Stage */}
                {currentTrack.kind === 'video' ? (
                  <div ref={stageContainerRef} className="video-fit">
                    <VideoStage
                      track={currentTrack}
                      isPlaying={isPlaying}
                      currentTime={currentTime}
                      shader={shader}
                      useGpuShader={computeMode !== 'eco'}
                      visible={activeTab==='player'&&!mini}
                      fpsCap={activePipeline.targetFpsCap}
                      videoRef={videoRef}
                      sourceCanvasRef={sourceCanvasRef}
                      onShaderChange={(patch) => setShader((prev) => ({ ...prev, ...patch }))}
                      onToggleFullscreen={handleToggleFullscreen}
                      onTogglePip={handleTogglePip}
                      caption={subtitleSettings.enabled&&!currentTrack.isDemo&&!currentTrack.isStreamUrl?<SmartSubtitleCaption track={currentTrack} time={currentTime} dual={subtitleSettings.dual} status={smart.error?(smart.error==='SOURCE_REQUIRED'?'Auto CC · pilih file via ⚙':'Auto CC · periksa pengaturan ⚙'):smart.stage}/>:captionOn?<KaraokeCaption lines={currentLyrics} time={currentTime} offset={lyricOffset} lead={captionLead} video/>:null}
                    />

                    {/* Below video metadata + quick actions */}
                    <div className="video-meta">
                      <div className="min-w-0 flex-1">
                        <h1 className="font-display text-2xl font-semibold text-[#262B35] tracking-tight truncate">
                          {currentTrack.title}
                        </h1>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-[#58616F] mt-1">
                          <span>{currentTrack.artist}</span>
                          <span aria-hidden="true">·</span>
                          <span>{currentTrack.format}</span>
                          <span aria-hidden="true">·</span>
                          <span>{activePipeline.videoPath}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {captionControl}
                        {DESKTOP&&desktopHost()&&!currentTrack.isDemo&&!currentTrack.isStreamUrl&&<><button type="button" aria-label="Auto CC Smart Subtitle" title={smart.stage||smart.error||'Auto CC percakapan lokal'} className={"caption-cc "+(subtitleSettings.enabled?"caption-active":"")} onClick={()=>{smart.retry();changeSubtitle({enabled:!subtitleSettings.enabled});}}>Auto CC{smart.busy?' •':''}</button><button type="button" className="caption-cc" aria-label="Pengaturan Smart Subtitle" title="Pengaturan subtitle" onClick={()=>{setLyricsView('subtitle');setActiveTab('lyrics');}}>⚙</button></>}
                        <button
                          type="button"
                          onClick={handleAiAutoEnhance}
                          disabled={isAiBusy}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {isAiBusy ? 'Menganalisis...' : 'Tingkatkan AI'}
                        </button>
                      </div>
                    </div>

                    {/* Compact spectrum strip below video */}
                    <div className="video-spectrum bg-[#F2F4F7] border border-black/[0.08] rounded-xl overflow-hidden cursor-pointer" role="button" tabIndex={0} aria-label="Ganti visualizer" onClick={cycleVisualizer} onKeyDown={e=>{if(e.key==="Enter")cycleVisualizer();}}>
                      <VisualizerCanvas compact
                        mode={visualizerMode}
                        isPlaying={isPlaying}
                        eqBands={dsp.bands}
                        eqEnabled={dsp.enabled}
                        targetFpsCap={activePipeline.targetFpsCap}
                        visible={activeTab==='player'&&!mini}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="audio-fit">
                    {/* Audio Hero Split */}
                    <div className="audio-hero">
                      <OrbitDisc track={currentTrack} playing={isPlaying&&!mini}/>
                      <div className="min-w-0 audio-details">
                        <div className="space-y-1.5">
                          <div className="text-xs text-[#58616F]">
                            {currentTrack.album} · {currentTrack.format}
                          </div>
                          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#262B35] tracking-tight text-balance leading-tight">
                            {currentTrack.title}
                          </h1>
                          <p className="text-base text-[#535B69]">{currentTrack.artist}</p>
                        </div>

                        <div className="audio-caption-slot" onDoubleClick={()=>setActiveTab('lyrics')}>
                          {captionOn&&currentLyrics.length?<KaraokeCaption lines={currentLyrics} time={currentTime} offset={lyricOffset} lead={captionLead}/>:<button type="button" className="text-xs text-[#D65C26]" onClick={()=>setActiveTab('lyrics')}>{currentLyrics.length?'Caption nonaktif':'Buat caption otomatis · Offline / Online'}</button>}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {captionControl}
                          <button
                            type="button"
                            onClick={handleAiAutoEnhance}
                            disabled={isAiBusy}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {isAiBusy ? 'Menganalisis...' : DESKTOP?'Optimasi DSP Lokal':'Optimasi AI Otomatis'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('equalizer')}
                            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#E5E9EE] border border-black/10 text-[#353B46] hover:border-black/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Buka Equalizer
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('engine')}
                            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#E5E9EE] border border-black/10 text-[#353B46] hover:border-black/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Mode: {computeMode === 'auto' ? 'Hibrida' : computeMode.toUpperCase()}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Dominant Visualizer Stage */}
                    <div className="audio-graph bg-[#F2F4F7] border border-black/[0.08] rounded-xl">
                      <div className="graph-toolbar flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#58616F]">
                          {isPlaying?"Visualizer Audio Real-Time":"Visualizer · Siaga"} · klik grafik untuk mengganti
                        </span>
                        <div className="visualizer-picker">
                          <button type="button" title="Grafik berikutnya" aria-label="Grafik berikutnya" onClick={cycleVisualizer}>⤻</button>
                          <select aria-label="Mode visualizer" value={visualizerMode} onChange={e=>setVisualizerMode(e.target.value as VisualizerMode)}>
                            <optgroup label="Klasik">{VISUALIZER_MODES.slice(0,5).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>
                            <optgroup label="Neon Studio">{VISUALIZER_MODES.slice(5).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>
                          </select>
                        </div>
                      </div>

                      <div className="graph-canvas w-full cursor-pointer" role="button" tabIndex={0} aria-label="Ganti visualizer" onClick={cycleVisualizer} onKeyDown={e=>{if(e.key==="Enter")cycleVisualizer();}}>
                        <VisualizerCanvas
                          mode={visualizerMode}
                          isPlaying={isPlaying}
                          eqBands={dsp.bands}
                          eqEnabled={dsp.enabled}
                          targetFpsCap={activePipeline.targetFpsCap}
                        visible={activeTab==='player'&&!mini}
                        />
                      </div>
                    </div>

                    {/* AI Summary inline note (only after user runs AI) */}
                    {aiSummary && (
                      <div className="player-ai-summary flex flex-wrap items-baseline gap-2 text-xs text-[#535B69]">
                        <span className="font-medium text-[#D65C26] shrink-0">{aiSummary.profileName}</span>
                        <span aria-hidden="true" className="text-[#697380]">·</span>
                        <span className="text-[#58616F]">{aiSummary.summary}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'player' && !currentTrack && (
              <div className="py-24 text-center space-y-4">
                <h1 className="font-display text-2xl font-semibold text-[#262B35]">
                  Belum ada media di playlist
                </h1>
                <p className="text-sm text-[#58616F] max-w-md mx-auto">
                  Seret file musik atau video ke jendela ini, atau klik tombol di bawah untuk mulai memutar dengan equalizer dan shader GPU.
                </p>
                <div className="flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2.5 rounded-lg text-sm font-medium pearl-primary bg-[#D65C26] text-white hover:bg-[#F4A66B] cursor-pointer"
                  >
                    Pilih File Media
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTracks(INITIAL_DEMO_TRACKS);
                      setCurrentTrackId(INITIAL_DEMO_TRACKS[0].id);
                    }}
                    className="px-4 py-2.5 rounded-lg text-sm font-medium bg-[#E5E9EE] border border-black/10 text-[#262B35] hover:border-black/25 cursor-pointer"
                  >
                    Muat Koleksi Demo
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'equalizer' && (
              <EqualizerPanel
                dsp={dsp}
                presets={allPresets}
                isPlaying={isPlaying}
                isAiBusy={isAiBusy}
                onUpdateDsp={(patch) => setDsp((prev) => ({ ...prev, ...patch }))}
                onBandChange={handleBandChange}
                onApplyPreset={handleApplyPreset}
                onSavePreset={handleSavePreset}
                onDeletePreset={handleDeletePreset}
                onAiAutoEnhance={handleAiAutoEnhance}
                onResetFlat={() => handleApplyPreset(DEFAULT_PRESETS[0])}
              />
            )}

            {activeTab === 'lyrics' && currentTrack && (
              <>{DESKTOP&&desktopHost()&&<div className="flex gap-2 mb-2"><button className={"caption-cc "+(lyricsView==='karaoke'?'caption-active':'')} onClick={()=>setLyricsView('karaoke')}>Karaoke</button><button className={"caption-cc "+(lyricsView==='subtitle'?'caption-active':'')} onClick={()=>setLyricsView('subtitle')}>Smart Subtitle</button></div>}
              {lyricsView==='subtitle'&&DESKTOP&&desktopHost()?<SmartSubtitlePanel key={currentTrack.id} track={currentTrack} settings={subtitleSettings} change={changeSubtitle} controller={smart} seek={handleSeek} update={fn=>updateSubtitleTrack(currentTrack.id,fn)}/>:<><div className='karaoke-options'><label><input type='checkbox' checked={captionOn} onChange={e=>setCaptionOn(e.target.checked)}/> Caption karaoke</label><label>Preview baris <select aria-label='Lead caption' value={captionLead} onChange={e=>setCaptionLead(Number(e.target.value))}>{[0,1,2,3,4,5].map(v=><option key={v} value={v}>{v} detik</option>)}</select></label><span>Baris muncul sebelum vokal; jingga mengikuti timestamp.</span></div>
              <LyricsPanel
                track={currentTrack}
                currentTime={currentTime}
                offsetSec={lyricOffset}
                onSeek={handleSeek}
                onOffsetChange={setLyricOffset}
                onSaveLyrics={(lrcText) =>
                  setTracks((prev) =>
                    prev.map((t) => (t.id === currentTrack.id ? { ...t, lrcText } : t))
                  )
                }
                onAiLyricsAction={handleAiLyricsAction}
                isAiBusy={isAiBusy}
              /></>}</>
            )}

            {activeTab === 'engine' && (
              <EnginePanel
                computeMode={computeMode}
                capabilities={capabilities}
                shader={shader}
                aiGoal={aiGoal}
                aiSummary={aiSummary}
                aiError={aiError}
                isAiBusy={isAiBusy}
                onComputeModeChange={(m) => {
                  setComputeMode(m);
                  showToast(
                    `Mode mesin diubah ke ${
                      m === 'auto' ? 'Otomatis (Hibrida)' : m === 'npu' ? 'Prioritas NPU' : m === 'gpu' ? 'GPU Penuh' : 'Hemat Daya'
                    }.`
                  );
                }}
                onAiGoalChange={setAiGoal}
                onAiAutoEnhance={handleAiAutoEnhance}
                onShaderChange={(patch) => setShader((prev) => ({ ...prev, ...patch }))}
                onResetShader={() => {
                  setShader(DEFAULT_VIDEO_SHADER);
                  showToast('Pengaturan shader video direset.');
                }}
              />
            )}
          </div>
        </main>

        {/* Right Persistent Desktop Sidebar (Playlist / Live Lyrics) */}
        <aside className="hidden lg:flex flex-col min-h-0 border-l border-black/[0.08] bg-[#EFF1F5] p-5">
          <div className="flex items-center gap-1 p-1 bg-[#E6E9EE] rounded-lg border border-black/[0.06] mb-4 shrink-0">
            <button
              type="button"
              onClick={() => setRightTab('playlist')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                rightTab === 'playlist' ? 'bg-[#FFFFFF] text-[#262B35]' : 'text-[#58616F] hover:text-[#262B35]'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              Playlist
            </button>
            <button
              type="button"
              onClick={() => setRightTab('lyrics')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                rightTab === 'lyrics' ? 'bg-[#FFFFFF] text-[#262B35]' : 'text-[#58616F] hover:text-[#262B35]'
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" />
              Lirik
            </button>
          </div>

          <div className="playlist-notice">{playlistNotice}</div>
          <div className="flex-1 min-h-0">
            {rightTab === 'playlist' ? (
              <PlaylistSidebar
                tracks={tracks}
                currentTrackId={currentTrackId}
                isPlaying={isPlaying}
                onSelect={(track) => {
                  if(track.id===currentTrackId){const el=getActiveMediaEl();if(el?.paused)togglePlay();}else {setCurrentTrackId(track.id);setIsPlaying(true);}
                  setActiveTab('player');
                }}
                onAddFiles={() => fileInputRef.current?.click()}
                onOpenUrlModal={() => setUrlModalOpen(true)}
                onRemove={handleRemoveTrack}
                onMove={handleMoveTrack}
                onClearAll={clearAll}
              />
            ) : currentTrack ? (
              <LyricsPanel
                track={currentTrack}
                currentTime={currentTime}
                offsetSec={lyricOffset}
                compact
                onSeek={handleSeek}
                onOffsetChange={setLyricOffset}
                onSaveLyrics={(lrcText) =>
                  setTracks((prev) =>
                    prev.map((t) => (t.id === currentTrack.id ? { ...t, lrcText } : t))
                  )
                }
                onAiLyricsAction={handleAiLyricsAction}
                isAiBusy={isAiBusy}
              />
            ) : null}
          </div>
        </aside>
      </div>

      {/* Bottom Transport Bar */}
      <footer className="shrink-0 bg-[#EFF1F5] border-t border-black/[0.08] px-4 sm:px-6 pt-2 pb-3">
        {/* Progress Seekbar */}
        <div className="flex items-center gap-3 mb-2">
          <span className="font-mono-tabular text-[11px] text-[#58616F] w-10 text-right shrink-0">
            {formatTime(currentTime)}
          </span>
          <div className="relative flex-1 flex items-center h-4">
            <div className="absolute inset-x-0 h-[3px] rounded-full bg-white/[0.14]" />
            <div
              className="absolute left-0 h-[3px] rounded-full bg-[#D65C26]"
              style={{ width: `${progressPct}%` }}
            />
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => handleSeek(parseFloat(e.target.value))}
              aria-label="Posisi pemutaran"
              className="tron-slider relative z-10 w-full opacity-90"
            />
          </div>
          <span className="font-mono-tabular text-[11px] text-[#58616F] w-10 shrink-0">
            {formatTime(duration)}
          </span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
          {/* Track info */}
          <div className="flex items-center gap-3 min-w-0">
            {currentTrack && (
              <>
                <div className="w-10 h-10 rounded-md overflow-hidden bg-[#E5E9EE] shrink-0 hidden sm:block">
                  {currentTrack.coverUrl ? (
                    <img
                      src={currentTrack.coverUrl}
                      alt={currentTrack.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      style={
                        currentTrack.coverScale
                          ? { transform: `scale(${currentTrack.coverScale})` }
                          : undefined
                      }
                    />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#262B35] truncate">{currentTrack.title}</div>
                  <div className="text-xs text-[#58616F] truncate">{currentTrack.artist}</div>
                </div>
              </>
            )}
          </div>

          {/* Primary transport controls */}
          <div className="flex items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setShuffle((s) => !s)}
              className={`hidden sm:inline-flex p-2 rounded-lg transition-colors cursor-pointer ${
                shuffle ? 'text-[#D65C26]' : 'text-[#58616F] hover:text-[#262B35]'
              }`}
              aria-label="Acak urutan"
              title="Acak"
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handlePrev}
              className="p-2 rounded-lg text-[#353B46] hover:text-[#262B35] transition-colors cursor-pointer"
              aria-label="Sebelumnya"
            >
              <SkipBack className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white text-[#22252C] hover:bg-[#D65C26] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="p-2 rounded-lg text-[#353B46] hover:text-[#262B35] transition-colors cursor-pointer"
              aria-label="Berikutnya"
            >
              <SkipForward className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={() =>
                setRepeat((r) => (r === 'all' ? 'one' : r === 'one' ? 'off' : 'all'))
              }
              className={`hidden sm:inline-flex p-2 rounded-lg transition-colors cursor-pointer ${
                repeat !== 'off' ? 'text-[#D65C26]' : 'text-[#58616F] hover:text-[#262B35]'
              }`}
              aria-label="Mode ulang"
              title={repeat === 'one' ? 'Ulang 1 lagu' : repeat === 'all' ? 'Ulang semua' : 'Tanpa ulang'}
            >
              {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          {/* Right controls: Speed + Volume */}
          <div className="hidden md:flex items-center justify-end gap-3">
            <select
              value={playbackRate}
              onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
              aria-label="Kecepatan putar"
              className="bg-transparent text-xs font-mono-tabular text-[#58616F] hover:text-[#262B35] focus:outline-none cursor-pointer"
            >
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r} className="bg-[#F2F4F7] text-[#262B35]">
                  {r}×
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2 w-28">
              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                className="text-[#58616F] hover:text-[#262B35] transition-colors cursor-pointer"
                aria-label={isMuted ? 'Bunyikan' : 'Bisukan'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  setVolume(parseFloat(e.target.value));
                  if (isMuted) setIsMuted(false);
                }}
                aria-label="Volume"
                style={{"--fill":`${(isMuted?0:volume)*100}%` } as React.CSSProperties}
                className="tron-slider w-full"
              />
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Playlist Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="flex-1 bg-black/60" onClick={() => setMobileDrawerOpen(false)} />
          <div className="w-[320px] max-w-[88vw] bg-[#EFF1F5] border-l border-black/10 p-4 flex flex-col">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 text-[#58616F] hover:text-[#262B35] cursor-pointer"
                aria-label="Tutup playlist"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <PlaylistSidebar
                tracks={tracks}
                currentTrackId={currentTrackId}
                isPlaying={isPlaying}
                onSelect={(track) => {
                  if(track.id===currentTrackId){const el=getActiveMediaEl();if(el?.paused)togglePlay();}else {setCurrentTrackId(track.id);setIsPlaying(true);}
                  setActiveTab('player');
                  setMobileDrawerOpen(false);
                }}
                onAddFiles={() => {
                  setMobileDrawerOpen(false);
                  fileInputRef.current?.click();
                }}
                onOpenUrlModal={() => {
                  setMobileDrawerOpen(false);
                  setUrlModalOpen(true);
                }}
                onRemove={handleRemoveTrack}
                onMove={handleMoveTrack}
                onClearAll={clearAll}
              />
            </div>
          </div>
        </div>
      )}

      {/* Drag-and-Drop Overlay */}
      {isDraggingFiles && (
        <div className="fixed inset-0 z-50 bg-[#E6E9EE]/95 backdrop-blur-sm border-2 border-dashed border-[#D65C26] flex items-center justify-center pointer-events-none">
          <div className="text-center space-y-2">
            <p className="font-display text-2xl font-semibold text-[#262B35]">
              Lepaskan file media di sini
            </p>
            <p className="text-sm text-[#535B69]">
              Mendukung audio (MP3, WAV, FLAC, M4A, OGG), video (MP4, WebM, MKV, MOV), dan lirik (.lrc, .srt, .vtt)
            </p>
          </div>
        </div>
      )}

      {/* Stream URL Modal */}
      <UrlModal
        open={urlModalOpen}
        onClose={() => setUrlModalOpen(false)}
        onAdd={handleAddUrl}
      />

      </div>
      {/* Lightweight Toast */}
      {toast && !mini && (
        <div
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg text-xs font-medium shadow-xl border backdrop-blur-md transition-opacity ${
            toast.tone === 'error'
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
              : 'bg-[#E5E9EE]/95 border-black/15 text-[#353B46]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

interface VideoEventBridgeProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  onTimeUpdate: () => void;
  onLoadedMetadata: () => void;
  onEnded: () => void;
  onPlay: () => void;
  onPause: () => void;
  onError:()=>void;
}

function VideoEventBridge({
  videoRef,
  active,
  onTimeUpdate,
  onLoadedMetadata,
  onEnded,
  onPlay,
  onPause, onError,
}: VideoEventBridgeProps) {
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !active) return;

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('loadedmetadata', onLoadedMetadata);
    el.addEventListener('ended', onEnded);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('error',onError);

    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('error',onError);
    };
  }, [videoRef, active, onTimeUpdate, onLoadedMetadata, onEnded, onPlay, onPause,onError]);

  return null;
}

