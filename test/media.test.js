import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {TerminalSession} from '@lowtolerance/taf/session';
import {MemoryTransport} from '@lowtolerance/taf/transport/memory';
import {bitmapSurface} from '@lowtolerance/taf/term/bitmap';
import {makeCaps} from '@lowtolerance/taf/term/caps';
import {detectClient} from '@lowtolerance/taf/term/client';
import {runApp} from '@lowtolerance/taf/runtime';
import carrier from '../src/app.js';
import {createBrowser} from '../src/browser.js';
import {createGallery} from '../src/media.js';

// Two palette colors in a 2x2 checkerboard, displayed at 64 CSS pixels.
const gif = Buffer.from('R0lGODlhAgACAIAAAP8AAAAA/ywAAAAAAgACAAACA0QCBQA7','base64');
const url = 'https://images.invalid/';
const html = '<title>Album</title><p>Pictures</p><img width=64 src=a.gif alt="First">'+
  '<a href="next"><img width=64 src=b.gif alt="Second"></a>'+
  '<img width=64 src=a.gif alt="Repeated"><img hidden src=hidden.gif>';
function fixture(body = html) {
  const requests = [];
  return {requests,async load(address) {
    const url = new URL(address), image = url.pathname.endsWith('.gif');
    requests.push(url.pathname);
    return {url,status:200,type:image ? 'image/gif' : 'text/html',data:image ? gif : Buffer.from(body)};
  }};
}
async function until(check) {
  const end = Date.now()+5000;
  while (!check()) {
    if (Date.now() > end) assert.fail('Timed out waiting for '+check);
    await delay(10);
  }
}

test('gallery uses decoded visible content, honors focus and hit testing, and releases on navigation',async t=>{
  const net = fixture(), b = createBrowser({net,scripts:false}), gallery = createGallery();
  t.after(()=>b.close());
  await b.newTab(url);
  await until(()=>b.layout(80,22).pictures.length === 3);
  const page = b.page, [first,second,again] = page.laid.pictures;
  page.focus = page.laid.targets[0].node;
  assert.equal(gallery.open(page,22),true);
  assert.match(gallery.describe(),/Image 2 of 2.*Second/);
  assert.deepEqual([...gallery.frame().pixels],[0xf800,0x001f,0x001f,0xf800]);
  assert.equal(gallery.frame(),gallery.frame());
  gallery.step(1);
  assert.match(gallery.describe(),/Image 1 of 2.*First/);
  gallery.step(-1);
  assert.match(gallery.describe(),/Image 2 of 2/);
  gallery.close();
  assert.equal(gallery.active(page),false);
  assert.equal(gallery.open(page,22,{x:first.x,y:first.y-1}),false);
  assert.equal(gallery.open(page,22,{x:again.x,y:again.y}),true);
  assert.match(gallery.describe(),/Repeated/);
  assert.equal(page.focus,page.laid.targets[0].node);
  assert.equal(second.link,page.laid.targets[0].id);
  assert.equal(page.scroll,0);
  assert.deepEqual(net.requests,['/','/a.gif','/b.gif']);
  await b.newTab('about:blank');
  assert.equal(gallery.active(b.page),false);
  b.togglePictures();
  b.select(0);
  assert.equal(b.layout(80,22).pictures.length,0);
  assert.equal(gallery.open(page,22),false);
  assert.equal(net.requests.length,3);
  b.togglePictures();
  await until(()=>b.layout(80,22).pictures.length === 3);
  assert.equal(gallery.open(page,22),true);
  b.togglePictures();
  assert.equal(gallery.active(page),false);
});

