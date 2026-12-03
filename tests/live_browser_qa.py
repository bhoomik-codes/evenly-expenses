"""Two isolated browsers with a shared test ledger and a mocked Supabase socket.
Run against Vite or a deployed build via EVENLY_QA_URL. No real accounts or emails.
"""
import base64
import json
import os
from pathlib import Path
from datetime import datetime, timezone, timedelta
from time import time
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect

url = os.environ.get('EVENLY_QA_URL', 'http://127.0.0.1:4181/')
g, a, b, invite = (str(uuid4()) for _ in range(4))
joined = {a}
members = [{'id': a, 'name': 'Alice'}, {'id': b, 'name': 'Bob'}]
group = {'id': g, 'name': 'QA group', 'kind':'Trip', 'currency':'INR', 'owner': a}
entries, events, sockets, errors = [], [], [], []
topic = 'realtime:evenly-group:' + g
profiles, payments, removed = {}, [], {}
revoke_count = 0
archived, group_gone = set(), False
readers, typing, cleared, hidden = {}, {}, {}, {}
messages, files = [], {}
tiny_png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=')

def token(user):
    encode = lambda data: base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip('=')
    return encode({'alg':'HS256','typ':'JWT'}) + '.' + encode({'sub':user, 'exp':int(time()) + 3600}) + '.test'

def broadcast(event='changed'):
    for ws in sockets:
        ws.send(json.dumps([None,None,topic,'broadcast',{'event':event,'type':'broadcast','payload':{}}]))

