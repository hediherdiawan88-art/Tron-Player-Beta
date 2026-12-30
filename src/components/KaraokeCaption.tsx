import type {LyricLine} from '../types/media';
import {karaokeFrame} from '../engine/karaoke';
export function KaraokeCaption({lines,time,offset,lead,video=false}:{lines:LyricLine[];time:number;offset:number;lead:number;video?:boolean}){
 const frame=karaokeFrame(lines,time,offset,lead);
 if(!frame.active&&!frame.upcoming)return null;
 const active=frame.active;
 return <div className={'karaoke-caption '+(video?'karaoke-video':'karaoke-audio')} aria-live="off" aria-label="Caption karaoke">
  {active&&<div className="karaoke-current" data-karaoke="current">{active.words?.length?active.words.map((word,i)=><span key={i} className={frame.time>=word.time?'karaoke-sung':'karaoke-unheard'}>{word.text}</span>):active.text}</div>}
  {frame.upcoming&&<div className="karaoke-next" data-karaoke="next"><span>BERIKUTNYA</span> {frame.upcoming.text}</div>}
 </div>
}
