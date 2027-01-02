// Runs each page twice in Carrier, once as pixels and once by instruction, and in Chromium if Playwright is there.
// node measure.mjs [--idx1 path/to/Relay/indexed/index.mjs] [--out folder] [--packets folder] [page ...]
import {createServer} from 'node:http';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {deflateRawSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {parseArgs} from 'node:util';
import {Player} from '@lowtolerance/rbi/vector';
import {createNet} from '../../src/engine/net.js';
import {createEngines} from '../../src/engine/page/engines.js';
import {runPage} from '../../src/engine/page/host.js';
import {encodePng,shrink} from '../../src/engine/page/raster.js';

const {values:flags,positionals} = parseArgs({allowPositionals:true,options:{idx1:{type:'string'},out:{type:'string'},packets:{type:'string'}}});
const names = positionals.length ? positionals : ['game','chart','particles','xor','fire'], FRAMES = 300, W = 640, H = 400, SKIP = 30;
const need = createRequire(import.meta.url), here = name=>new URL('./pages/'+name,import.meta.url);
const server = createServer((q,r)=>{
  const name = q.url.slice(1);
  try { const body = name === 'chart.js' ? readFileSync(need.resolve('chart.js').replace(/chart\.\w+$/,'chart.umd.js')) : readFileSync(here(name)); r.setHeader('content-type',name.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(body); }
  catch { r.statusCode = 404; r.end(); }
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base = 'http://127.0.0.1:'+server.address().port+'/';
const idx1 = flags.idx1 && await import(new URL(flags.idx1,'file://'+process.cwd()+'/'));
if (flags.packets) mkdirSync(flags.packets,{recursive:true});
if (flags.out) mkdirSync(flags.out,{recursive:true});

// A page names its frame in its title, and that reaches us just before the drawing does.
async function play(name,canvas) {
  const engines = createEngines({kind:'fast'}), got = [], log = [], net = createNet({allowPrivate:true}), done = Promise.withResolvers();
  let frame = -1;
  const take = v=>{ if (frame >= 0) got.push([frame,v]); else got.early = (got.early ?? []).concat([v]); if (frame === FRAMES-1) setTimeout(done.resolve,100); };
  const page = runPage({net,page:{url:base+name+'.html'},source:readFileSync(here(name+'.html'),'utf8'),policy:{inline:true,allows:()=>true},viewport:{width:800,height:600},agent:'x',local:[],session:[],shows:()=>true,engines,
    canvas,limits:{frameMs:1,totalMs:1e9},onPage:p=>{ if (/^\d+$/.test(p.title ?? '')) frame = +p.title; },onGo() {},onEvent:(k,v)=>{ if (k === 'log') log.push(v); if (k === 'stopped') done.resolve(); },
    onVector:canvas === 'vector' ? take : undefined,onCanvas:(id,f)=>take(f)});
  const timer = setTimeout(done.resolve,180000);
  await done.promise;
  clearTimeout(timer); page.stop(); engines.close();
  if (got.at(-1)?.[0] !== FRAMES-1) throw new Error(name+' '+canvas+': '+got.length+' frames. '+JSON.stringify(log.slice(0,4)));
  return got;
}

// What a real browser draws. Words are left out, because Carrier keeps them as words.
const real = await (async()=>{
  let chromium;
  try { ({chromium} = need('playwright')); } catch { return; }
  const browser = await chromium.launch(), tab = await browser.newPage();
  await tab.addInitScript(()=>{
    const P = CanvasRenderingContext2D.prototype, size = f=>+/([\d.]+)px/.exec(f)?.[1] || 10;
    P.fillText = P.strokeText = ()=>{};
    P.measureText = function(t) { const s = size(this.font), w = [...String(t)].length*s*.55; return {width:w,actualBoundingBoxLeft:0,actualBoundingBoxRight:w,actualBoundingBoxAscent:s*.72,actualBoundingBoxDescent:s*.2,fontBoundingBoxAscent:s*.9,fontBoundingBoxDescent:s*.25}; };
    let wait; window.requestAnimationFrame = f=>{ wait = f; return 1; };
    window.step = ()=>{ const f = wait; wait = undefined; f?.(0); };
  });
  return {close:()=>browser.close(),async shots(name,want) {
    await tab.goto(base+name+'.html');
    const out = new Map();
    for (let n = 0; n < FRAMES; n++) { if (n) await tab.evaluate(()=>step()); if (want(n)) out.set(n,Buffer.from(await tab.evaluate(()=>{ const d = document.querySelector('canvas').getContext('2d').getImageData(0,0,640,400).data; let s = ''; for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode(...d.subarray(i,i+8192)); return btoa(s); }),'base64')); }
    return out;
  }};
})();

// On black, as a terminal would show it. Percent of full scale, and the share of pixels visibly off.
function apart(a,b) {
  let sum = 0, off = 0;
  for (let i = 0; i < a.length; i += 4) { let worst = 0; for (let c = 0; c < 3; c++) { const d = Math.abs(a[i+c]*a[i+3]-b[i+c]*b[i+3])/255; sum += d; worst = Math.max(worst,d); } if (worst > 24) off++; }
  return {mean:sum/(a.length*.75)/2.55,off:off/(a.length/4)*100};
}
const middle = a=>[...a].sort((p,q)=>p-q)[a.length>>1], mean = a=>a.reduce((p,q)=>p+q,0)/a.length;
const row = a=>({median:Math.round(middle(a)),mean:Math.round(mean(a)),most:Math.max(...a)});
// Lossless pixels for comparison: what changed, packed with a memory of 32 KB.
function differ() { let old, past = Buffer.alloc(0); return data=>{ const d = Buffer.alloc(data.length*.75); for (let i = 0, o = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++, o++) d[o] = data[i+c]-(old?.[i+c] ?? 0); old = Buffer.from(data); const n = deflateRawSync(d,{level:6,...(past.length ? {dictionary:past} : {})}).length; past = d.subarray(-32768); return n; }; }
const LEVELS = [6,7,6], palette = Buffer.alloc(768); for (let i = 0; i < 252; i++) { palette[i*3] = (i/42|0)*51; palette[i*3+1] = Math.round((i/6%7|0)*42.5); palette[i*3+2] = i%6*51; }
const to8 = d=>{ const out = Buffer.alloc(64000); for (let i = 0; i < 64000; i++) { const q = c=>Math.round(d[i*4+c]/255*(LEVELS[c]-1)); out[i] = q(0)*42+q(1)*6+q(2); } return out; };

const results = {};
for (const name of names) {
  const packets = await play(name,'vector'), frames = await play(name,'pixels'), check = n=>n%30 === 29, shots = await real?.shots(name,check);
  if (flags.packets) writeFileSync(flags.packets+'/'+name+'.bin',Buffer.concat([...(packets.early ?? []),...packets.map(p=>p[1])].flatMap(p=>{ const n = Buffer.alloc(4); n.writeUInt32LE(p.length); return [n,p]; })));
  const player = new Player(), bytes = [], times = [], full = differ(), small = differ(), fullBytes = [], smallBytes = [], idxBytes = [], errors = [], ours = [];
  let total = 0, most = 0;
  for (const p of packets.early ?? []) { player.frame(p); total += p.length; }
  const pixelOf = new Map(frames), ix = idx1 && new idx1.Encoder({id:1,cols:80,rows:25});
  for (const [n,p] of packets) {
    const t = performance.now();
    player.frame(p);
    const took = performance.now()-t, s = player.surfaces.get(player.shown[0]);
    total += p.length; most = Math.max(most,player.rows.length);
    if (n >= SKIP) { bytes.push(p.length); times.push(took); }
    const view = pixelOf.get(n), f = full(s.data);
    if (n >= SKIP) fullBytes.push(f);
    if (view) {
      const b = small(view.data); if (n >= SKIP) smallBytes.push(b);
      if (ix) { const made = ix.prepare(palette,to8(view.data)); made.commit(); if (n >= SKIP) idxBytes.push(Math.round(made.wire.length*.75)); }
      if (check(n)) ours.push(apart(shrink(s.data,W,H).data,view.data).mean);
    }
    if (check(n)) {
      const r = shots?.get(n);
      if (r) errors.push(apart(s.data,r));
      if (flags.out && (n === 149)) for (const [k,d] of [['instruction',s.data],['chromium',r]]) if (d) writeFileSync(flags.out+'/'+name+'-'+k+'.png',Buffer.from(encodePng(d,W,H),'base64'));
    }
  }
  results[name] = {packets:packets.length,pixelFrames:frames.length,calls:most,instruction:row(bytes),start:total-bytes.reduce((a,b)=>a+b,0),pixels640:row(fullBytes),pixels320:row(smallBytes),idx1:ix && row(idxBytes),drawMs:+mean(times).toFixed(1),
    offFromCarrier:+Math.max(...ours).toFixed(3),offFromChromium:errors.length ? {mean:+mean(errors.map(e=>e.mean)).toFixed(3),worst:+Math.max(...errors.map(e=>e.mean)).toFixed(3),visible:+Math.max(...errors.map(e=>e.off)).toFixed(2)} : undefined};
  console.log(name,JSON.stringify(results[name],null,1));
}
if (flags.out) writeFileSync(flags.out+'/results.json',JSON.stringify(results,null,1));
await real?.close();
server.close();
process.exit();
