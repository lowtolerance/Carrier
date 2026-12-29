import test from 'node:test';
import assert from 'node:assert/strict';
import {assertAccessible,captureApp} from '@lowtolerance/taf/testing';
import carrier from '../src/app.js';
import {createHosted} from '../src/hosted.js';

// Give the real browser deterministic responses. TAF still encodes the keys and
// screen for each transport, and handles focus, resize and pointer revisions.
const origin = 'https://reader.invalid';
const article = title=>'<title>'+title+'</title><p>First marker'+
  '<p>Paragraph between matches.'.repeat(32)+'<p>Final marker';
const pages = {
  '/':'<title>Index</title><a href="/article">Read report</a><p>Café',
  '/article':article('Report'),
  '/wide':'<title>Wide</title><pre>Start'+' '.repeat(76)+'<a href="/article">Last entry</a></pre>',
  '/other':article('Other'),
  '/form':'<title>Register</title><form action="/saved"><input name="alias">'+
    '<select name="color"><option>red<option>blue</select><button>Save</button></form>',
  '/reflow':'<title>Profile</title><form><label>Choose a short display name for your account</label> '+
    '<input size="12" name="alias"><button>Save</button></form>',
  '/saved':'<title>Receipt</title><p>Form received',
  '/private':'<title>Account</title><input type="password" name="pin"><textarea name="memo"></textarea>',
};
async function browse(steps = [], {web = {}, ...options} = {}) {
  const requests = [];
  const net = {async load(address) {
    const url = new URL(address);
    requests.push(url.href);
    return {url,type:'text/html',headers:{},status:200,data:Buffer.from(pages[url.pathname] ?? 'Unexpected request')};
  }};
  const result = await captureApp(carrier,{
    cols:80,rows:16,...options,
    services:{web:{url:origin+'/',pictures:false,scripts:false,...web,net}},
    steps:steps.map(s=>typeof s === 'string' ? {key:s} : s),
  });
  assertAccessible(result);
  assert.equal(result.lifecycle.settled,true);
  assert.equal(result.lifecycle.transportListeners,0);
  assert.equal(result.lifecycle.newTimers,0);
  return {...result,requests};
}
const focused = c=>c.semantics.find(item=>item.focused);
const find = ['/',{text:'marker'},'enter'];

for (const profile of ['ansi','modern','web']) {
  test(profile+' keyboard navigation survives compact reflow, back and forward',async ()=>{
    const c = await browse(['tab','enter',{resize:[40,12]},'backspace','+',
      ...find,{resize:[96,22]},'n'],{profile,mouse:false});
    assert.deepEqual(c.requests,[origin+'/',origin+'/article']);
    assert.match(c.text,/Final marker/);
    assert.doesNotMatch(c.text,/First marker/);
    assert.match(focused(c).label,/Report/);
    assert.equal(c.cols,96);
    if (profile === 'ansi') {
      const wire = Buffer.from(c.wireBase64,'base64');
      assert.ok(wire.includes(Buffer.from('Caf\x82','latin1')),'CP437 bytes on the wire');
      assert.doesNotMatch(wire.toString('latin1'),/(?:38|48);(?:2|5);/);
    }
  });
}

test('Tab and find reveal targets beyond the right edge of a compact terminal',async ()=>{
  const options = {cols:40,rows:10,profile:'ansi',web:{url:origin+'/wide'}};
  assert.doesNotMatch((await browse([],options)).text,/Last entry/);
  for (const steps of [['tab'],['/',{text:'entry'},'enter']]) {
    const c = await browse(steps,options);
    assert.match(c.text,/Last entry/);
    assert.doesNotMatch(c.text,/Start/);
  }
});

test('find state belongs to a page and survives switching tabs',async ()=>{
  // Both pages have the same search term. Opening a fresh tab must not
  // silently look for that term there, or discard the first tab’s matches.
  const opened = ['tab','enter',...find,'t'];
  const options = {web:{home:origin+'/other'}};
  const fresh = await browse([...opened,'n'],options);
  assert.match(fresh.text,/First marker/);
  assert.doesNotMatch(fresh.text,/Final marker/);
  const restored = await browse([...opened,'[','n',']','w'],{web:{home:origin+'/'}});
  assert.deepEqual(restored.requests,[origin+'/',origin+'/article',origin+'/']);
  assert.match(restored.text,/Final marker/);
  assert.match(focused(restored).label,/Report/);
});

