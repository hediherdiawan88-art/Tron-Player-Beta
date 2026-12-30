import os,math,wave,struct,mimetypes,tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root=(Path(__file__).resolve().parents[1]/'dist').resolve();out=Path(tempfile.mkdtemp(prefix='tron-fit-'))
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=size=640x360:rate=15','-f','lavfi','-i','sine=frequency=440:sample_rate=16000','-t','10','-c:v','libvpx','-b:v','500k','-c:a','libopus','-shortest',str(out/'test.webm')],check=True)
wav=out/'test.wav'
with wave.open(str(wav),'wb') as f:
 f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000);f.writeframes(b''.join(struct.pack('<h',int(1100*math.sin(2*math.pi*440*i/16000))) for i in range(16000*10)))
lrc=out/'test.lrc';lrc.write_text('[00:02.00]<00:02.00>Baris <00:03.00>satu\n[00:05.00]Baris berikutnya\n[00:08.00]Penutup uji')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 c=b.new_context(viewport={'width':933,'height':600})
 c.add_init_script("""window.__host=new EventTarget();window.__host.postMessage=msg=>{if(['mini','tray','restore'].includes(msg.command))window.__host.dispatchEvent(new MessageEvent('message',{data:{type:'mini',active:msg.command!=='restore',tray:msg.command==='tray'}}));};window.chrome=window.chrome||{};Object.defineProperty(window.chrome,'webview',{value:window.__host});""")
 def route(r):
  path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
  if not path.is_file():path=root/'index.html'
  r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
 c.route('https://tronplayer.example/**',route)
 page=c.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e,flush=True))
 page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
 page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=10000)
 page.get_by_text('Playlist tersimpan otomatis',exact=True).wait_for(state='attached')
 def measure(selector,label):
  page.locator(selector).wait_for(state='visible')
  val=page.evaluate("""sel=>{const r=document.querySelector(sel).getBoundingClientRect(),footer=document.querySelector('footer').getBoundingClientRect(),main=document.querySelector('main');return {bottom:r.bottom,top:r.top,height:r.height,footer:footer.top,scroll:main.scrollHeight,client:main.clientHeight};}""",selector)
  print(label,val,flush=True)
  assert val['height']>=22 and val['bottom']<=val['footer']+1 and val['scroll']<=val['client']+3
 for width,height in [(933,600),(880,560),(780,490),(1360,860)]:
  page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(130)
  measure('.graph-canvas',f'AUDIO_{width}x{height}')
 page.set_viewport_size({'width':933,'height':600});page.screenshot(path=str(out/'audio.png'))
 # Use user-selected fixture video and LRC together; test actual decoder and caption timing.
 page.locator('input[type=file]').first.set_input_files([str(out/'test.webm'),str(lrc)])
 page.locator('.video-surface').wait_for(timeout=12000)
 page.wait_for_function("document.querySelector('video').readyState>=2",timeout=15000)
 page.wait_for_function("document.querySelector('video').currentTime>0.1",timeout=12000)
 print('VIDEO_PLAY_OK',flush=True)
 for width,height in [(933,600),(880,560),(780,490),(1360,860)]:
  page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(130)
  measure('.video-spectrum',f'VIDEO_{width}x{height}')
 page.set_viewport_size({'width':933,'height':600})
 page.evaluate("let v=document.querySelector('video');v.pause();v.currentTime=1.1;")
 page.locator('[data-karaoke=next]').filter(has_text='Baris satu').wait_for(timeout=5000)
 print('CAPTION_PREVIEW_OK',flush=True)
 page.evaluate("document.querySelector('video').currentTime=2.4")
 page.locator('.karaoke-sung').filter(has_text='Baris').wait_for(timeout=5000)
 page.locator('.karaoke-unheard').filter(has_text='satu').wait_for(timeout=5000)
 print('CAPTION_WORD_TIMING_OK',flush=True)
 page.screenshot(path=str(out/'video.png'))
 page.evaluate("document.querySelector('video').play()")
 page.get_by_role('button',name='Mini player',exact=True).click();page.locator('.pearl-mini-slim').wait_for()
 page.set_viewport_size({'width':425,'height':44});page.wait_for_timeout(200)
 page.screenshot(path=str(out/'mini.png'))
 assert page.evaluate("!document.querySelector('video').paused")
 page.get_by_role('button',name='Sembunyikan ke system tray',exact=True).click()
 page.locator('.pearl-mini-slim').wait_for(state='hidden')
 assert page.evaluate("!document.querySelector('video').paused")
 page.evaluate("window.__host.dispatchEvent(new MessageEvent('message',{data:{type:'transport',action:'toggle'}}))")
 page.wait_for_function("document.querySelector('video').paused")
 page.evaluate("window.__host.dispatchEvent(new MessageEvent('message',{data:{type:'mini',active:false,tray:false}}))")
 page.set_viewport_size({'width':933,'height':600});page.locator('.video-surface').wait_for()
 print('MINI_TRAY_SIMULATED_TRANSPORT_OK',flush=True)
 b.close()
