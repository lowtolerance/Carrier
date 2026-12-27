import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBrowser} from '../src/browser.js';
import {createHosted} from '../src/hosted.js';
import {places} from '../src/pages.js';

const text = layout=>layout.rows.map(row=>row.ch.join('').trimEnd()).join('\n');
const links = layout=>layout.targets.filter(t=>t.kind === 'link').map(t=>t.href);

test('home reflows in place without hiding destinations or changing the search field',async t=>{
  for (const encoding of ['cp437','utf8']) {
    const browser = createBrowser({encoding,scripts:false});
    t.after(()=>browser.close());
    await browser.newTab();
    const expected = [...places.flatMap(([,items])=>items.map(([href])=>href)),
      'about:bookmarks','about:history','about:help'];
    // Reserve a column for the scrollbar and two rows for the toolbar and status.
    for (const [width,height] of [[79,22],[23,22],[39,22],[119,32],[79,22]]) {
      const layout = browser.layout(width,height), [input,go] = layout.targets;
      assert.equal(layout.width,width);
      assert.ok(layout.height <= height);
      assert.equal(input.node,browser.page.focus);
      assert.equal(input.node.attrs.name,'q');
      assert.equal(go.type,'button');
      assert.equal(input.rects[0].y,go.rects[0].y);
      assert.match(text(layout),/URL \/ search +Go/);
      assert.deepEqual(links(layout).sort(),[...expected].sort());
    }
    const [input,go] = browser.page.laid.targets;
    browser.page.fields.set(input.node,{value:'about:help'});
    await browser.submit(go.node);
    assert.equal(browser.page.url,'about:help');
    for (const width of [23,39,79,119]) assert.equal(browser.layout(width,22).width,width);
    assert.match(text(browser.page.laid),/Search headings and links/);
    assert.match(text(browser.page.laid),/Toggle page scripts/);
  }
});

test('host pages keep the configured directory and describe only authorized actions',async t=>{
  for (const copy of [false,true]) {
    const host = createHosted({classic:true,input:{articleCopy:Number(copy)},transfer:()=>assert.fail()});
    const browser = createBrowser(host.services.web);
    t.after(()=>{browser.close();host.close();});
    await browser.newTab();
    const home = browser.layout(39,22);
    assert.match(text(home),/Nightline \/ HTTPS only/);
    assert.ok(links(home).every(url=>/^(https:|about:)/.test(url)));
    await browser.visit('about:help');
    const help = text(browser.layout(79,22));
    assert.match(help,/HTTPS reading requests only/);
    assert.doesNotMatch(help,/Toggle page scripts|Save the file|Gopher/);
    assert.equal(help.includes('exit to Reader'),copy);
  }
});

test('long bookmark names stay literal and removing a bookmark keeps the correct destination',async t=>{
  const bookmarks = [
    {title:'<a href="about:blank">trap</a>',url:'https://example.org/?q=one&x=two'},
    {title:'A title '.repeat(12),url:'https://example.org/'+'long'.repeat(30)}
  ];
  const preferences = {read:()=>({data:{bookmarks}}),update(){}};
  const browser = createBrowser({preferences,scripts:false});
  t.after(()=>browser.close());
  await browser.newTab();
  const home = browser.layout(79,22);
  assert.deepEqual(links(home).slice(0,2),bookmarks.map(b=>b.url));
  await browser.visit('about:bookmarks');
  const list = browser.layout(23,22);
  assert.equal(list.width,23);
  assert.deepEqual(links(list),[bookmarks[0].url,'about:bookmarks?remove=0',bookmarks[1].url,'about:bookmarks?remove=1']);
  await browser.visit(links(list)[1]);
  assert.deepEqual(links(browser.layout(23,22)),[bookmarks[1].url,'about:bookmarks?remove=0']);
});

test('files and history wrap long addresses and keep saving behind the host grant',async t=>{
  const base = 'https://example.org/'+'abc'.repeat(32);
  const net = {load:async url=>({
    url:new URL(url),type:url === base ? 'text/html' : 'application/octet-stream',
    headers:{},status:200,data:Buffer.from('<title>Entry</title>')
  })};
  for (const save of [undefined,()=>assert.fail()]) {
    const browser = createBrowser({net,scripts:false,save});
    t.after(()=>browser.close());
    await browser.newTab(base);
    await browser.open(base+'.bin');
    const layout = browser.layout(23,22);
    assert.equal(layout.width,23);
    assert.deepEqual(links(layout),save ? ['about:save'] : []);
    await browser.open('about:history');
    const history = browser.layout(23,22);
    assert.equal(history.width,23);
    assert.deepEqual(links(history),[base]);
  }
});