def http(route, person):
    global revoke_count, group_gone
    path = route.request.url.split('?')[0]
    user = {'id':person['id'], 'aud':'authenticated', 'role':'authenticated',
            'email':person['name']+'@example.invalid', 'user_metadata':{'display_name':person['name']}}
    if '/auth/v1/token' in path:
        data = {'user':user, 'access_token':token(user['id']), 'refresh_token':'test', 'expires_in':3600}
    elif '/auth/v1/user' in path:
        data = user
    elif path.endswith('evenly_list_groups'):
        data = [{**group, 'member_count':len(joined), 'balance':0,'archived':person['id'] in archived}] if person['id'] in joined and not group_gone else []
    elif path.endswith('evenly_group'):
        if group_gone or person['id'] not in joined:
            route.fulfill(status=403,json={'code':'42501','message':'Group unavailable'}); return
        data = {**group, 'members':[m for m in members if m['id'] in joined], 'entries':entries}
    elif path.endswith('evenly_set_group_archive'):
        want = route.request.post_data_json['archived']
        if want: archived.add(person['id'])
        else: archived.discard(person['id'])
        data = want
    elif path.endswith('evenly_delete_group'):
        assert person['id'] == a and route.request.post_data_json['confirm_name'] == group['name']
        group_gone = True
        data = True
        broadcast()
    elif path.endswith('evenly_invite'):
        assert person['id'] == a and route.request.post_data_json['group_id'] == g
        data = invite
    elif path.endswith('evenly_revoke_invite'):
        assert person['id'] == a
        revoke_count += 1
        data = True
    elif path.endswith('evenly_remove'):
        key = route.request.post_data_json['entry_id']
        entry = next(e for e in entries if e['id'] == key)
        entries.remove(entry)
        removed[key] = entry
        data = None
        broadcast()
    elif path.endswith('evenly_restore'):
        key = route.request.post_data_json['entry_id']
        entries.append(removed.pop(key))
        data = key
        broadcast()
    elif path.endswith('evenly_upi_profile'):
        data = profiles.get(person['id'], {'upi_id':None,'share_upi':False})
    elif path.endswith('evenly_save_group_upi_profile'):
        profiles[person['id']] = route.request.post_data_json
        data = profiles[person['id']]
    elif path.endswith('evenly_member_payment_profile'):
        target = route.request.post_data_json['member_id']
        record = profiles.get(target,{})
        data = {'display_name':next(m['name'] for m in members if m['id']==target),
                'upi_id':record.get('upi_id') if target==person['id'] or record.get('share_upi') else None}
    elif path.endswith('evenly_expense_payment'):
        entry = next(e for e in entries if e['id'] == route.request.post_data_json['entry_id'])
        data = {'id':str(uuid4()),'group_id':g,'entry_id':entry['id'],'title':entry['title'],'amount':entry['shares'][b],
           'payer_id':b,'payer_name':'Bob','recipient_id':a,'recipient_name':'Alice','upi_id':profiles.get(a,{}).get('upi_id'),'status':'ready'}
        payments.append(data)
        broadcast()
    elif path.endswith('evenly_group_payments'):
        data = payments
    elif path.endswith('evenly_update_payment'):
        body = route.request.post_data_json
        data = next(p for p in payments if p['id'] == body['payment_id'])
        if body['action'] == 'sent':
            assert person['id']==b and data['status']=='ready'
            data['status']='sent'
        elif body['action'] == 'confirm':
            assert person['id']==a and data['status']=='sent'
            data['status']='confirmed'
            entries.append({'id':str(uuid4()),'title':'Payment recorded','kind':'settlement','category':'Settlement','amount':data['amount'],
                            'payer':b,'recipient':a,'shares':{},'creator':a,'note':'','entry_date':'2026-12-03'})
        else:
            raise AssertionError('unexpected state update')
        broadcast()
    elif path.endswith('evenly_join'):
        assert route.request.post_data_json['invite_code'] == invite
        joined.add(person['id'])
        broadcast()
        data = g
    elif path.endswith('evenly_chat_list'):
        data = [m for m in messages if m['id'] not in hidden.get(person['id'],set()) and
                m['created_at']>cleared.get(person['id'],'')]
    elif path.endswith('evenly_chat_unread'):
        count = sum(m['author_id']!=person['id'] and not m.get('deleted_for_everyone')
                    and m['id'] not in hidden.get(person['id'],set())
                    and m['created_at']>max(cleared.get(person['id'],''),readers.get(person['id'],{}).get('message_at','')) for m in messages)
        data = [{'group_id':g,'count':count}] if count and not group_gone else []
    elif path.endswith('evenly_chat_state'):
        data = {'readers':list(readers.values()),'typing':list(typing.values())}
    elif path.endswith('evenly_chat_mark_read'):
        target = next(m for m in messages if m['id']==route.request.post_data_json['message_id'])
        prev=readers.get(person['id'],{})
        if prev.get('message_at','')<target['created_at']:
            readers[person['id']]={'user_id':person['id'],'name':person['name'],'message_id':target['id'],'message_at':target['created_at'],
                             'read_at':datetime.now(timezone.utc).isoformat()}
            broadcast('chat_read_changed')
        data=True
    elif path.endswith('evenly_chat_typing'):
        if route.request.post_data_json['typing']:
            typing[person['id']]={'user_id':person['id'],'name':person['name'],'expires_at':(datetime.now(timezone.utc)+timedelta(seconds=8)).isoformat()}
        else:
            typing.pop(person['id'],None)
        data=True
        broadcast('chat_state_changed')
    elif path.endswith('evenly_chat_delete'):
        req=route.request.post_data_json
        target = next(m for m in messages if m['id']==req['message_id'])
        if req['for_everyone']:
            assert person['id']==target['author_id']
            target.update(deleted_for_everyone=True,body='',attachment=None,expense_title=None)
            broadcast('chat_changed')
        else:
            hidden.setdefault(person['id'],set()).add(target['id'])
        data=True
    elif path.endswith('evenly_chat_clear'):
        cleared[person['id']]=max(m['created_at'] for m in messages)
        data=True
    elif path.endswith('evenly_chat_reserve'):
        req = route.request.post_data_json
        fid = req['file_id']
        data = g + '/' + fid + '.png'
        files[fid] = {'path':data, 'name':req['file_name'], 'type':req['media_type']}
    elif path.endswith('evenly_chat_send'):
        req = route.request.post_data_json
        exp = next((e for e in entries if e['id']==req.get('expense_id')), None)
        data = req['message_id']
        messages.append({'id':data, 'body':req['message_body'], 'author_id':person['id'], 'author_name':person['name'],
                        'expense_title':exp['title'] if exp else None, 'attachment':files.get(req.get('file_id')),
                        'created_at':datetime.now(timezone.utc).isoformat()})
        broadcast('chat_changed')
    elif '/storage/v1/object/' in path:
        if route.request.method == 'POST':
            route.fulfill(json={'Key':path.split('/object/',1)[1]})
        else:
            route.fulfill(body=tiny_png, content_type='image/png')
        return
    elif path.endswith('evenly_activity'):
        data = events
    elif path.endswith('evenly_save_offline') or path.endswith('evenly_save'):
        params = route.request.post_data_json
        entry = {k.removeprefix('entry_'):v for k,v in params.items() if k.startswith('entry_')}
        entry.update(id=str(uuid4()), creator=person['id'], entry_date=params['on_date'])
        entries.append(entry)
        events.insert(0, {'id':str(len(events)+1),'group_id':g,'group_name':group['name'],'actor_id':person['id'],'actor_name':person['name'],
                          'action':'expense_added','amount':entry['amount'],'currency':'INR','title':entry['title'],
                          'payer_name':person['name'],'created_at':datetime.now(timezone.utc).isoformat()})
        data = entry['id']
        broadcast()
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
    decoder = Path(os.environ.get('JSQR_PATH', 'node_modules/jsqr/dist/jsQR.js'))
    def enter(person, width, scanned_url=None):
        context = browser.new_context(viewport={'width':width, 'height':800})
        context.route('**/*.supabase.co/**', lambda route: http(route,person))
        context.route_web_socket('wss://**/realtime/v1/websocket*', socket)
        context.add_init_script(path=decoder)
        page = context.new_page()
        page.on('pageerror',lambda error: errors.append(str(error)))
        page.on('console',lambda event: errors.append(event.text) if 'Content Security Policy directive' in event.text else None)
        page.goto(scanned_url or url,wait_until='domcontentloaded')
        if not scanned_url:
            page.locator('[data-start="signin"]').first.click()
        page.locator('[name=email]').fill(person['name']+'@example.invalid')
        page.locator('[name=password]').fill('not-a-real-password')
        page.locator('#overlay button[type="submit"]').click()
        if scanned_url:
            expect(page.locator('#overlay input[name=code]')).to_have_value(invite)
            page.locator('#overlay button[type="submit"]').click()
        else:
            page.locator('.group-tile').click()
        expect(page.get_by_role('heading',name='QA group.')).to_be_visible()
        return page
    alice = enter(members[0], 1180)
    alice.locator('#invite').click()
    alice.get_by_role('button',name='Generate QR & link').click()
    expect(alice.locator('#invite-qr')).to_be_visible()
    scanned_url = alice.locator('#invite-qr').evaluate("""canvas=>{
        const frame = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
        return window.jsQR(frame.data,frame.width,frame.height).data;
    }""")
    assert scanned_url == alice.locator('#invite-url').input_value() == url + '?join=' + invite
    with alice.expect_download() as actual:
        alice.locator('#save-qr').click()
    assert actual.value.suggested_filename == 'evenly-group-invite.png'
    assert Path(actual.value.path()).read_bytes().startswith(bytes.fromhex('89504e470d0a1a0a'))
    alice.get_by_role('button',name='Done').click()
    bob = enter(members[1], 390, scanned_url)
    assert b in joined
    assert len(sockets)==2
    expect(alice.locator('#group-meta')).to_contain_text('2 members')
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
    bob.locator('#mobile-activity').click()
    expect(bob.locator('#history-rows')).to_contain_text('QA group')
    alice.locator('#add-expense').click()
    alice.locator('[name=title]').fill('Boarding snacks')
    alice.locator('[name=amount]').fill('50')
    alice.get_by_role('button',name='Save expense').click()
    expect(bob.locator('#history-rows')).to_contain_text('Boarding snacks',timeout=4500)
    assert bob.evaluate('document.documentElement.scrollWidth <= innerWidth')
    bob.locator('#mobile-overview').click()
    bob.locator('.group-tile').click()
    expect(bob.get_by_role('heading',name='QA group.')).to_be_visible()
    bob.context.set_offline(True)
    expect(bob.locator('#connection-status')).to_be_visible()
    bob.locator('#mobile-overview').click()
    bob.locator('.group-tile').click()
    expect(bob.locator('#group-spending')).to_contain_text('170')
    # Drafts saved offline are labelled pending, not included in shared totals.
    bob.locator('#mobile-add').click()
    bob.locator('[name=title]').fill('Offline draft')
    bob.locator('[name=amount]').fill('25')
    bob.get_by_role('button',name='Save expense').click()
    expect(bob.locator('#queued-expenses')).to_contain_text('Offline draft')
    expect(bob.locator('#group-spending')).to_contain_text('170')
    assert len(entries)==2
    bob.context.set_offline(False)
    expect(bob.locator('#activity-rows')).to_contain_text('Offline draft')
    expect(bob.locator('#queued-expenses')).to_be_empty()
    assert len(entries)==3

    alice.locator('#invite').click()
    alice.locator('#revoke-invite').click()
    alice.get_by_role('button',name='Revoke invite',exact=True).click()
    expect(alice.locator('#toast')).to_contain_text('Invite revoked')
    assert revoke_count==1

    alice.get_by_role('button',name='Boarding snacks',exact=False).click()
    alice.get_by_role('button',name='Remove expense',exact=True).click()
    alice.locator('#overlay').get_by_role('button',name='Remove',exact=True).click()
    expect(alice.locator('#activity-rows')).not_to_contain_text('Boarding snacks')
    alice.get_by_role('button',name='Undo removal').click()
    alice.get_by_role('button',name='Restore expense').click()
    expect(alice.locator('#activity-rows')).to_contain_text('Boarding snacks')

    alice.locator('#upi-profile').click()
    alice.locator('[name=upi]').fill('alice@samplebank')
    alice.locator('[name=share_upi]').check()
    alice.get_by_role('button',name='Save UPI ID').click()
    expect(alice.locator('#toast')).to_contain_text('UPI ID saved')
    bob.locator('[data-tab=Members]').click()
    bob.locator('[data-member-profile="'+a+'"]').click()
    expect(bob.locator('#upi-qr')).to_be_visible()
    assert 'am=' not in bob.locator('#overlay a[href^="upi:"]').get_attribute('href')
    bob.get_by_role('button',name='Done').click()
    bob.locator('[data-tab=Expenses]').click()
    bob.get_by_role('button',name='Train tickets',exact=False).click()
    bob.get_by_role('button',name='Pay your share via UPI').click()
    expect(bob.locator('#upi-qr')).to_be_visible()
    payment_uri=bob.locator('#upi-qr').evaluate("""canvas=>{
        const frame = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
        return window.jsQR(frame.data,frame.width,frame.height).data;
    }""")
    assert payment_uri.startswith('upi://pay?') and 'am=60.00' in payment_uri and 'alice%40samplebank' in payment_uri
    bob.get_by_role('button',name='I sent this payment').click()
    expect(bob.locator('#payment-items')).to_contain_text('awaiting confirmation')
    assert all(e['kind']!='settlement' for e in entries)
    alice.locator('[data-tab=Payments]').click()
    alice.get_by_role('button',name='Confirm received').click()
    alice.locator('#overlay').get_by_role('button',name='Confirm received').click()
    expect(bob.locator('#payment-items')).to_contain_text('Confirmed by recipient')
    assert len([e for e in entries if e['kind']=='settlement'])==1
    bob.get_by_role('button',name='Post to group chat').click()
    expect(bob.locator('#toast')).to_contain_text('posted')
    expect(alice.locator('[data-tab=Chat] .chat-badge')).to_have_text('1')
    bob.locator('[data-tab=Chat]').click()
    alice.locator('[data-tab=Chat]').click()
    expect(alice.get_by_role('link',name='View payment',exact=False)).to_be_visible()
    expect(bob.locator('.chat-route')).to_be_visible()
    expect(bob.locator('.app-shell')).to_have_count(0)
    bob.locator('.chat-input').fill('Train payment received? ')
    expect(alice.locator('.chat-typing-copy')).to_have_text('Bob is typing')
    bob.get_by_role('button',name='Add emoji').click()
    bob.get_by_role('button',name='🧾',exact=True).click()
    bob.locator('.chat-file').set_input_files({'name':'receipt.png','mimeType':'image/png','buffer':tiny_png})
    bob.get_by_role('button',name='Send',exact=True).click()
    expect(alice.locator('.chat-feed')).to_contain_text('Train payment received? 🧾')
    alice.get_by_role('button',name='View photo').click()
    expect(alice.locator('img.chat-photo')).to_be_visible()
    receipt = bob.locator('.chat-row').filter(has_text='Train payment received?')
    expect(receipt.get_by_role('button',name='Seen by everyone',exact=False)).to_be_visible()
    # Sender withdraws the photo and message; the recipient keeps only a tombstone.
    receipt.locator('.chat-message-menu').click()
    receipt.get_by_role('button',name='Delete for everyone').click()
    bob.locator('.chat-dialog').get_by_role('button',name='Delete for everyone').click()
    expect(alice.locator('.chat-feed')).to_contain_text('This message was deleted')
    expect(alice.locator('img.chat-photo')).to_have_count(0)

    # Hide a received message in Bob’s view only.
    alice.locator('.chat-input').fill('This is still visible to me')
    alice.get_by_role('button',name='Send',exact=True).click()
    private = bob.locator('.chat-row').filter(has_text='This is still visible to me')
    private.locator('.chat-message-menu').click()
    private.get_by_role('button',name='Delete for me').click()
    confirm=bob.locator('.chat-dialog')
    if confirm.is_visible(): confirm.get_by_role('button',name='Delete for me').click()
    expect(bob.locator('.chat-feed')).not_to_contain_text('This is still visible to me')
    expect(alice.locator('.chat-feed')).to_contain_text('This is still visible to me')
    bob.get_by_role('button',name='Chat options').click()
    bob.get_by_role('button',name='Clear chat for me').click()
    bob.locator('.chat-dialog').get_by_role('button',name='Clear chat for me').click()
    expect(bob.locator('.chat-feed')).not_to_contain_text('This message was deleted')
    expect(alice.locator('.chat-feed')).to_contain_text('This message was deleted')
    alice.locator('.chat-input').fill('New after clear')
    alice.get_by_role('button',name='Send',exact=True).click()
    expect(bob.locator('.chat-feed')).to_contain_text('New after clear')

    # Full-screen Back returns to group; archive only affects the current user.
    bob.get_by_role('button',name='Back to group').click()
    bob.get_by_role('button',name='Group settings').click()
    expect(bob.locator('#delete-group')).to_have_count(0)
    bob.get_by_role('button',name='Archive for me').click()
    expect(bob.locator('.group-tile')).to_have_count(0)
    bob.get_by_role('button',name='Archived',exact=True).click()
    expect(bob.locator('.group-tile')).to_have_count(1)
    bob.locator('.group-tile').click()
    bob.get_by_role('button',name='Group settings').click()
    bob.get_by_role('button',name='Unarchive for me').click()
    expect(bob.locator('.group-tile')).to_have_count(1)
    bob.locator('.group-tile').click()
    bob.locator('[data-tab=Chat]').click()
    expect(bob.locator('.chat-route')).to_be_visible()
    alice.get_by_role('button',name='Back to group').click()
    alice.get_by_role('button',name='Group settings').click()
    alice.get_by_role('button',name='Delete group for everyone').click()
    alice.locator('[name=confirm]').fill(group['name'])
    alice.get_by_role('button',name='Delete group',exact=True).click()
    expect(alice.locator('.group-tile')).to_have_count(0)
    expect(bob.locator('.chat-route')).to_have_count(0)
    expect(bob.locator('#toast')).to_contain_text('no longer available')
    assert not errors, errors
    print('Two-browser verification: QR join, offline sync, invite revoke, UPI profiles and confirmation, undo, full-screen chat, unread, typing, read receipts, photos, per-user deletes, unsend, personal clear, archive, and owner deletion.')
