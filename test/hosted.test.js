import test from 'node:test';
import assert from 'node:assert/strict';
import {createHosted,requestPolicy} from '../src/hosted.js';
import {createBrowser} from '../src/browser.js';

test('hosted policy applies to every hop and exhausts its request budget',()=>{
  const check = requestPolicy(), site = new URL('https://example.org');
  check(site,'GET');
  for (const url of ['http://example.org','https://example.org:8443','https://user@example.org'])
    assert.throws(()=>check(new URL(url),'GET'),/not allowed/);
  assert.throws(()=>check(site,'POST'),/not allowed/);
  for (let n=1;n<300;n++) check(site,'GET');
  assert.throws(()=>check(site,'GET'),/Session limit/);
});

test('hosted sessions have separate state and sealed scripts can be disabled',async t=>{
  const one = createHosted({classic:true}), two = createHosted();
  const web = one.services.web;
  const a = createBrowser(web), b = createBrowser(two.services.web);
  t.after(()=>{a.close();b.close();one.close();two.close();});
  assert.equal(web.encoding,'cp437');
  assert.equal(web.blocks,'half');
  assert.notEqual(web.net,two.services.web.net);
  await a.newTab('about:home');
  assert.equal(b.tabs.length,0);
  assert.equal(a.scripts,true);
  assert.equal(a.fast,false);
  await a.toggleScripts();
  assert.equal(a.scripts,false);
  for (const url of ['http://example.org','file:///tmp','gopher://example.org','https://127.0.0.1','https://[::1]'])
    await assert.rejects(web.net.load(url),/not allowed/);
  await assert.rejects(web.net.load('https://example.org',{method:'POST'}),/not allowed/);
});

test('no implicit article grant and no export of internal pages',async t=>{
  const {articleCopy} = await import('../src/article.js');
  const one = createHosted({transfer:()=>assert.fail()}), b = createBrowser(one.services.web);
  t.after(()=>{b.close();one.close();});
  assert.equal(one.services.web.offerArticle,undefined);
  await b.newTab('about:home');
  b.layout(80,25);
  assert.equal(articleCopy(b),undefined);
});

test('W10.9 display facts limit glyphs independently of network permission',t=>{
  for (const [encoding,color,blocks] of [['cp437',256,'half'],['utf8',16,'half'],['utf8','truecolor','quadrant']]) {
    const c=createHosted({display:{encoding,color,allowPrivate:true,pictures:true,allowFast:true}});
    t.after(()=>c.close());
    const web=c.services.web;
    assert.equal(web.encoding,encoding);
    assert.equal(web.blocks,blocks);
    assert.equal(web.allowFast,false);
    assert.equal(web.pictures,false);
    assert.equal(web.allowPrivate,undefined);
  }
});

test('hosted rendering hints can restrict motion and pointer without changing network rights',t=>{
  const a=createHosted({display:{pointer:false,maxFPS:1,reducedMotion:true,allowPrivate:true}})
  const b=createHosted({display:{maxFPS:-1}})
  t.after(()=>{a.close();b.close()})
  assert.equal(a.services.web.pointer,false)
  assert.equal(a.services.web.maxFPS,1)
  assert.equal(a.services.web.reducedMotion,true)
  assert.equal(a.services.web.allowPrivate,undefined)
  assert.equal(b.services.web.maxFPS,undefined)
  assert.equal(b.services.web.reducedMotion,false)
})

test('linked Carrier views stay inside the caller session and never fetch', async t=>{
  const {carrierStart} = await import('../src/navigation.js');
  assert.equal(carrierStart(undefined,'about:blank'),'about:blank');
  for (const classic of [true,false]) {
    for (const [path,view] of [
      ['/carrier','home'], ['/carrier/directory','home'], ['/carrier/help','help'],
      ['/carrier/history','history'], ['/carrier/bookmarks','bookmarks'],
      ['/carrier/bookmarks?remove=0','home'], ['/carrier/__proto__','home'],
      ['https://example.org','home'], [['/carrier/help'],'home']
    ]) {
      const entry=createHosted({classic,input:{destination:path}});
      const {web,destination}=entry.services;
      const browser=createBrowser({...web,net:{load:()=>assert.fail('Unexpected network request')}});
      t.after(()=>{browser.close();entry.close()});
      await browser.newTab(carrierStart(destination,'https://example.org'));
      assert.equal(browser.page.url,'about:'+view);
      assert.equal(browser.page.internal,true);
      assert.equal(web.offerArticle,undefined);
      assert.equal(browser.scripts,true);
    }
  }
});

test('hosted QuickJS shares time across tabs and blocks private requests',async t=>{
  const h=createHosted(), web=h.services.web, b=createBrowser(web);
  t.after(()=>{ b.close(); h.close(); });
  const credit=web.scriptLimits.credit;
  const load=web.net.load;
  let code="fetch('https://127.0.0.1/').catch(()=>document.title='blocked')";
  web.net.load=(address,options)=>new URL(address).hostname==='fixture.example'
    ? Promise.resolve({url:new URL(address),type:'text/html',status:200,headers:{},
        data:Buffer.from('<title>initial</title><script>'+code+'</script>')})
    : load(address,options);
  async function until(check) {
    const end=Date.now()+6000;
    while (!check() && Date.now()<end) await new Promise(r=>setTimeout(r,20));
    assert.ok(check(),JSON.stringify(b.page.console));
  }
  await b.newTab('https://fixture.example/');
  await until(()=>b.page.title==='blocked');
  assert.equal(b.page.run.kind,'sealed');
  assert.ok(Atomics.load(credit,0)<30000000);
  await b.toggleFast();
  assert.equal(b.fast,false);
  b.page.run.stop();
  Atomics.store(credit,0,300000);
  code='while(true){}';
  await b.newTab('https://fixture.example/loop');
  await until(()=>!b.page.run.alive);
  assert.ok(Atomics.load(credit,0)<=0);
  code="document.title='unexpected'";
  await b.newTab('https://fixture.example/next');
  assert.equal(b.page.run,undefined);
  const other=createHosted();
  t.after(()=>other.close());
  assert.equal(other.services.web.scriptLimits.credit[0],30000000);
});

test('hosted heap rejects allocations beyond its limit and browsing survives',async t=>{
  const h=createHosted(), web=h.services.web, b=createBrowser(web);
  t.after(()=>{ b.close(); h.close(); });
  web.net.load=async address=>({url:new URL(address),type:'text/html',status:200,headers:{},
    data:Buffer.from("<title>waiting</title><script>try{new ArrayBuffer(40*1024*1024);document.title='allocated'}catch{document.title='limited'}</script>")});
  await b.newTab('https://fixture.example/');
  const end=Date.now()+6000;
  while(b.page.title==='waiting' && Date.now()<end) await new Promise(r=>setTimeout(r,20));
  assert.equal(b.page.title,'limited');
  await b.newTab('about:home');
  assert.ok(b.page.internal);
});
