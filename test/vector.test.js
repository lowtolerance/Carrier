import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Player} from '@lowtolerance/rbi/vector';
import {createRaster} from '../src/engine/page/raster.js';
import {createVector} from '../src/engine/page/vector.js';

const random = seed=>()=>(seed = seed*48271%2147483647)/2147483647;
const picture = {data:Uint8Array.from({length:16*12*4},(_,i)=>i%4 === 3 ? (i%28 === 3 ? 90 : 255) : i*37&255),width:32,height:24,cols:16,rows:12,clean:true};
const full = {data:picture.data.map((v,i)=>i%4 === 3 ? 255 : v),width:16,height:12,cols:16,rows:12,clean:true};
const image = url=>url === 'p' ? picture : url === 'full' ? full : undefined;
const SIZES = {1:[60,40],2:[30,30],3:[60,40]};

// The drawing lists of a page that does a bit of everything, in no good order.
function scribble(r) {
  const pick = a=>a[r()*a.length|0], n = (k,o = 0)=>Math.round((r()*k+o)*4)/4, tint = ()=>pick(['#f00','#3af','rgba(20,200,90,.5)','#fff','hsl('+(r()*360|0)+',80%,50%)']);
  const list = [], ids = [1,2,3], id = pick(ids), [w,h] = SIZES[id];
  let paint = 0;
  const path = ()=>{ const p = []; if (r() < .4) p.push(['M',1,0,0,1,n(20),n(10)]); const x = n(w), y = n(h); pick([
    ()=>p.push(['a',x,y,n(12,1),n(12,1),0,0,6.3,0]),()=>p.push(['r',x,y,n(20),n(20)]),()=>p.push(['m',x,y],['l',n(w),n(h)],['q',n(w),n(h),n(w),n(h)],['l',n(w),n(h)],['z']),
    ()=>p.push(['m',x,y],['M',.8,.2,-.2,.8,n(9),0],['l',n(w),n(h)],['l',n(w),n(h)]),
  ])(); return p; };
  for (let k = 0; k < 6; k++) pick([
    ()=>list.push([id,'set','fill',tint()]),()=>list.push([id,'set','stroke',tint()]),()=>list.push([id,'set','alpha',pick([1,1,.5])]),()=>list.push([id,'set','width',n(5,.5)]),
    ()=>list.push([id,'set','mode',pick(['source-over','source-over','source-over','lighter','destination-out','multiply','copy'])]),
    ()=>list.push([id,'m',...pick([[1,0,0,1,0,0],[1,0,0,1,0,0],[1,0,0,1,n(20),n(20)],[.5,.25,-.25,.5,20,3],[2,0,0,2,-5,-5]])]),
    ()=>list.push([id,'save'],[id,'clip',path(),false]),()=>list.push([id,'restore']),()=>list.push([id,'restore']),
    ()=>list.push([id,'rect',0,0,w,h]),()=>list.push([id,'clear',0,0,w,h]),()=>list.push([id,'rect',n(w),n(h),n(30),n(30)]),()=>list.push([id,'clear',n(w),n(h),n(9),n(9)]),
    ()=>list.push([id,'fill',path(),r() < .3]),()=>list.push([id,'fill',path(),false]),()=>list.push([id,'stroke',path()]),
    ()=>list.push([--paint,'paint',...pick([['linear',[0,0,w,h],[[0,tint()],[1,tint()]]],['radial',[w/2,h/2,2,w/2+3,h/2,20],[[0,tint()],[.4,tint()],[1,'transparent']]],['pattern',{url:pick(['p','full'])},pick(['repeat','no-repeat']),null],['pattern',{canvas:pick(ids)},'repeat',null]])],[id,'set','fill',paint]),
    ()=>list.push([id,'image',{url:pick(['p','full'])},pick([[n(w),n(h)],[0,0,w,h],[2,2,10,8,n(w),n(h),n(20,1),n(20,1)]])]),
    ()=>list.push([id,'image',{canvas:pick(ids)},[0,0,w,h]]),()=>list.push([id,'image',{canvas:pick(ids)},[n(w),n(h)]]),
    ()=>{ if (r() < .15) list.push([id,'size',w,h]); },
  ])();
  return list;
}

