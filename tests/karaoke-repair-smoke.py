import os,tempfile,subprocess,mimetypes
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist'
with tempfile.TemporaryDirectory(prefix='tron-repair-') as tmp:
 wav=Path(tmp)/'test.wav';lrc=Path(tmp)/'test.lrc'
 subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=frequency=440','-t','40','-ar','16000',str(wav)],check=True)
 original='[ti:Test]\n[00:01.00]<00:01.00>First <00:02.00>line\n[00:29.00]Preserved\n[00:30.00]Stuck phrase\n[00:35.00]Stuck phrase'
 lrc.write_text(original)
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
  c=b.new_context(viewport={'width':1200,'height':800})
  c.add_init_script("""window.calls=[];window.__host=new EventTarget();
 window.__host.postMessage=msg=>{window.calls.push(msg);const send=data=>window.__host.dispatchEvent(new MessageEvent('message',{data:{requestId:msg.requestId,...data}}));
 if(msg.command==='subtitle-bind')setTimeout(()=>send({ok:true}),5);
 if(msg.command==='lyrics-offline')setTimeout(()=>send({lrc:'[00:30.00]Corrected words\\n[00:36.00]Next line',removed:0}),100);
 };window.__host.postMessageWithAdditionalObjects=(msg,files)=>window.__host.postMessage(msg);window.chrome=window.chrome||{};Object.defineProperty(window.chrome,'webview',{value:window.__host});""")
  def route(r):
   path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
   if not path.is_file():path=root/'index.html'
   r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
  c.route('https://tronplayer.example/**',route)
  page=c.new_page();page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
  page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=60000)
  page.locator('input[type=file]').first.set_input_files([str(wav),str(lrc)])
  page.wait_for_function("document.querySelector('audio')?.readyState>=2")
  page.wait_for_function("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.title==='test')?.lrcText.includes('Preserved')")
  page.wait_for_function("document.querySelector('audio').currentTime>0.05")
  page.evaluate("document.querySelector('audio').pause();document.querySelector('audio').currentTime=30")
  page.get_by_role('button',name='Lirik',exact=True).first.click()
  page.locator('main').get_by_role('button',name='Stuck phrase',exact=False).first.click()
  page.wait_for_timeout(600)
  print('REPAIR_BUTTONS',page.get_by_role('button').filter(has_text='Perbaiki dari').all_text_contents(),flush=True)
  page.get_by_role('button',name='Perbaiki dari 0:30',exact=True).click()
  page.wait_for_function("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.title==='test')?.lrcText.includes('Corrected words')")
  saved=page.evaluate("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.title==='test').lrcText")
  assert saved=='[ti:Test]\n[00:01.00]<00:01.00>First <00:02.00>line\n[00:29.00]Preserved\n[00:30.00]Corrected words\n[00:36.00]Next line', saved
  assert page.evaluate("window.calls.find(x=>x.command==='lyrics-offline').startSeconds===30")
  page.reload(wait_until='domcontentloaded')
  page.wait_for_function("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.title==='test')?.lrcText.includes('Corrected words')")
  print('KARAOKE_REPAIR_UI_BRIDGE_AUTOSAVE_OK',flush=True)
  b.close()
