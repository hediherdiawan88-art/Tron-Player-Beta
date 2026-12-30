// A partial re-transcription is only offered for LRC, the format our generator creates.
// Keep all pre-cutoff lines, metadata and enhanced timing verbatim, including multi-time rows.
const tags=/\[(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?\]/g;
const time=(m:RegExpMatchArray)=>Number(m[1])*60+Number(m[2])+Number('0.'+(m[3]||'0'));
export function canRepairLrc(raw:string):boolean{
 if(raw.includes('-->'))return false;
 const rows=raw.trim().split(/\r?\n/).filter(r=>r.trim());
 return rows.some(r=>/^\s*\[\d{1,3}:\d{2}/.test(r))&&rows.every(r=>/^\s*\[(?:\d{1,3}:\d{2}|[a-z]+:)/i.test(r));
}
export function repairLrcTail(raw:string,generated:string,start:number):string{
 if(!canRepairLrc(raw)||!Number.isFinite(start)||start<=0)throw Error('Perbaikan sebagian hanya untuk LRC bertimestamp.');
 const eol=raw.includes('\r\n')?'\r\n':'\n';
 function before(row:string):string|null{
  const matches=[...row.matchAll(tags)];
  if(!matches.length)return row;
  const keep=matches.filter(m=>time(m)<start);
  if(keep.length===matches.length)return row;
  if(!keep.length)return null;
  return keep.map(m=>m[0]).join('')+row.replace(tags,'');
 }
 const old=raw.replace(/\r\n/g,'\n').split('\n').map(before).filter((r):r is string=>r!==null);
 const tail=generated.replace(/\r\n/g,'\n').split('\n').filter(row=>{
   const matches=[...row.matchAll(tags)];return matches.length===1&&time(matches[0])>=start;
 });
 if(!tail.length)throw Error('Tidak ditemukan lirik pengganti. Lirik lama tidak diubah.');
 return [...old, ...tail].join(eol);
}
