import os,tempfile,subprocess,mimetypes
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist'
with tempfile.TemporaryDirectory(prefix='tron-subtitle-') as tmp:
 video=Path(tmp)/'speech.webm'
 subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=size=160x90:rate=5','-f','lavfi','-i','sine=frequency=440','-t','65','-threads','2','-c:v','libvpx','-b:v','80k','-c:a','libopus',str(video)],check=True)
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
  c=b.new_context(viewport={'width':933,'height':600},accept_downloads=True)
  c.add_init_script("""window.subCalls=[];window.__host=new EventTarget();
 window.__host.postMessage=msg=>{window.subCalls.push(msg);const send=data=>window.__host.dispatchEvent(new MessageEvent('message',{data:{requestId:msg.requestId,...data}}));
 if(msg.command==='subtitle-bind'||msg.command==='subtitle-pick')setTimeout(()=>send({ok:true}),5);
 if(msg.command==='subtitle-chunk')setTimeout(()=>send({chunk:msg.chunk,backend:'CPU test',cues:[{id:'s'+msg.chunk+'-0',start:msg.chunk*30+1,end:msg.chunk*30+5,text:'Dialogue '+msg.chunk}]}),100);
 if(msg.command==='subtitle-translate')setTimeout(()=>send({translations:Object.fromEntries(msg.cues.map(q=>[q.id,'Terjemahan uji']))}),80);
 };window.__host.postMessageWithAdditionalObjects=(msg,files)=>{window.subCalls.push({selected:files[0].name});window.__host.postMessage(msg)};window.chrome=window.chrome||{};Object.defineProperty(window.chrome,'webview',{value:window.__host});""")
  def route(r):
   path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
   if not path.is_file():path=root/'index.html'
   r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
  c.route('https://tronplayer.example/**',route)
  page=c.new_page();page.on('pageerror',lambda e:print('PAGEERR',e,flush=True))
  page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
  page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=60000)
  page.get_by_text('Playlist tersimpan otomatis',exact=True).wait_for(state='attached')
  page.locator('input[type=file]').first.set_input_files(str(video))
  page.wait_for_function("document.querySelector('video')?.readyState>=2",timeout=15000)
  page.get_by_role('button',name='Auto CC Smart Subtitle').click()
  page.wait_for_function("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.title==='speech')?.subtitleCoverage?.length===3",timeout=12000)
  assert page.evaluate("window.subCalls.some(x=>x.selected==='speech.webm')")
  page.evaluate("document.querySelector('video').pause();document.querySelector('video').currentTime=2")
  page.locator('[data-smart-cc=active]').filter(has_text='Dialogue 0').wait_for()
  page.evaluate("document.querySelector('video').currentTime=9")
  page.locator('[data-smart-cc=active]').wait_for(state='hidden')
  print('AUTO_CC_PROGRESSIVE_COVERAGE_TIMING_OK',flush=True)
  page.get_by_role('button',name='Pengaturan Smart Subtitle').click()
  panel=page.get_by_role('region',name='Pengaturan Smart Subtitle')
  panel.get_by_role('button',name='Dialogue 0',exact=True).dblclick()
  editor=panel.get_by_role('textbox',name='Edit subtitle text')
  editor.fill('Corrected dialogue');editor.press('Enter')
  panel.get_by_role('button',name='Corrected dialogue',exact=True).wait_for()
  panel.get_by_role('button',name='Terjemahkan Indonesia · online').click()
  panel.get_by_role('button',name='Terjemahan uji',exact=True).first.wait_for()
  with page.expect_download() as dl:
   panel.get_by_role('button',name='Ekspor SRT').click()
  data=Path(dl.value.path()).read_text()
  assert '00:00:01,000 --> 00:00:05,000' in data and 'Corrected dialogue\nTerjemahan uji' in data,data
  page.reload(wait_until='domcontentloaded')
  page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=60000)
  page.wait_for_function("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.title==='speech')?.subtitles?.some(t=>t.text==='Corrected dialogue'&&t.translation==='Terjemahan uji')")
  assert page.evaluate("!window.subCalls.some(x=>x.command==='subtitle-chunk')"),page.evaluate('window.subCalls')
  print('SUBTITLE_EDIT_DUAL_EXPORT_REOPEN_OK',flush=True)
  b.close()
