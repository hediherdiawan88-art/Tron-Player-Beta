import {useEffect,useState} from 'react';
import {Maximize2,Minimize2,Play,Pause,SkipForward,X} from 'lucide-react';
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
export function MiniPlayer({track,playing,onToggle,onNext,mode,onCycle}:{track:MediaTrack|null,playing:boolean,onToggle:()=>void,onNext:()=>void,mode:VisualizerMode,onCycle:()=>void}){
 return <div className="pearl-mini">
  <div className="mini-top"><span className="mini-dot"/> <strong>TRON</strong><span className="mini-title">{track?.title||'Tidak ada media'}</span>
  <button title="Kembali ke dashboard" onClick={()=>hostCommand('restore')}><Maximize2 size={15}/></button>
  <button title="Tutup player" onClick={()=>hostCommand('close')}><X size={15}/></button></div>
  <button className="mini-graph" title="Klik untuk ganti visualizer" onClick={onCycle}><VisualizerCanvas mode={mode} isPlaying={playing} eqBands={[]} eqEnabled={false} targetFpsCap={24}/></button>
  <div className="mini-bottom"><span>{playing?'MEMUTAR':'JEDA'}</span><button aria-label={playing?'Jeda':'Putar'} onClick={onToggle}>{playing?<Pause size={16}/>:<Play size={16}/>}</button><button aria-label="Berikutnya" onClick={onNext}><SkipForward size={16}/></button></div>
 </div>
}
export function MiniButton(){return <button className="pearl-mini-button" title="Mini player" aria-label="Mini player" onClick={()=>hostCommand('mini')}><Minimize2 size={16}/></button>}
