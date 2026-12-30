import {useEffect,useState} from 'react';
import {Maximize2,Minimize2,Play,Pause,SkipForward,SkipBack,PanelBottomClose} from 'lucide-react';
import {VisualizerCanvas} from './VisualizerCanvas';
import {hostCommand} from '../engine/nativeBridge';
import type {MediaTrack,VisualizerMode} from '../types/media';
export function Splash({onDone}:{onDone:()=>void}){
 useEffect(()=>{const t=setTimeout(onDone,1850);return()=>clearTimeout(t);},[onDone]);
 return <div className="pearl-splash" role="status" aria-label="Memuat Tron Player">
  <div className="splash-logo"><div className="orbit-ring"/><div className="splash-eq">{Array.from({length:17},(_,i)=><i key={i} style={{height:`${20+(i*17%83)}%`,animationDelay:`${i*45}ms`}}/>)}</div></div>
  <strong>TRON<span> PLAYER</span></strong><small>PEARL STUDIO · WARM SOUND</small>
  <div className="splash-track"><i/></div>
 </div>
}
export function OrbitDisc({track,playing}:{track:MediaTrack,playing:boolean}){
 return <div className={'pearl-disc '+(playing?'spinning':'')}><div className="disc-ring"/><div className="disc-grooves"/><div className="disc-center">{track.coverUrl?<img src={track.coverUrl} alt=""/>:<span>TRON</span>}</div><div className="disc-highlight"/></div>
}
export function MiniPlayer({track,playing,onToggle,onPrev,onNext,mode,onCycle}:{track:MediaTrack|null,playing:boolean,onToggle:()=>void,onPrev:()=>void,onNext:()=>void,mode:VisualizerMode,onCycle:()=>void}){
 return <div className="pearl-mini pearl-mini-slim" title={track?.title||'TRON Player'}>
   <span className={'mini-dot '+(playing?'mini-dot-active':'')} aria-label={playing?'Memutar':'Jeda'}/>
   <button className="mini-graph" title="Klik untuk ganti visualizer" aria-label="Ganti grafik mini" onClick={onCycle}><VisualizerCanvas mode={mode} isPlaying={playing} eqBands={[]} eqEnabled={false} targetFpsCap={24}/></button>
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
