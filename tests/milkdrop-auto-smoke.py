"""Check real WebGL2 preset cycling and continuous local test audio playback."""
import os,mimetypes,math,struct,wave,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist'
out=Path(tempfile.mkdtemp(prefix='tron-auto-'))
wav=out/'Neon test signal.wav'
with wave.open(str(wav),'wb') as f:
 f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000)
 f.writeframes(b''.join(struct.pack('<h',int(6000*math.sin(2*math.pi*440*i/16000))) for i in range(16000*70)))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 c=b.new_context(viewport={'width':1200,'height':760})
 def route(r):
  path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
  if not path.is_file():path=root/'index.html'
  r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
 c.route('https://tronplayer.example/**',route);page=c.new_page();errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
 page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden')
 page.locator('input[type=file]').first.set_input_files([str(wav)])
 page.wait_for_function("document.querySelector('audio').currentTime>.05")
 page.get_by_role('combobox',name='Tema player').select_option('neon')
 page.get_by_role('combobox',name='Mode visualizer').select_option('milkdrop')
 page.wait_for_function("document.querySelector('.milkdrop-stage')?.dataset.renderer==='ready'",timeout=30000)
 preset=page.get_by_role('combobox',name='Preset MilkDrop')
 before=preset.input_value();print('AUTO_START',before,flush=True)
 page.wait_for_timeout(1000)
 page.screenshot(path=str(out/'neon-live.png'))
 page.wait_for_function("(v)=>document.querySelector('[aria-label=\"Preset MilkDrop\"]').value!==v",arg=before,timeout=45000)
 print('AUTO_SWITCH',before,preset.input_value(),flush=True)
 assert page.evaluate("!document.querySelector('audio').paused")
 page.get_by_role('button',name='Ganti preset otomatis').click()
 assert page.get_by_role('button',name='Ganti preset otomatis').get_attribute('aria-pressed')=='false'
 page.get_by_role('combobox',name='Mode visualizer').select_option('bars')
 page.get_by_role('combobox',name='Mode visualizer').select_option('milkdrop')
 page.wait_for_function("document.querySelector('.milkdrop-stage')?.dataset.renderer==='ready'",timeout=30000)
 assert page.evaluate("!document.querySelector('audio').paused")
 print('REENABLE_OK',out,errors,flush=True)
 assert not errors
 b.close()