test('address and find own focus while editing and return it to the document',async ()=>{
  const go = ['ctrl-l',{text:'reader.invalid/article'}];
  const address = await browse(go,{profile:'modern'});
  assertAccessible(address,{focus:'Address'});
  const query = await browse([...go,'enter','/']);
  assert.equal(focused(query).role,'input');
  assert.match(focused(query).label,/find/i);
  const cancelled = await browse([...go,'enter','/','escape','g','escape']);
  assert.match(focused(cancelled).label,/Report/);
  assert.deepEqual(cancelled.requests,[origin+'/',origin+'/article']);
});

test('form text, selection and keyboard submit survive a resize on a byte terminal',async ()=>{
  const opts = {profile:'ansi',web:{url:origin+'/form'}};
  const editing = ['tab','enter',{text:'Sam & Jo'}];
  assert.equal(focused(await browse(editing,opts)).role,'input');
  const choosing = [...editing,{resize:[48,12]},'tab','enter'];
  assert.equal(focused(await browse(choosing,opts)).role,'menu');
  const sent = await browse([...choosing,'down','enter','tab','enter'],opts);
  assert.match(sent.text,/Form received/);
  assert.deepEqual(sent.requests,[origin+'/form',origin+'/saved?alias=Sam+%26+Jo&color=blue']);
});

test('an active form editor follows its field after the label wraps',async ()=>{
  const c = await browse(['tab','enter',{text:'Sam'},{resize:[32,10]}],{
    cols:100,web:{url:origin+'/reflow'},
  });
  assert.equal(focused(c).role,'input');
  assert.match(c.text,/for your account +Sam/);
});

test('password fields stay masked in the display and reader, including on blur',async ()=>{
  const options = {web:{url:origin+'/private'}};
  const typed = ['tab','enter',{text:'hidden71'}];
  const editing = await browse(typed,options);
  assert.equal(focused(editing).masked,true);
  const after = await browse([...typed,'escape'],options);
  for (const c of [editing,after]) {
    assert.doesNotMatch(c.text,/hidden71/);
    assert.doesNotMatch(JSON.stringify(c.semantics),/hidden71/);
  }
  const area = await browse([...typed,'tab','enter'],options);
  assert.equal(focused(area).role,'editor');
});

test('a web tap follows the displayed link and host or session can withhold pointer input',async ()=>{
  const start = await browse();
  assert.ok(start.frame.pointerRevision);
  const lines = start.text.split('\n');
  const row = lines.findIndex(line=>line.includes('Read report'));
  assert.ok(row >= 0);
  const col = lines[row].indexOf('Read report');
  const tap = await browse([{tap:[col,row]}]);
  assert.match(tap.text,/First marker/);
  assert.deepEqual(tap.requests,[origin+'/',origin+'/article']);
  for (const options of [{mouse:false},{web:{pointer:false}}]) {
    const keyboard = await browse(['tab','enter'],options);
    assert.ok(!keyboard.frame.pointerRevision);
    assert.match(keyboard.text,/First marker/);
  }
});

test('a hosted plain reader announces find results and host restrictions without terminal escapes',async t=>{
  const host = createHosted({display:{pointer:false,maxFPS:0,reducedMotion:true}});
  t.after(()=>host.close());
  const c = await browse(['tab','enter',...find,'n','j','x','s'],{
    profile:'modern',plain:true,web:host.services.web,
  });
  assert.doesNotMatch(c.text,/\x1b/);
  assert.match(c.text,/Final marker/);
  assert.match(c.text,/Match 2 of 2/i);
  assert.match(c.text,/scripts are off/i);
  assert.match(c.text,/fast scripts are turned off/i);
  assert.match(c.text,/saving files is turned off/i);
  assert.deepEqual(c.requests,[origin+'/',origin+'/article',origin+'/article']);
});

test('hosted address entry enforces the HTTPS policy even with permissive display hints',async t=>{
  const host = createHosted({display:{pointer:false,drag:true,allowPrivate:true,allowFast:true}});
  t.after(()=>host.close());
  const c = await captureApp(host.app,{services:host.services,
    steps:[{key:'g'},{text:'http://reader.invalid/'},{key:'enter'}],
  });
  assertAccessible(c);
  assert.ok(!c.frame.pointerRevision);
  assert.match(focused(c).label,/Address not allowed/);
  assert.match(c.text,/only HTTPS/i);
});

test('plain home announces destinations within the reader budget, without block art',async ()=>{
  const c = await browse([],{
    profile:'modern',plain:true,cols:120,rows:34,web:{url:'about:home'},
  });
  assert.match(focused(c).label,/NPR, text edition/);
  assert.match(focused(c).label,/Hacker News/);
  assert.doesNotMatch(c.text,/[▄▀█]/);
  assert.deepEqual(c.requests,[]);
});
