import json,socket,sqlite3,subprocess,sys,tempfile,threading,time,urllib.request,urllib.error,os
B,PORT=sys.argv[1],18290
d=tempfile.mkdtemp(prefix='probe-',dir=sys.argv[2])
own=['--dir',d,'--migrationsDir',os.path.join(d,'migrations')]
subprocess.run([B,'superuser','upsert','admin@example.test','testpass1234',*own],check=True,stdout=subprocess.DEVNULL)
srv=subprocess.Popen([B,'serve','--http',f'127.0.0.1:{PORT}',*own],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
U=f'http://127.0.0.1:{PORT}'; op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def call(m,p,b=None,h={}):
    r=urllib.request.Request(U+p,method=m,data=None if b is None else json.dumps(b).encode(),headers={'Content-Type':'application/json',**h})
    try:
        with op.open(r,timeout=30) as x: return x.status,json.loads(x.read() or b'{}')
    except urllib.error.HTTPError as e: return e.code,json.loads(e.read() or b'{}')
try:
    for _ in range(100):
        try: call('GET','/api/health'); break
        except OSError: time.sleep(.1)
    tok=call('POST','/api/collections/_superusers/auth-with-password',{'identity':'admin@example.test','password':'testpass1234'})[1]['token']
    N=lambda n:{'name':n,'type':'number'}
    s,_=call('POST','/api/collections',{'name':'scores','type':'base','listRule':'','viewRule':'','createRule':'','updateRule':'@request.body.rev > rev','deleteRule':None,'fields':[{'name':'name','type':'text'},{'name':'day','type':'text'},N('stars'),N('levels'),N('tickets'),N('dayTickets'),N('rev')]},{'Authorization':tok})
    print('collection',s); assert s==200
    R='/api/collections/scores/records'; rec=lambda i,n:{'id':i,'name':n,'day':'2026-11-06','stars':0,'levels':0,'tickets':0,'dayTickets':0}
    a='a'*15
    print('GET missing',call('GET',f'{R}/{a}')[0]); s,b=call('POST',R,rec(a,'Ann')); print('POST new',s,'rev',b.get('rev'))
    print('POST same id',*call('POST',R,rec(a,'Lou'))); print('PATCH rev 1',call('PATCH',f'{R}/{a}',{'name':'Lou','rev':1})[0]); print('PATCH rev 1 again',call('PATCH',f'{R}/{a}',{'name':'Old','rev':1})[0])
    def raw(i,cut):
        p=json.dumps(rec(i,'Ann')).encode()
        c=socket.create_connection(('127.0.0.1',PORT)); c.sendall(f'POST {R} HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: {len(p)}\r\n\r\n'.encode()+p); time.sleep(cut); c.close()
    ok=0
    for k in range(20):
        i=f'late{k:011d}'; raw(i,0); time.sleep(.1); ok+=call('GET',f'{R}/{i}')[0]==200
    print(f'POST then hang up at once: record created {ok}/20')
    db=sqlite3.connect(os.path.join(d,'data.db'),isolation_level=None,timeout=5); db.execute('BEGIN IMMEDIATE')
    i='b'*15; t=threading.Thread(target=raw,args=(i,10)); t0=time.time(); t.start(); time.sleep(1)
    print('write lock held: GET while POST waits',call('GET',f'{R}/{i}')[0]); t.join(); print(f'client hung up at {time.time()-t0:.1f}s: GET',call('GET',f'{R}/{i}')[0])
    time.sleep(1.5); db.execute('ROLLBACK'); time.sleep(4); print(f'lock released, {time.time()-t0:.1f}s: GET',call('GET',f'{R}/{i}')[0])
finally: srv.kill()
