type Host = { postMessage:(value:unknown)=>void;postMessageWithAdditionalObjects?:(value:unknown,objects:unknown[])=>void;addEventListener:(type:string,cb:(e:MessageEvent)=>void)=>void;removeEventListener:(type:string,cb:(e:MessageEvent)=>void)=>void };
export function desktopHost():Host|undefined{return (window as unknown as {chrome?:{webview?:Host}}).chrome?.webview;}
export function setNativeTheme(theme:'pearl'|'neon'|'midnight'|'aurora'){desktopHost()?.postMessage({command:'theme',theme});}
export function hostCommand(command:'restore'|'mini'|'tray'|'close'|'lyrics-cancel'){desktopHost()?.postMessage({command});}
export function transcribe(mode:'offline'|'online',trackTitle:string,onProgress:(stage:string)=>void,startSeconds=0):Promise<{lrc:string;removed:number}>{
 const host=desktopHost();if(!host)return Promise.reject(Error('Transkripsi memerlukan aplikasi Windows.'));
 const requestId=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
   const cb=(e:MessageEvent)=>{const d=e.data;if(d?.requestId!==requestId)return;if(d.type==='lyrics-progress'){onProgress(String(d.stage||''));return;}clearTimeout(timer);host.removeEventListener('message',cb);d.error?reject(Error(d.error)):resolve({lrc:String(d.lrc||''),removed:Math.max(0,Number(d.removed)||0)});};
   const timer=setTimeout(()=>{host.removeEventListener('message',cb);hostCommand('lyrics-cancel');reject(Error('Waktu transkripsi habis.'));},3*60*60*1000);
   host.addEventListener('message',cb);host.postMessage({command:mode==='offline'?'lyrics-offline':'lyrics-online',requestId,trackTitle:trackTitle.slice(0,160),startSeconds});
 });
}
