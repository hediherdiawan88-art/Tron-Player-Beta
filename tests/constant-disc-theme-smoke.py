"""Verify the disc never follows audio, even with reduced-motion, the theme message,
and migration away from removed modes. Only local synthetic test signal."""
import os,mimetypes,tempfile,wave,math,struct
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist'
out=Path(tempfile.mkdtemp(prefix='tron-disc-'))
wav=out/'signal.wav'
with wave.open(str(wav),'wb') as f:
 f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000)
 f.writeframes(b''.join(struct.pack('<h',int(1600*math.sin(2*math.pi*440*i/16000))) for i in range(16000*15)))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 for reduced in ['no-preference','reduce']:
  c=b.new_context(viewport={'width':933,'height':600},reduced_motion=reduced)
  c.add_init_script("""localStorage.setItem('tron_player_vis_v1',JSON.stringify('tunnel'));window.__commands=[];window.__host=new EventTarget();window.__host.postMessage=msg=>{window.__commands.push(msg);};window.chrome=window.chrome||{};Object.defineProperty(window.chrome,'webview',{value:window.__host});""")
  def route(r):
   path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
   if not path.is_file():path=root/'index.html'
   r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
  c.route('https://tronplayer.example/**',route);page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
  page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden')
  rotor=page.locator('.studio-disc-rotor');core=page.locator('.studio-disc-core')
  assert rotor.evaluate('(e)=>getComputedStyle(e).animationDuration')=='8s'
  assert rotor.evaluate('(e)=>getComputedStyle(e).animationIterationCount')=='infinite'
  def movement():
   a=rotor.evaluate('(e)=>getComputedStyle(e).transform');page.wait_for_timeout(500)
   return a!=rotor.evaluate('(e)=>getComputedStyle(e).transform')
  assert movement() and core.evaluate('(e)=>getComputedStyle(e).transform')=='none'
  page.locator('input[type=file]').first.set_input_files([str(wav)])
  page.wait_for_function("document.querySelector('audio').currentTime>.05")
  page.evaluate("document.querySelector('audio').pause()")
  assert movement()
  page.get_by_role('button',name='Hentikan putaran cakram').click()
  assert rotor.evaluate('(e)=>getComputedStyle(e).animationPlayState')=='paused'
  assert not movement()
  page.get_by_role('button',name='Putar cakram').click()
  assert movement()
  sel=page.get_by_role('combobox',name='Mode visualizer')
  assert sel.input_value()=='bars'
  assert sel.locator('option').evaluate_all('(es)=>es.map(e=>e.value)')==['bars','wave','radial','particles','spectrum-eq','ribbons','milkdrop']
  for theme in ['neon','midnight','aurora','pearl']:
   page.get_by_role('combobox',name='Tema player').select_option(theme)
   assert page.evaluate("window.__commands.filter(x=>x.command==='theme').at(-1).theme")==theme
  for width,height in [(780,490),(933,600),(1360,860)]:
   page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(120)
   v=page.evaluate("""()=>{let r=document.querySelector('.graph-canvas').getBoundingClientRect(),f=document.querySelector('footer').getBoundingClientRect();return [r.height,r.bottom,f.top,document.querySelector('main').scrollHeight,document.querySelector('main').clientHeight]}""")
   assert v[0]>22 and v[1]<=v[2]+1 and v[3]<=v[4]+3,(width,height,v)
  assert not errors,errors
  print('DISC_CONSTANT_THEME_BRIDGE_AND_FIT_OK',reduced,flush=True)
  c.close()
 b.close()
