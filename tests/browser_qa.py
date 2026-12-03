import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
out=Path('/tmp/evenly-tour')
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=['--no-sandbox','--no-zygote','--disable-dev-shm-usage'])
  screen=browser.new_context(viewport={'width':1184,'height':684}, reduced_motion='reduce', accept_downloads=True)
  page=screen.new_page()
  errs=[]
  page.on('pageerror',lambda err: errs.append(str(err)))
  def load(q=''):
    page.goto('http://127.0.0.1:4181/'+q,wait_until='networkidle')
  def screenshot(i,text):
    page.evaluate("""([line,num])=>{document.querySelector('#tour-caption')?.remove();const el=document.createElement('div');el.id='tour-caption'; Object.assign(el.style,{position:'fixed',left:'24px',bottom:'18px',zIndex:'100',padding:'10px 16px',background:'#224d39',color:'#fffef0',border:'1px solid #bfd597',borderRadius:'8px',boxShadow:'0 12px 30px #132c2580',font:'600 19px system-ui',pointerEvents:'none'});const mark=document.createElement('span');mark.textContent=num+' / ';mark.style.color='#e6f18c';el.append(mark,document.createTextNode(line));document.body.append(el);}""", [text,str(i).zfill(2)])
    page.screenshot(path=str(out / f'{i}.png'), animations='disabled')
    page.evaluate("document.querySelector('#tour-caption')?.remove()")
  load()
  expect(page.locator('.landing')).to_be_visible()
  expect(page.get_by_role('button',name='Get started free')).to_be_visible()
  page.get_by_role('button',name='Get started free').click()
  expect(page.get_by_role('heading',name='Create free account')).to_be_visible()
  page.get_by_role('button',name='Close').click()
  screenshot(1,'Try the calculator before creating an account.')
  page.locator('[data-full-demo]').click()
  expect(page.get_by_role('heading',name='Goa weekend.')).to_be_visible()
  screenshot(2,'Open a group to see what everyone paid.')
  page.locator('#add-expense').click()
  page.locator('input[name=title]').fill('Beach breakfast')
  page.locator('input[name=amount]').fill('950.01')
  expect(page.locator('#split-summary')).to_contain_text('4 people selected')
  screenshot(3,'Add an expense and choose who shares it.')
  page.get_by_role('button',name='Save expense').click()
  expect(page.locator('.entry-list')).to_contain_text('Beach breakfast')
  page.locator('#search').fill('taxi')
  expect(page.locator('.entry')).to_have_count(1)
  page.locator('#search').fill('')
  page.get_by_role('button',name='Balances',exact=True).click()
  expect(page.get_by_role('heading',name='Suggested payments')).to_be_visible()
  screenshot(4,'See who owes whom, with fewer transfers.')
  page.locator('[data-settle]').first.click()
  expect(page.get_by_role('heading',name='Record payment')).to_be_visible()
  screenshot(5,'Log a payment after it happens.')
  page.get_by_role('button',name='Record payment',exact=True).last.click()
  expect(page.locator('.entry-list')).to_contain_text('Payment recorded')
  with page.expect_download() as d:
    page.locator('#export').click()
  csv=Path(d.value.path()).read_text()
  assert 'Beach breakfast' in csv and '950.01' in csv
  page.locator('#back').click()
  page.locator('#new-group').click()
  page.locator('input[name=title]').fill('Weekend flat')
  page.locator('#overlay').get_by_role('button',name='Create group',exact=True).click()
  expect(page.get_by_role('heading',name='Weekend flat.')).to_be_visible()
  assert not errs, errs
  for width in [320,390,768,1440]:
    q=browser.new_page(viewport={'width':width,'height':780},reduced_motion='reduce')
    q.goto('http://127.0.0.1:4181/?demo=1')
    expect(q.get_by_role('heading',name='Goa weekend.')).to_be_visible()
    assert q.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
    q.locator('#add-expense').click()
    assert q.locator('#overlay').bounding_box()['width']<=width
    if width==390:
      q.screenshot(path=str(out/'mobile.png'))
    q.close()
  print('App browser tests passed: auth entry, demo add expense, search, balances, settle, CSV, group, and four viewport widths.')
