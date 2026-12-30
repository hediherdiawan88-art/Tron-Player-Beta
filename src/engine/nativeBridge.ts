type Host = { postMessage:(value:unknown)=>void;addEventListener:(type:string,cb:(e:MessageEvent)=>void)=>void;removeEventListener:(type:string,cb:(e:MessageEvent)=>void)=>void };
export function desktopHost():Host|undefined{return (window as unknown as {chrome?:{webview?:Host}}).chrome?.webview;}
export function hostCommand(command:'restore'|'mini'|'close'){desktopHost()?.postMessage({command});}
export function transcribe(mode:'offline'|'online'):Promise<string>{
 const host=desktopHost();if(!host)return Promise.reject(Error('Transkripsi memerlukan aplikasi Windows.'));
 const requestId=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
   const cb=(e:MessageEvent)=>{const d=e.data;if(d?.requestId!==requestId)return;clearTimeout(timer);host.removeEventListener('message',cb);d.error?reject(Error(d.error)):resolve(String(d.lrc||''));};
   const timer=setTimeout(()=>{host.removeEventListener('message',cb);reject(Error('Waktu transkripsi habis.'));},20*60*1000);
   host.addEventListener('message',cb);host.postMessage({command:mode==='offline'?'lyrics-offline':'lyrics-online',requestId});
 });
}
