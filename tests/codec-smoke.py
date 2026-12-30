import os,tempfile,mimetypes,subprocess,re
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist'
with tempfile.TemporaryDirectory(prefix='tron-codec-smoke-') as tmp:
 out=Path(tmp)
 ts=out/'sample.ts';mp4=out/'sample.mp4'
 subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=15','-f','lavfi','-i','sine=frequency=440','-t','5','-threads','2','-c:v','libx264','-c:a','aac','-f','mpegts',str(ts)],check=True)
 subprocess.run(['ffmpeg','-v','error','-y','-i',str(ts),'-c','copy','-movflags','+faststart',str(mp4)],check=True)
 content=mp4.read_bytes()
 lrc=out/'sample.lrc';lrc.write_text('[00:01.00]Uji satu\n[00:03.00]Uji dua')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
  c=b.new_context(viewport={'width':933,'height':600})
  c.add_init_script("""window.__codecCalls=[];window.__host=new EventTarget();window.__host.postMessage=msg=>{window.__codecCalls.push(msg);if(msg.command==='codec-prepare'){const id=msg.requestId.replaceAll('-','');setTimeout(()=>window.__host.dispatchEvent(new MessageEvent('message',{data:{requestId:msg.requestId,type:'codec-progress',stage:'Codec Remux: 50%'}})),20);setTimeout(()=>window.__host.dispatchEvent(new MessageEvent('message',{data:{requestId:msg.requestId,name:id+'.mp4',src:'https://troncodec.example/codec/'+id+'.mp4',kind:'video',mode:'Remux',duration:5}})),100);}};window.__host.postMessageWithAdditionalObjects=(msg,files)=>{window.__codecCalls.push({selected:files[0].name,size:files[0].size});window.__host.postMessage(msg);};window.chrome=window.chrome||{};Object.defineProperty(window.chrome,'webview',{value:window.__host});""")
  def route(r):
   path=r.request.url.split('.example/',1)[-1].split('?')[0]
   if path.startswith('codec/'):
    assert r.request.headers.get('origin')=='https://tronplayer.example',r.request.headers
    request_range=r.request.headers.get('range')
    if request_range:
     m=re.match(r'bytes=(\d+)-(\d*)',request_range)
     a=int(m.group(1));z=min(int(m.group(2)) if m.group(2) else len(content)-1,len(content)-1)
     r.fulfill(status=206,body=content[a:z+1],headers={'Access-Control-Allow-Origin':'https://tronplayer.example','Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Range':f'bytes {a}-{z}/{len(content)}','Content-Length':str(z-a+1)})
    else:r.fulfill(body=content,content_type='video/mp4',headers={'Access-Control-Allow-Origin':'https://tronplayer.example','Accept-Ranges':'bytes'})
   else:
    f=root/path
    if not f.is_file():f=root/'index.html'
    r.fulfill(path=str(f),content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
  c.route('https://tronplayer.example/**',route);c.route('https://troncodec.example/**',route)
  page=c.new_page();page.on('pageerror',lambda e:print('PAGEERR',e,flush=True))
  page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
  page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=60000)
  page.get_by_text('Playlist tersimpan otomatis',exact=True).wait_for(state='attached')
  page.locator('input[type=file]').first.set_input_files([str(ts),str(lrc)])
  page.wait_for_function("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.some(t=>t.codecMode==='Remux'&&t.lrcText)",timeout=15000)
  assert page.evaluate("window.__codecCalls.some(x=>x.selected==='sample.ts'&&x.size>0)")
  assert page.evaluate("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.codecMode==='Remux').src.startsWith('https://troncodec.example/codec/')")
  page.wait_for_function("document.querySelector('video')?.readyState>=2",timeout=15000)
  page.wait_for_function("document.querySelector('video')?.currentTime>0.2",timeout=10000)
  page.evaluate("document.querySelector('video').currentTime=2.5")
  page.wait_for_function("document.querySelector('video').currentTime>=2.5",timeout=10000)
  print('TS_SELECTED_NATIVE_BRIDGE_REAL_REMUX_PLAYBACK_SEEK_OK',flush=True)
  page.reload(wait_until='domcontentloaded')
  page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=60000)
  page.wait_for_function("document.querySelector('video')?.readyState>=2",timeout=15000)
  assert page.evaluate("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.some(t=>t.codecMode==='Remux'&&t.lrcText.includes('Uji dua'))")
  print('CODEC_PLAYLIST_LYRICS_REOPEN_OK',flush=True)
  b.close()