test('turning pictures off cancels in-flight image work and drops queued jobs in inactive tabs',async t=>{
  const net = fixture(Array.from({length:8},(_,n)=>'<img src="'+n+'.gif">').join(''));
  const signals = [], load = net.load;
  net.load = (address,options)=>{
    if (!String(address).endsWith('.gif')) return load(address);
    signals.push(options.signal);
    return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason)));
  };
  const b = createBrowser({net,pictures:false,scripts:false});
  t.after(()=>b.close());
  await b.newTab(url);
  b.layout(80,22);
  assert.equal(signals.length,0);
  b.togglePictures();
  b.layout(80,22);
  assert.equal(signals.length,4);
  await b.newTab('about:blank');
  b.togglePictures();
  await delay(0);
  assert.equal(signals.length,4);
  assert.ok(signals.every(s=>s.aborted));
});

test('gallery composites over page paper, strips controls from alt text and caps bitmap size',()=>{
  const gallery = createGallery();
  const image = {cols:2,rows:1,data:Uint8Array.from([255,0,0,0,255,0,0,128])};
  const picture = {image,alt:'Blue\x1b\u202e',under:[0,0,255],x:0,y:0,cw:6,ch:2,width:2,height:1};
  const p = {scroll:0,laid:{pictures:[picture]}};
  gallery.open(p,10);
  assert.deepEqual([...gallery.frame().pixels],[31,0x800f]);
  assert.doesNotMatch(gallery.describe(),/[\x1b\u202e]/);
  picture.image = {cols:780,rows:1560,data:new Uint8Array(780*1560*4)};
  gallery.open(p,10);
  const {width,height,pixels} = gallery.frame();
  assert.ok(width*height <= 524288 && width >= 500);
  assert.ok(Math.abs(height-2*width) <= 1);
  assert.equal(pixels.length,width*height);
});

test('height-only changes refresh CSS media and clamp scrolling on ANSI art',async t=>{
  const net = fixture('<style>@media(max-height:300px){.extra{display:none}}</style><p class=extra>Tall</p>Any');
  const b = createBrowser({net,scripts:false});
  t.after(()=>b.close());
  await b.newTab(url);
  const lines = h=>b.layout(60,h).rows.map(r=>r.ch.join('')).join('\n');
  assert.match(lines(24),/Tall/);
  assert.doesNotMatch(lines(12),/Tall/);
  assert.match(lines(24),/Tall/);
  net.load = async address=>({url:new URL(address),status:200,type:'text/plain',data:Buffer.from('X\r\n'.repeat(50))});
  await b.newTab(url+'art.ans');
  b.page.scroll = b.page.left = 10000;
  const art = b.layout(40,10);
  assert.equal(b.page.scroll,art.height-10);
  assert.equal(b.page.left,art.width-40);
  b.layout(100,60);
  assert.equal(b.page.scroll,0);
  assert.equal(b.page.left,0);
});