test('canvas by instruction shows and reads what the rasterizer draws',()=>{
  let compared = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const r = random(seed), a = createRaster({image}), b = createVector({image}), player = new Player(), start = Object.entries(SIZES).map(([id,s])=>[+id,'size',...s]);
    a.run(start); b.run(start);
    const close = (got,want,what)=>{ let sum = 0; got.forEach((v,i)=>{ const o = i|3; sum += i%4 === 3 ? Math.abs(v-want[i]) : Math.abs(v*got[o]-want[i]*want[o])/255; }); assert.ok(sum/got.length < 1.2,'seed '+seed+' '+what+' is off by '+sum/got.length); compared++; };
    for (let n = 0; n < 25; n++) {
      const list = scribble(r);
      a.run(structuredClone(list)); b.run(structuredClone(list));
      if (r() < .1) { const px = Uint8Array.from({length:20*10*4},(_,i)=>i%4 === 3 && r() < .5 ? 255 : r()*256), at = [1+(r()*3|0),r()*40|0,r()*20|0,20,10]; a.write(...at,px); b.write(...at,px); }
      if (r() < .15) for (const id of [1,2,3]) { const [w,h] = SIZES[id], p = new Uint8Array(w*h*4), q = new Uint8Array(w*h*4); a.read(id,0,0,w,h,p); b.read(id,0,0,w,h,q); close(q,p,'read '+id+' at '+n); }
      if (r() < .6) { const packet = b.packet(()=>true); if (packet) player.frame(packet); for (const id of [1,2,3]) { const [w,h] = SIZES[id], p = new Uint8Array(w*h*4); a.read(id,0,0,w,h,p); close(player.surfaces.get(id).data,p,'picture '+id+' at '+n); } }
    }
  }
  assert.ok(compared > 3000);
});

test('canvases that come, go and lean on each other stay in step',()=>{
  const v = createVector({image}), player = new Player();
  for (let n = 1; n < 200; n++) {
    v.run([[1000,'size',20,20],[n,'size',10,10],[n,'set','fill','#f00'],[n,'rect',0,0,10,10],[1000,'image',{canvas:n},[0,0]],[n,'drop']]);
    player.frame(v.packet(id=>id === 1000));
    assert.deepEqual([...player.surfaces.get(1000).data.subarray(0,4)],[255,0,0,255]);
  }
  player.frame(v.packet(()=>true) ?? v.packet(()=>false));
  assert.ok(player.surfaces.size <= 2);
});

test('a canvas that is never cleared does not pile up work',()=>{
  const v = createVector({image}), a = createRaster({image}), start = [[1,'size',40,40]];
  v.run(start); a.run(start);
  for (let n = 0; n < 700; n++) {
    const list = [[1,'set','fill','rgba(0,0,0,.1)'],[1,'rect',0,0,40,40],...Array.from({length:10},(_,i)=>[[1,'set','fill','#'+(100+i*80+n%99)],[1,'rect',(n+i*7)%40,i*4,3,3]]).flat()];
    v.run(list); a.run(list); v.packet(()=>true);
  }
  const t = performance.now(), p = new Uint8Array(6400), q = new Uint8Array(6400);
  v.read(1,0,0,40,40,p);
  assert.ok(performance.now()-t < 1500);
  a.read(1,0,0,40,40,q);
  assert.deepEqual(p,q);
});

test('a viewer that comes late gets the same picture, words and all',()=>{
  const r = random(77), v = createVector({image}), first = new Player();
  v.run(Object.entries(SIZES).map(([id,s])=>[+id,'size',...s]));
  for (let n = 0; n < 40; n++) { v.run(scribble(r)); const p = v.packet(()=>true); if (p) first.frame(p); }
  v.run([[1,'m',1,0,0,1,0,0],[1,'set','alpha',1],[1,'set','fill','#fff'],[1,'text','Here',10,10,false]]);
  first.frame(v.packet(()=>true));
  v.again();
  const late = new Player();
  late.frame(v.packet(()=>true));
  for (const [id,s] of first.surfaces) { const o = late.surfaces.get(id); let sum = 0; s.data.forEach((c,i)=>{ sum += Math.abs(c*s.data[i|3]-o.data[i]*o.data[i|3])/255; }); assert.ok(sum/s.data.length < 1.2); assert.deepEqual(o.words.map(w=>w.text),s.words.map(w=>w.text)); }
  for (let n = 0; n < 20; n++) { v.run(scribble(r)); const p = v.packet(()=>true); if (p) late.frame(p); }
  assert.ok(late.surfaces.size === 3);
});
