import {findActiveLyricIndex} from './lyricsParser';
import type {LyricLine} from '../types/media';
export type KaraokeFrame={active:LyricLine|null;upcoming:LyricLine|null;time:number};
export function karaokeFrame(lines:LyricLine[],position:number,offset:number,lead:number):KaraokeFrame{
 const time=Math.max(-30,position-offset);
 const index=findActiveLyricIndex(lines,position,offset);
 const active=index<0?null:lines[index];
 const next=lines[index+1]||null;
 return {active:active&&time-active.time<=Math.min(12,Math.max(4,next?next.time-active.time:10))?active:null,
  upcoming:next&&next.time-time<=Math.max(0,Math.min(5,lead))?next:null,time};
}
