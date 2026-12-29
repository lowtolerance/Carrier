import test from 'node:test';
import assert from 'node:assert/strict';
import {captureApp,assertAccessible} from '@lowtolerance/taf/testing';
import carrier from '../src/app.js';
import {createHosted} from '../src/hosted.js';
import {tabLayout} from '../src/navigation.js';

const url = 'https://index.invalid/';
const doc = '<title>Field notes</title><h1>Overview</h1><h2 hidden>Unlisted</h2>'+
  '<p>Start here.</p>'+'<p>First part</p>'.repeat(27)+
  '<h2>Field observations</h2><a href="/map">Trail map</a><a href="/list">Species list</a>'+
  '<p>Second part</p>'.repeat(33)+'<p>End of report.</p>';
async function show(steps=[], {web,...options}={}) {
  const requests = [];
  const net = {async load(address) {
    requests.push(address);
    return {url:new URL(address),type:'text/html',status:200,data:Buffer.from(address===url ? doc : '<title>Destination</title><p>Arrived</p>')};
  }};
  const c = await captureApp(carrier,{cols:80,rows:20,...options,services:{web:{url,scripts:false,pictures:false,...web,net}},
    steps:steps.map(step=>typeof step==='string' ? {key:step} : step)});
  assertAccessible(c);
  return {...c,requests};
}
function point(c,label) {
  const lines = c.text.split('\n');
  const row = lines.findIndex(line=>line.includes(label));
  assert.ok(row>=0,'Missing '+label+'\n'+c.text);
  return [lines[row].indexOf(label),row];
}

test('page index filters headings and jumps to the matching block after reflow',async ()=>{
  const panel = await show(['.']);
  assert.match(panel.text,/H1 +Overview/);
  assert.doesNotMatch(panel.text,/Unlisted/);
  const steps = ['.',{text:'observations'},{resize:[32,9]},'enter'];
  const result = await show(steps,{profile:'ansi'});
  assert.match(result.text,/Field observations/);
  assert.doesNotMatch(result.text,/First part/);
  assert.deepEqual(result.requests,[url]);
  const miss = await show(['.',{text:'unlisted'},'enter']);
  assert.match(miss.text,/No matches/);
  assert.equal(miss.requests.length,1);
});

test('finding a link by destination selects it and waits for a second Enter',async ()=>{
  const pick = ['.',{text:'/list'},'enter'];
  const selected = await show(pick);
  assert.match(selected.text,/https:\/\/index.invalid\/list/);
  assert.deepEqual(selected.requests,[url]);
  const follow = await show([...pick,'enter']);
  assert.deepEqual(follow.requests,[url,url+'list']);
  assert.match(follow.text,/Arrived/);
  const pointer = await show(['.']);
  const clicked = await show(['.',{tap:point(pointer,'Trail map')}]);
  assert.match(clicked.text,/https:\/\/index.invalid\/map/);
  assert.deepEqual(clicked.requests,[url]);
});

test('action dialog owns its filter, restores page focus, and opens an empty address field',async ()=>{
  const c = await show(['a',{text:'quit'},'escape','end'],{cols:24,rows:6});
  assert.equal(c.exited,false);
  assert.match(c.text,/End of report/);
  const go = await show(['a',{text:'addr'},'enter',{text:'index.invalid/map'},'enter']);
  assert.deepEqual(go.requests,[url,url+'map']);
  assert.match(go.text,/Arrived/);
  const nested = await show(['a','down','enter',{text:'trail'}]);
  assert.match(nested.text,/Page index/);
  assert.match(nested.text,/Trail map/);
  assert.doesNotMatch(nested.text,/Species list/);
});

test('buttons and compact status controls use the same actions without losing page keys',async ()=>{
  const wide = {cols:108,rows:30};
  const start = await show([],wide);
  const open = {tap:point(start,'G Address')};
  const addr = await show([open,{text:'index.invalid/map'},'enter'],wide);
  assert.deepEqual(addr.requests,[url,url+'map']);
  const saved = await show([{tap:[wide.cols-2,0]},'l'],wide);
  assert.match(saved.text,/Remove/);
  const menu = await show([{tap:point(start,'A Actions')},'escape','end'],wide);
  assert.match(menu.text,/End of report/);
  const status = await show([]);
  const compact = await show([{tap:point(status,'. index')}]);
  assert.match(compact.text,/Page index/);
});

test('a focused filter inherits its high-contrast colors and the dialog has a touch exit',async ()=>{
  for (const key of ['a','.']) {
    const menu = await show([key],{cols:24,rows:6});
    const [x,y] = point(menu,'Type to filter');
    const i = y*menu.cols+x;
    assert.equal(menu.frame.fg[i+1],0x1091422);
    assert.equal(menu.frame.bg[i+1],0x159e2ce);
    const result = await show([key,{tap:point(menu,'[ Close ]')},'end'],{cols:24,rows:6});
    assert.match(result.text,/End of report/);
  }
});

test('hosted Actions omit unavailable commands, including Reader when ungranted',async t=>{
  const host = createHosted({display:{pointer:true,drag:false}});
  t.after(()=>host.close());
  for (const text of ['fast scripts','exit to reader','save file']) {
    const c = await show(['a',{text}],{web:host.services.web});
    assert.match(c.text,/No matches/);
    assert.deepEqual(c.requests,[url]);
  }
});

test('drag scrolls the document, clamps at the track ends and respects a host veto',async ()=>{
  const down = await show([{drag:[[79,1],[79,8],[79,19]]}]);
  assert.match(down.text,/End of report/);
  assert.match(down.text,/100%/);
  const pan = await show([{drag:[[36,16],[36,10],[36,2]]}]);
  assert.doesNotMatch(pan.text,/Overview/);
  assert.match(pan.text,/First part/);
  assert.deepEqual(pan.requests,[url]);
  await assert.rejects(show([{drag:[[36,16],[36,2]]}],{web:{drag:false}}),/drag-enabled/);
});

test('active tab stays reachable and hit targets agree with the visible range',async ()=>{
  for (const width of [24,31,40,80,120,160]) for (let count=2;count<=12;count++) {
    for (let active=0;active<count;active++) {
      const {first,visible,each,start,hit} = tabLayout(width,count,active);
      assert.ok(active>=first && active<first+visible);
      for (let i=0;i<visible;i++) assert.equal(hit(start+each*i+1),first+i);
      assert.equal(hit(width-5),'new');
      assert.equal(hit(width-2),'close');
    }
  }
  const tabs = Array(11).fill('t');
  const compact = {cols:24,rows:10,web:{home:'about:blank'}};
  const last = await show(tabs,compact);
  assert.match(last.text,/12 /);
  const previous = await show([...tabs,{tap:[0,1]}],compact);
  assert.match(previous.text,/11 /);
  const first = await show([...tabs,{tap:[16,1]}],compact);
  assert.match(first.text,/Field notes/);
});
