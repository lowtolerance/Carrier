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

test('hosted sessions have separate state and scripts stay off',async t=>{
  const one = createHosted({classic:true}), two = createHosted();
  const web = one.services.web;
  const a = createBrowser(web), b = createBrowser(two.services.web);
  t.after(()=>{a.close();b.close();one.close();two.close();});
  assert.equal(web.encoding,'cp437');
  assert.equal(web.blocks,'half');
  assert.notEqual(web.net,two.services.web.net);
  await a.newTab('about:home');
  assert.equal(b.tabs.length,0);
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
      assert.equal(browser.scripts,false);
    }
  }
});
