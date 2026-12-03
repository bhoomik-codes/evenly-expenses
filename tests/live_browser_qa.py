"""Two isolated browsers with a shared test ledger and a mocked Supabase socket.
Run against Vite or a deployed build via EVENLY_QA_URL. No real accounts or emails.
"""
import base64
import json
import os
from datetime import datetime, timezone
from time import time
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect

url = os.environ.get('EVENLY_QA_URL', 'http://127.0.0.1:4181/')
g, a, b = (str(uuid4()) for _ in range(3))
members = [{'id': a, 'name': 'Alice'}, {'id': b, 'name': 'Bob'}]
group = {'id': g, 'name': 'QA group', 'kind':'Trip', 'currency':'INR', 'owner': a}
entries, events, sockets, errors = [], [], [], []
topic = 'realtime:evenly-group:' + g

def token(user):
    encode = lambda data: base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip('=')
    return encode({'alg':'HS256','typ':'JWT'}) + '.' + encode({'sub':user, 'exp':int(time()) + 3600}) + '.test'

def http(route, person):
    path = route.request.url.split('?')[0]
    user = {'id':person['id'], 'aud':'authenticated', 'role':'authenticated',
            'email':person['name']+'@example.invalid', 'user_metadata':{'display_name':person['name']}}
    if '/auth/v1/token' in path:
        data = {'user':user, 'access_token':token(user['id']), 'refresh_token':'test', 'expires_in':3600}
    elif '/auth/v1/user' in path:
        data = user
    elif path.endswith('evenly_list_groups'):
        data = [{**group, 'member_count':2, 'balance':0}]
    elif path.endswith('evenly_group'):
        data = {**group, 'members':members, 'entries':entries}
    elif path.endswith('evenly_activity'):
        data = events
    elif path.endswith('evenly_save'):
        params = route.request.post_data_json
        entry = {k.removeprefix('entry_'):v for k,v in params.items() if k.startswith('entry_')}
        entry.update(id=str(uuid4()), creator=person['id'], entry_date=params['on_date'])
        entries.append(entry)
        events.insert(0, {'id':str(len(events)+1),'group_id':g,'group_name':group['name'],'actor_id':person['id'],'actor_name':person['name'],
                          'action':'expense_added','amount':entry['amount'],'currency':'INR','title':entry['title'],
                          'payer_name':person['name'],'created_at':datetime.now(timezone.utc).isoformat()})
        data = entry['id']
        for ws in sockets:
            ws.send(json.dumps([None,None,topic,'broadcast',{'event':'changed','type':'broadcast','payload':{}}]))
    else:
        raise AssertionError('Unexpected mocked request: ' + path)
    route.fulfill(json=data)

def socket(ws):
    def received(raw):
        join_ref, ref, dest, event, payload = json.loads(raw)
        if event == 'phx_join':
            assert dest == topic and payload['config']['private'] is True
            assert payload['access_token'].count('.') == 2
            sockets.append(ws)
        if event in ('phx_join','phx_leave','heartbeat'):
            ws.send(json.dumps([join_ref,ref,dest,'phx_reply',{'status':'ok','response':{}}]))
    ws.on_message(received)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
    def enter(person, width):
        context = browser.new_context(viewport={'width':width, 'height':800})
        context.route('**/*.supabase.co/**', lambda route: http(route,person))
        context.route_web_socket('wss://**/realtime/v1/websocket*', socket)
        page = context.new_page()
        page.on('pageerror',lambda error: errors.append(str(error)))
        page.goto(url,wait_until='domcontentloaded')
        page.locator('[data-start="signin"]').first.click()
        page.locator('[name=email]').fill(person['name']+'@example.invalid')
        page.locator('[name=password]').fill('not-a-real-password')
        page.locator('#overlay button[type="submit"]').click()
        page.locator('.group-tile').click()
        expect(page.get_by_role('heading',name='QA group.')).to_be_visible()
        return page
    alice = enter(members[0], 1180)
    bob = enter(members[1], 390)
    assert len(sockets)==2
    bob.locator('#search').fill('Train')
    bob.evaluate('window.searchRef = document.querySelector("#search"); window.shellRef = document.querySelector(".app-shell")')
    alice.locator('#add-expense').click()
    alice.locator('[name=title]').fill('Train tickets')
    alice.locator('[name=amount]').fill('120')
    alice.get_by_role('button',name='Save expense').click()
    expect(bob.locator('#own-balance')).to_contain_text('60',timeout=4500)
    expect(bob.locator('#own-balance')).to_contain_text('You owe')
    expect(bob.locator('#group-spending')).to_contain_text('120')
    expect(bob.locator('#activity-rows')).to_contain_text('Train tickets')
    assert bob.evaluate('document.activeElement === searchRef && searchRef.value === "Train" && shellRef === document.querySelector(".app-shell")')
    bob.locator('[data-tab=Activity]').click()
    expect(bob.locator('#history-rows')).to_contain_text('Alice added an expense')
    bob.locator('#mobile-menu').click()
    bob.locator('#workspace-activity').click()
    expect(bob.locator('#history-rows')).to_contain_text('QA group')
    alice.locator('#add-expense').click()
    alice.locator('[name=title]').fill('Boarding snacks')
    alice.locator('[name=amount]').fill('50')
    alice.get_by_role('button',name='Save expense').click()
    expect(bob.locator('#history-rows')).to_contain_text('Boarding snacks',timeout=4500)
    assert bob.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors, errors
    print('Two-browser test passed: private socket, live expense/balance without navigation, search focus preserved, group and workspace history, mobile layout.')
