import os,math,wave,struct,mimetypes,json,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
root=(Path(__file__).resolve().parents[1]/'dist').resolve();out=Path(tempfile.mkdtemp(prefix='tron-inline-test-'))
wav=out/'test.wav'
with wave.open(str(wav),'wb') as f:
 f.setnchannels(1);f.setsampwidth(2);f.setframerate(16000);f.writeframes(b''.join(struct.pack('<h',int(900*math.sin(2*math.pi*440*i/16000))) for i in range(16000*10)))
lrc=out/'test.lrc';lrc.write_text('[ti:Uji]\n[00:02.00]<00:02.00>Uji baris awal\n[00:05.00]Uji baris kedua\n[00:08.00]Uji penutup')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('TRON_TEST_CHROME','/usr/bin/chromium'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 c=b.new_context(viewport={'width':933,'height':600})
 def route(r):
  path=root/r.request.url.split('tronplayer.example/',1)[-1].split('?')[0]
  if not path.is_file():path=root/'index.html'
  r.fulfill(path=str(path),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
 c.route('https://tronplayer.example/**',route)
 page=c.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e,flush=True))
 page.goto('https://tronplayer.example/index.html',wait_until='domcontentloaded')
 print("PAGE_OPEN",flush=True)
 page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=60000)
 page.get_by_text('Playlist tersimpan otomatis',exact=True).wait_for(state='attached')
 page.locator('input[type=file]').first.set_input_files([str(wav),str(lrc)])
 page.wait_for_function("document.querySelector('audio').currentTime>0.05")
 page.evaluate("document.querySelector('audio').pause();document.querySelector('audio').currentTime=0")
 page.get_by_role('button',name='Lirik',exact=True).first.click()
 main=page.locator('main')
 def row(text):return main.locator('button').filter(has_text=text).first
 def saved():return page.evaluate("JSON.parse(localStorage.getItem('tron_playlist_v2')).tracks.find(t=>t.title==='test')?.lrcText")
 row('Uji baris awal').dblclick()
 inp=main.get_by_role('textbox',name='Edit baris lirik 1',exact=True)
 inp.wait_for();page.wait_for_timeout(550)
 assert page.evaluate("document.querySelector('audio').currentTime")<0.5
 inp.fill('Uji baris diperbaiki');main.locator('h2').click()
 row('Uji baris diperbaiki').wait_for()
 expected='[ti:Uji]\n[00:02.00]Uji baris diperbaiki\n[00:05.00]Uji baris kedua\n[00:08.00]Uji penutup'
 assert saved()==expected,(saved(),expected)
 print('DOUBLE_CLICK_BLUR_TIMESTAMP_OK',flush=True)
 row('Uji baris kedua').dblclick()
 inp=main.get_by_role('textbox',name='Edit baris lirik 2',exact=True);inp.fill('Uji kedua revisi');inp.press('Enter')
 row('Uji kedua revisi').wait_for();assert '[00:05.00]Uji kedua revisi' in saved()
 row('Uji penutup').dblclick();inp=main.get_by_role('textbox',name='Edit baris lirik 3',exact=True);inp.fill('Tidak disimpan');inp.press('Escape')
 row('Uji penutup').wait_for();assert 'Tidak disimpan' not in saved()
 print('ENTER_ESCAPE_OK',flush=True)
 page.set_viewport_size({'width':1360,'height':860});page.locator('aside').get_by_role('button',name='Lirik',exact=True).click()
 aside=page.locator('aside');aside.get_by_role('button',name='Uji penutup',exact=True).dblclick()
 inp=aside.get_by_role('textbox',name='Edit baris lirik 3',exact=True);inp.fill('Uji penutup revisi');aside.get_by_text('Lirik Real-Time').click()
 aside.get_by_role('button',name='Uji penutup revisi',exact=True).wait_for()
 assert '[00:08.00]Uji penutup revisi' in saved()
 print('SIDEBAR_AUTOSAVE_OK',flush=True)
 page.set_viewport_size({'width':933,'height':600})
 main.get_by_role('button',name='Edit Lirik',exact=True).click()
 top=main.get_by_role('button',name='Simpan Lirik',exact=True);top.wait_for()
 box=top.bounding_box();footer=page.locator('footer').bounding_box()
 assert box and footer and box['y']+box['height']<=footer['y'],(box,footer)
 editor=main.get_by_role('textbox',name='Editor lirik lengkap',exact=True);editor.fill(saved()+'\n[00:09.00]Uji ekstra');editor.press('Control+s')
 row('Uji ekstra').wait_for();assert 'Uji ekstra' in saved()
 print('VISIBLE_SAVE_AND_CTRL_S_OK',flush=True)
 page.reload(wait_until='domcontentloaded');page.get_by_role('status',name='Memuat Tron Player').wait_for(state='hidden',timeout=60000)
 page.get_by_role('button',name='Lirik',exact=True).first.click()
 row('Uji baris diperbaiki').wait_for();assert 'Uji penutup revisi' in saved() and 'Uji ekstra' in saved()
 print('REOPEN_PERSIST_OK',flush=True)
 b.close()
