"""UI integration, original synthetic tone and arbitrary test captions; no third-party audio."""
import os,math,wave,struct,mimetypes,tempfile
from pathlib import Path
from PIL import Image,ImageChops
from playwright.sync_api import sync_playwright
root=(Path(__file__).resolve().parents[1]/'dist').resolve()
out=Path(tempfile.mkdtemp(prefix='tron-neon-'))
wav=out/'test.wav'
with wave.open(str(wav),'wb') as f:
 f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000)
 f.writeframes(b''.join(struct.pack('<h',int((1000+12000*(.5+.5*math.sin(2*math.pi*.45*i/16000)))*math.sin(2*math.pi*440*i/16000))) for i in range(16000*90)))
lrc=out/'test.lrc';lrc.write_text('[00:02.00]Pendek\n[00:07.00]'+('Ini teks sangat panjang untuk pengujian tampilan stabil. '*6)+'\n[00:13.00]Lanjut')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/tmp/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 c=b.new_context(viewport={'width':1353,'height':802})
 c.add_init_script("""window.__host=new EventTarget();window.__host.postMessage=msg=>{if(['mini','tray','restore'].includes(msg.command))window.__host.dispatchEvent(new MessageEvent('message',{data:{type:'mini',active:msg.command!=='restore',tray:msg.command==='tray'}}));};window.chrome=window.chrome||{};Object.defineProperty(window.chrome,'webview',{value:window.__host});""")
 def route(r):
  path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
  if not path.is_file():path=root/'index.html'
  r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
 c.route('https://tronplayer.example/**',route)
 page=c.new_page();errors=[];logs=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda e:logs.append(e.text) if e.type=='error' else None)
 page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
 page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=15000)
 page.locator('input[type=file]').first.set_input_files([str(wav),str(lrc)])
 page.wait_for_function("document.querySelector('audio').currentTime>.1")
 rot=page.locator('.studio-disc-rotor');core=page.locator('.studio-disc-core')
 a=rot.evaluate('(e)=>getComputedStyle(e).transform');z=core.evaluate('(e)=>getComputedStyle(e).transform');page.wait_for_timeout(800)
 assert a!=rot.evaluate('(e)=>getComputedStyle(e).transform') and z==core.evaluate('(e)=>getComputedStyle(e).transform')=='none'
 print('OUTER_ROTATES_CENTER_FIXED',flush=True)
 page.evaluate("document.querySelector('audio').pause()");page.wait_for_timeout(1700)
 a=rot.evaluate('(e)=>getComputedStyle(e).transform');page.wait_for_timeout(500);assert a==rot.evaluate('(e)=>getComputedStyle(e).transform')
 page.evaluate("document.querySelector('audio').play()")
 for theme in ['pearl','neon','midnight','aurora']:
  page.get_by_role('combobox',name='Tema player').select_option(theme)
  assert page.locator('.pearl-app').get_attribute('data-theme')==theme
  page.wait_for_timeout(100)
  page.screenshot(path=str(out/(theme+'.png')))
  assert page.evaluate("!document.querySelector('audio').paused")
  for tab in ['Equalizer','Lirik','Mesin AI','Pemutar']:
   page.get_by_role('button',name=tab,exact=True).first.click();page.wait_for_timeout(80)
  print('THEME_OK',theme,flush=True)
 page.get_by_role('combobox',name='Tema player').select_option('neon')
 page.reload(wait_until='domcontentloaded');page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=15000)
 assert page.locator('.pearl-app').get_attribute('data-theme')=='neon'
 # Click transport after reload; persisted local media may not auto-play.
 page.get_by_role('button',name='Putar',exact=True).first.click()
 page.wait_for_function("!document.querySelector('audio').paused",timeout=10000)
 sel=page.get_by_role('combobox',name='Mode visualizer')
 assert len(sel.locator('option').all())==10
 for mode in ['bars','wave','radial','particles','spectrum-eq','tunnel','prism','ribbons','orbit']:
  sel.select_option(mode);page.wait_for_timeout(160);assert page.locator('.graph-canvas canvas').count()==1
 print('NINE_CANVAS_MODES_OK',flush=True)
 sel.select_option('milkdrop')
 page.wait_for_function("['ready','fallback'].includes(document.querySelector('.milkdrop-stage')?.dataset.renderer)",timeout=30000)
 status=page.locator('.milkdrop-stage').get_attribute('data-renderer');print('MILKDROP_RENDERER',status,flush=True)
 if status=='ready':
  preset=page.get_by_role('combobox',name='Preset MilkDrop')
  assert len(preset.locator('option').all())==5
  for i in range(5):
   preset.select_option(str(i));page.wait_for_timeout(2200)
   assert page.locator('.milkdrop-stage').get_attribute('data-renderer')=='ready'
   page.locator('.milkdrop-canvas').screenshot(path=str(out/f'milk-{i}.png'))
   pixels=Image.open(out/f'milk-{i}.png').convert('RGB')
   assert max(x[1] for x in pixels.getextrema())>65,(i,pixels.getextrema())
   assert len(pixels.resize((64,32)).getcolors(2048))>10
  prev=Image.open(out/'milk-0.png').convert('RGB');cur=Image.open(out/'milk-4.png').convert('RGB')
  assert ImageChops.difference(prev,cur).getbbox()
  print('FIVE_MILKDROP_PRESETS_RENDERED',flush=True)
 else:print('MILKDROP_FALLBACK',logs[-8:],flush=True)
 for width,height in [(933,600),(780,490),(1353,802)]:
  page.set_viewport_size({'width':width,'height':height});page.wait_for_timeout(150)
  val=page.evaluate("""()=>{const r=document.querySelector('.graph-canvas').getBoundingClientRect(),f=document.querySelector('footer').getBoundingClientRect(),m=document.querySelector('main');return [r.height,r.bottom,f.top,m.scrollHeight,m.clientHeight,document.documentElement.scrollWidth,innerWidth]}""")
  assert val[0]>22 and val[1]<=val[2]+1 and val[3]<=val[4]+3 and val[5]<=val[6]+3,(width,height,val)
  print('FIT',width,height,val,flush=True)
 assert not errors,errors
 print('SCREENSHOTS',out,'CONSOLE_ERRORS',logs[-8:],flush=True)
 b.close()