// Answer TAF's two query batches in memory, echoing the actual Kitty query ID.
async function negotiate(terminal,kind) {
  const pending = detectClient(terminal,{allow:{kittyGraphics:true,sixel:true}});
  const da = kind === 'sixel' ? '\x1b[?62;4c' : '\x1b[?62c';
  await Promise.resolve();
  assert.match(Buffer.concat(terminal.take()).toString(),/\x1b\[c/);
  terminal.send(Buffer.from(da));
  await Promise.resolve();
  const query = Buffer.concat(terminal.take()).toString();
  const id = /\x1b_Gi=(\d+),/.exec(query)?.[1];
  assert.ok(id);
  const reply = kind === 'kitty' ? '\x1b_Gi='+id+';OK\x1b\\' : '';
  terminal.send(Buffer.from('\x1b[6;16;8t'+reply+da));
  const caps = await pending;
  assert.equal(kind === 'kitty' ? caps.kittyGraphics : caps.sixel,true);
}

// Exercise the actual app and TAF session on a byte transport. Giving a
// terminal a feature flag alone must never be enough to send a pixel command.
for (const [profile,features,expected] of [
  ['modern',{},'kitty'],
  ['modern',{},'sixel'],
  ['ansi',{kittyGraphics:true},'classic'],
  ['modern',{kittyGraphics:true},'passive'],
  ['modern',{kittyGraphics:true},'limited'],
  ['modern',{kittyGraphics:true},'plain'],
]) test('fullscreen picture via '+expected+' terminal and keyboard return',async t=>{
  const terminal = new MemoryTransport({caps:makeCaps(profile,features)});
  if (expected === 'kitty' || expected === 'sixel') await negotiate(terminal,expected);
  let focus = '';
  const session = new TerminalSession(terminal,{
    plain:expected === 'plain',
    bitmap:expected === 'passive' ? undefined : caps=>bitmapSurface(caps,'auto'),
    linkBytesPerSecond:expected === 'limited' ? 128 : undefined,
    onSemantics:items=>{ focus = items.find(i=>i.focused)?.label ?? ''; },
  });
  const net = fixture(), run = runApp(session,carrier,{web:{url,scripts:false,net}});
  t.after(async ()=>{ session.close(); await run.catch(()=>{}); });
  const take = ()=>Buffer.concat(terminal.take()).toString('latin1');
  const send = s=>terminal.send(Buffer.from(s));
  // Three 8 by 4 cell images, each half red. Wait for both worker results.
  await until(()=>session.screen.bg.filter(c=>c===0x1ff0000).length >= 48);
  assert.doesNotMatch(take(),/\x1b_G|\x1bP0;0;0q/);
  send('z');
  await until(()=>focus.includes('Image 1 of 2'));
  assert.match(focus,/First.*Esc/);
  const bytes = take();
  if (expected === 'kitty') assert.match(bytes,/\x1b_Ga=T/);
  else if (expected === 'sixel') assert.match(bytes,/\x1bP0;0;0q/);
  else if (expected === 'plain') {
    assert.doesNotMatch(bytes,/\x1b/);
    assert.match(bytes,/Image 1 of 2.*First/);
  }
  else {
    assert.doesNotMatch(bytes,/\x1b_G|\x1bP0;0;0q/);
    assert.ok(session.screen.ch.includes('█'));
    if (profile === 'ansi') assert.doesNotMatch(bytes,/(?:38|48);(?:2|5);/);
  }
  send('\x1b[C');
  await until(()=>focus.includes('Image 2 of 2'));
  assert.match(focus,/Second/);
  terminal.resize(60,16);
  await until(()=>session.screen.cols === 60);
  send('\x1b');
  await until(()=>focus.includes('Album'));
  assert.match(session.screen.ch.join(''),/Pictures/);
  if (expected === 'kitty') assert.match(take(),/\x1b_Ga=d/);
  assert.equal(net.requests.length,3);
  send('q');
  await run;
});

test('web pointer opens a picture without following links, scrolls the gallery and returns to links',async t=>{
  const terminal = new MemoryTransport({cells:true});
  let focus = '', frame;
  const session = new TerminalSession(terminal,{mouse:true,onSemantics:items=>{
    focus = items.find(i=>i.focused)?.label ?? '';
  }});
  const net = fixture(), run = runApp(session,carrier,{web:{url,scripts:false,net}});
  t.after(async ()=>{ session.close(); await run.catch(()=>{}); });
  const pointer = (i,action,deltaRows = 0)=>terminal.send({
    kind:'pointer',action,deltaRows,button:deltaRows ? null : 0,revision:frame.pointerRevision,
    col:i%frame.cols,row:Math.floor(i/frame.cols),ctrl:false,shift:false,alt:false,
  });
  const tap = i=>{ pointer(i,'press'); pointer(i,'release'); };
  const update = ()=>{ frame = terminal.take().at(-1) ?? frame; return frame; };
  await until(()=>update()?.bg.filter(c=>c===0x1ff0000).length >= 48);
  const first = frame.bg.indexOf(0x1ff0000);
  tap(first);
  await until(()=>update() && focus.includes('Image 1 of 2'));
  pointer(100,'wheel',1);
  await until(()=>update() && focus.includes('Second'));
  tap(100);
  await until(()=>update() && focus.includes('Album'));
  assert.equal(net.requests.length,3);
  tap(first+8);
  await until(()=>net.requests.includes('/next'));
  terminal.send({name:'char',ch:'q'});
  await run;
});
