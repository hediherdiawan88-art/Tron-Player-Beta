import {useEffect,useRef} from 'react';
import {Maximize2,Minimize2,Play,Pause,SkipForward,SkipBack,PanelBottomClose,Palette} from 'lucide-react';
import {VisualizerCanvas} from './VisualizerCanvas';
import {hostCommand} from '../engine/nativeBridge';
import {audioEngine} from '../engine/audioEngine';
import {THEMES,type StudioTheme} from '../engine/studioThemes';
import tronLogo from '../assets/branding/tron-logo.png';
import type {MediaTrack,VisualizerMode} from '../types/media';
export function Splash({onDone}:{onDone:()=>void}){
 useEffect(()=>{const t=setTimeout(onDone,1850);return()=>clearTimeout(t);},[onDone]);
 return <div className="pearl-splash" role="status" aria-label="Memuat Tron Player">
  <div className="splash-logo neon-splash-logo"><div className="orbit-ring"/><img src={tronLogo} alt="Tron Player"/></div>
  <strong>TRON<span> PLAYER</span></strong><small>NEON STUDIO · WARM SOUND</small>
  <div className="splash-eq neon-splash-eq">{Array.from({length:17},(_,i)=><i key={i} style={{height:`${20+(i*17%83)}%`,animationDelay:`${i*45}ms`}}/>)}</div>
  <div className="splash-track"><i/></div>
 </div>
}
export function ThemePicker({theme,onChange}:{theme:StudioTheme;onChange:(theme:StudioTheme)=>void}){
 return <label className="theme-picker" title="Ganti tema" aria-label="Ganti tema"><Palette size={16} aria-hidden="true"/><select aria-label="Tema player" value={theme} onChange={e=>onChange(e.target.value as StudioTheme)}>{THEMES.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>;
}
export function OrbitDisc({track,playing}:{track:MediaTrack,playing:boolean}){
 const ring=useRef<HTMLDivElement>(null),outer=useRef<HTMLDivElement>(null);
 const rotation=useRef(0),velocity=useRef(0);
 useEffect(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced){velocity.current=0;return;}
  let raf=0,last=0,sampled=0,energy=0;
  const animate=(now:number)=>{
    const dt=last?Math.min(.08,(now-last)/1000):1/60;last=now;
    const target=playing?24:0;
    velocity.current+=(target-velocity.current)*(-Math.expm1(-dt/(playing?.35:.26)));
    rotation.current=(rotation.current+velocity.current*dt)%360;
    if(ring.current)ring.current.style.transform=`rotate(${rotation.current}deg)`;
    if(now-sampled>90){sampled=now;const freq=audioEngine.getFrequencyData();energy=playing&&freq?(freq[2]+freq[4]+freq[7])/765:0;outer.current?.style.setProperty('--disc-energy',String(energy));}
    if(playing||velocity.current>.08)raf=requestAnimationFrame(animate);
  };
  if(playing||velocity.current>.08)raf=requestAnimationFrame(animate);
  return ()=>cancelAnimationFrame(raf);
 },[playing]);
 return <div ref={outer} className={'pearl-disc studio-disc '+(playing?'disc-playing':'')} aria-label={track.title+' · cakram Tron Player'}>
   <div className="studio-disc-shell"/>
   <div ref={ring} className="studio-disc-rotor" style={{transform:`rotate(${rotation.current}deg)`}}><div className="studio-disc-segments"/><div className="studio-disc-sweep"/><div className="studio-disc-marker"/></div>
   <div className="studio-disc-core"><img src={tronLogo} alt="TRON PLAYER"/></div>
   <div className="studio-disc-glass"/>
 </div>
}
export function MiniPlayer({track,playing,onToggle,onPrev,onNext,mode,onCycle}:{track:MediaTrack|null,playing:boolean,onToggle:()=>void,onPrev:()=>void,onNext:()=>void,mode:VisualizerMode,onCycle:()=>void}){
 return <div className="pearl-mini pearl-mini-slim" title={track?.title||'TRON Player'}>
   <span className={'mini-dot '+(playing?'mini-dot-active':'')} aria-label={playing?'Memutar':'Jeda'}/>
   <button className="mini-graph" title="Klik untuk ganti visualizer" aria-label="Ganti grafik mini" onClick={onCycle}><VisualizerCanvas compact mode={mode} isPlaying={playing} eqBands={[]} eqEnabled={false} targetFpsCap={24}/></button>
   <div className="mini-controls">
     <button aria-label="Sebelumnya" title="Sebelumnya" onClick={onPrev}><SkipBack size={14}/></button>
     <button aria-label={playing?'Jeda':'Putar'} title={playing?'Jeda':'Putar'} className="mini-play" onClick={onToggle}>{playing?<Pause size={15}/>:<Play size={15}/>}</button>
     <button aria-label="Berikutnya" title="Berikutnya" onClick={onNext}><SkipForward size={14}/></button>
     <button title="Kembali ke dashboard" aria-label="Kembali ke dashboard" onClick={()=>hostCommand('restore')}><Maximize2 size={14}/></button>
     <button title="Sembunyikan ke system tray" aria-label="Sembunyikan ke system tray" onClick={()=>hostCommand('tray')}><PanelBottomClose size={14}/></button>
   </div>
 </div>
}
export function MiniButton(){return <button className="pearl-mini-button" title="Mini player" aria-label="Mini player" onClick={()=>hostCommand('mini')}><Minimize2 size={16}/></button>}

export function TrayButton(){return <button className='pearl-mini-button' title='Sembunyikan ke system tray' aria-label='Sembunyikan ke system tray' onClick={()=>hostCommand('tray')}><PanelBottomClose size={16}/></button>}

