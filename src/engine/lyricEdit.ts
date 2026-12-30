import {parseLyrics} from './lyricsParser';
const lrcTag=/\[(\d{1,3}:\d{2}(?:[.,]\d{1,3})?)\]/g;
const enhanced=/<\d{1,3}:\d{2}(?:[.,]\d{1,3})?>/g;
function seconds(s:string):number{
 const p=s.trim().replace(',','.').split(':').map(Number);
 return p.every(Number.isFinite)?p.length===3?p[0]*3600+p[1]*60+p[2]:p.length===2?p[0]*60+p[1]:0:0;
}
export function replaceLyricText(raw:string,index:number,replacement:string):string{
 const text=replacement.replace(/[\r\n]+/g,' ').trim();
 const original=parseLyrics(raw)[index];
 if(!original||!text||text===original.text)return raw;
 const eol=raw.includes('\r\n')?'\r\n':raw.includes('\r')?'\r':'\n';
 const normalized=raw.replace(/\r\n/g,'\n').replace(/\r/g,'\n');
 const rows=normalized.split('\n');
 // Preserve SRT/VTT cue identifiers, start/end timestamps, settings, and other cues.
 if(normalized.includes('-->')){
  const blocks=normalized.split(/(\n{2,})/);
  const entries:{block:number;row:number;time:number;text:string}[]=[];
  blocks.forEach((block,bi)=>{
   const r=block.split('\n');const timeRow=r.findIndex(x=>x.includes('-->'));
   if(timeRow<0)return;
   const cue=r.slice(timeRow+1).map(x=>x.trim()).filter(Boolean).join(' ').replace(/<[^>]+>/g,'').trim();
   if(cue)entries.push({block:bi,row:timeRow,time:seconds(r[timeRow].split('-->')[0]),text:cue});
  });
  if(entries.length){
   entries.sort((a,b)=>a.time-b.time);const target=entries[index];
   if(!target||target.time!==original.time||target.text!==original.text)return raw;
   const r=blocks[target.block].split('\n');
   blocks[target.block]=[...r.slice(0,target.row+1),text].join('\n');
   return blocks.join('').replace(/\n/g,eol);
  }
 }
 // Each timestamp is an occurrence. Editing one repeated timestamp does not change the others.
 const hits:{row:number;tagIndex:number;time:number;tag:string;body:string;text:string}[]=[];
 rows.forEach((row,i)=>{
  const t=row.trim();if(/^\[(ar|ti|al|by|offset|length|re|ve):/i.test(t))return;
  const tags=[...t.matchAll(lrcTag)];if(!tags.length)return;
  const body=t.replace(lrcTag,'').trim();const display=body.replace(enhanced,'').trim();if(!display)return;
  tags.forEach((m,j)=>hits.push({row:i,tagIndex:j,time:seconds(m[1]),tag:m[0],body,text:display}));
 });
 if(hits.length){
  hits.sort((a,b)=>a.time-b.time);const target=hits[index];
  if(!target||target.time!==original.time||target.text!==original.text)return raw;
  const same=hits.filter(h=>h.row===target.row).sort((a,b)=>a.tagIndex-b.tagIndex);
  const indent=rows[target.row].match(/^\s*/)?.[0]??'';
  // Corrected phrases retain the original line start. Old word timings only for this
  // corrected occurrence are removed because they no longer necessarily match the text.
  rows[target.row]=same.map(h=>indent+h.tag+(h.tagIndex===target.tagIndex?text:h.body)).join('\n');
  return rows.join('\n').replace(/\n/g,eol);
 }
 const plain=rows.map((r,i)=>({r:r.trim(),i})).filter(x=>x.r);
 if(!plain[index]||plain[index].r!==original.text)return raw;
 rows[plain[index].i]=text;
 return rows.join(eol);
}

