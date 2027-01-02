// Canvas by instruction. The page's drawing list goes to the viewer as shapes and
// words instead of being drawn here. The format is RBI's VECTOR1, which knows
// nothing about pages. Pixels are made here only when a script asks for them.
import {VectorEncoder} from '@lowtolerance/rbi/vector-encoder';
import {draw,identity,invert,times,Surface} from '@lowtolerance/rbi/vector-raster';
import {parseColor} from '../color.js';
import {encodePng} from './raster.js';

const MAX_SIDE = 4096, MAX_CANVASES = 64, MAX_WAITING = 20000, EASY = 5000;
const known = new Map();
function color(text) {
  let c = known.get(text);
  if (c === undefined) {
    c = parseColor(String(text));
    if (!Array.isArray(c)) c = null;
    if (known.size > 4000) known.clear();
    known.set(text,c);
  }
  return c;
}
const finite = a=>a.every(Number.isFinite), near = (a,b)=>a.every((v,i)=>Math.abs(v-b[i]) < 1e-9);
const REPEAT = {repeat:3,'repeat-x':1,'repeat-y':2,'no-repeat':0};
const fresh = ()=>({m:identity,fill:'#000000',stroke:'#000000',width:1,cap:'butt',join:'miter',miter:10,dash:[],dashAt:0,alpha:1,mode:'source-over',font:10,align:'start',base:'alphabetic',smooth:true,clip:undefined});

// A page's path carries the transforms its points were added under. Returns one
// transform and the path inside it. Strokes and paints need the current one.
function settle(path,now,free) {
  let at = identity, only, mixed = false;
  for (const [op,...v] of path) if (op === 'M') { if (finite(v)) at = v; } else if (!only) only = at; else if (!near(only,at)) mixed = true;
  const bare = ()=>path.filter(c=>c[0] !== 'M');
  if (!only) return {m:now,shape:[]};
  if (!mixed && (free || near(only,now))) return {m:only,shape:only === identity ? path : bare()};
  const back = invert(now);
  if (!back) return free ? {m:identity,shape:path} : undefined;
  return {m:now,shape:[['M',...back],...path.map(c=>c[0] === 'M' ? ['M',...times(back,c.slice(1))] : c)]};
}

export function createVector({image}) {
  const canvases = new Map(), paints = new Map(), images = new Map();
  let encoder = new VectorEncoder(), out = [], waiting = [], added = 0, forget = [], shownBefore = '';

  function picture(url) {
    const p = image(url);
    if (!p) return;
    let kept = images.get(p);
    if (!kept) {
      kept = {from:{key:'image '+url,w:p.cols,h:p.rows,data:Uint8ClampedArray.from(p.data)},kx:p.cols/p.width,ky:p.rows/p.height,width:p.width,height:p.height,clean:p.clean !== false};
      kept.from.opaque = noHoles(kept.from.data);
      if (images.size > 300) images.delete(images.keys().next().value);
      images.set(p,kept);
    }
    return kept;
  }
  // Something to draw from: a picture or another canvas.
  function source(from) {
    if (from?.canvas === undefined) return picture(from?.url);
    const c = canvases.get(from.canvas);
    return c && {from:{surface:from.canvas},kx:1,ky:1,width:c.w,height:c.h,clean:!c.tainted};
  }
  function ink(value,c) {
    if (typeof value === 'string') { const v = color(value) ?? [0,0,0,1]; return {color:v.slice(0,3),alpha:v[3]*c.state.alpha}; }
    const p = paints.get(value);
    if (!p) return;
    const {alpha} = c.state;
    if (p.kind !== 'pattern') return p.stops.length ? {paint:p,alpha} : undefined;
    const src = source(p.from);
    if (!src) return;
    if (!src.clean) c.tainted = true;
    const scale = [1/src.kx,0,0,1/src.ky,0,0];
    return {paint:{kind:'pattern',from:src.from,repeat:REPEAT[p.repeat] ?? 3,m:p.m || src.kx !== 1 || src.ky !== 1 ? times(p.m ?? identity,scale) : undefined},alpha};
  }

  const uses = (call,id)=>call.from?.surface === id || call.paint?.from?.surface === id;
  // What can still be seen. Read backward: once a canvas is covered, what was
  // drawn on it before only matters if something in between took a copy.
  function live(list) {
    const covered = new Set(), sized = new Set(), kept = [];
    for (let i = list.length-1; i >= 0; i--) {
      const call = list[i];
      // Its size still counts, covered or not.
      if (covered.has(call.surface) && (call.kind !== 'size' || sized.has(call.surface))) continue;
      if (call.kind === 'size') sized.add(call.surface); else sized.delete(call.surface);
      kept.push(call);
      if (call.covers) covered.add(call.surface);
      const used = call.from?.surface ?? call.paint?.from?.surface;
      if (used !== undefined) covered.delete(used);
    }
    return kept.reverse();
  }
  function add(id,c,call) {
    call = {surface:id,...call,clip:c.state.clip};
    // A clip can only make a call hide less.
    const before = c.opaque;
    call.covers = covers(c,call) && !call.clip;
    if (call.clip && !before) c.opaque = false;
    out.push(call);
    waiting.push(call);
    added += weight(call);
    if (waiting.length > MAX_WAITING && (waiting = live(waiting)).length > MAX_WAITING/2) catchUp();
  }
  // Whether a call hides all there was. Some canvases are known to have no holes,
  // so that copying one over another counts.
  const solid = new Set(['source-over','lighter','source-atop']);
  function covers(c,call) {
    const {kind,m,at,n,color:flat,paint:p,alpha,style,from} = call;
    let hides = false, whole = false;
    if (kind === 'size') hides = true;
    else if (kind === 'put') { whole = from.opaque; hides = !m[4] && !m[5] && n[0] <= 0 && n[1] <= 0 && n[2] >= c.w && n[3] >= c.h; }
    else if (kind === 'clear') hides = reaches(c,m,at,n[0],n[1]);
    else if (alpha >= .999 && style.mode === 'source-over') {
      if (kind === 'rect') whole = flat ? true : (p.kind === 'linear' || p.kind === 'conic') && (p.v[0] !== p.v[2] || p.v[1] !== p.v[3]) && p.stops.every(v=>v[1][3] >= .999);
      else if (from) { const s = from.surface === undefined ? from : canvases.get(from.surface); whole = s.opaque && from.surface !== call.surface && n[0] >= 0 && n[1] >= 0 && n[2] > 0 && n[3] > 0 && n[0]+n[2] <= s.w && n[1]+n[3] <= s.h; }
      hides = whole && reaches(c,m,at,...n.slice(-2));
    }
    if (hides) c.opaque = !!whole;
    else if (kind === 'clear' || (kind === 'put' && !whole) || (style && !solid.has(style.mode))) c.opaque = false;
    return hides;
  }
  function reaches(c,m,at,w,h) {
    if (m[1] || m[2]) return false;
    const x = m[0]*at[0]+m[4], y = m[3]*at[1]+m[5], X = x+m[0]*w, Y = y+m[3]*h;
    return Math.min(x,X) <= 0 && Math.min(y,Y) <= 0 && Math.max(x,X) >= c.w && Math.max(y,Y) >= c.h;
  }
  const noHoles = data=>{ for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false; return true; };
  // Raw pixels take room while they wait, so they count for more.
  const weight = call=>call.kind === 'put' ? 1+(call.from.w*call.from.h>>9) : 1;

  function resize(id,w,h) {
    const c = {w:Math.max(1,Math.min(MAX_SIDE,w|0)),h:Math.max(1,Math.min(MAX_SIDE,h|0)),state:fresh(),stack:[],tainted:false,pixels:canvases.get(id)?.pixels};
    canvases.delete(id);
    if (canvases.size >= MAX_CANVASES) drop(canvases.keys().next().value);
    canvases.set(id,c);
    forget = forget.filter(v=>v !== id);
    add(id,c,{kind:'size',n:[c.w,c.h]});
    return c;
  }
  function drop(id) {
    if (!canvases.has(id)) return;
    if (waiting.some(c=>uses(c,id))) catchUp();
    if (!out.some(c=>uses(c,id))) out = out.filter(c=>c.surface !== id);
    waiting = waiting.filter(c=>c.surface !== id);
    canvases.delete(id);
    forget.push(id);
  }

  const ops = {
    size(c,id,w,h) { resize(id,w,h); },
    set(c,id,k,v) { if (Object.hasOwn(c.state,k) && k !== 'm' && k !== 'clip') c.state[k] = v; },
    m(c,id,...m) { if (finite(m) && m.length === 6) c.state.m = m; },
    save(c) { if (c.stack.length < 512) c.stack.push({...c.state}); },
    restore(c) { const s = c.stack.pop(); if (s) c.state = s; },
    fill(c,id,path,even) { const p = ink(c.state.fill,c), at = p && settle(path,c.state.m,!p.paint); if (at) add(id,c,{kind:'fill',...at,...p,style:{mode:c.state.mode,even:!!even}}); },
    stroke(c,id,path) { const p = ink(c.state.stroke,c), at = p && settle(path,c.state.m,false), {mode,width,cap,join,miter,dash,dashAt} = c.state; if (at) add(id,c,{kind:'stroke',...at,...p,style:{mode,width,cap,join,miter,dash:[...dash],dashAt}}); },
    rect(c,id,x,y,w,h) { const p = ink(c.state.fill,c); if (p && finite([x,y,w,h])) add(id,c,{kind:'rect',m:c.state.m,at:[x,y],n:[w,h],...p,style:{mode:c.state.mode}}); },
    clear(c,id,x,y,w,h) { if (finite([x,y,w,h])) add(id,c,{kind:'clear',m:c.state.m,at:[x,y],n:[w,h]}); },
    clip(c,id,path,even) { const at = settle(path,c.state.m,true); c.state.clip = {parent:c.state.clip,...at,even:!!even}; },
    image(c,id,from,v) {
      const src = source(from);
      if (!src || !finite(v)) return;
      let sx = 0, sy = 0, sw = src.width, sh = src.height, dx, dy, dw, dh;
      if (v.length === 2) [dx,dy,dw,dh] = [v[0],v[1],sw,sh]; else if (v.length === 4) [dx,dy,dw,dh] = v; else [sx,sy,sw,sh,dx,dy,dw,dh] = v;
      if (!sw || !sh || !dw || !dh) return;
      if (!src.clean) c.tainted = true;
      add(id,c,{kind:src.from.surface === undefined ? 'image' : 'copy',m:c.state.m,at:[dx,dy],n:[sx*src.kx,sy*src.ky,sw*src.kx,sh*src.ky,dw,dh],from:src.from,alpha:c.state.alpha,style:{mode:c.state.mode,smooth:c.state.smooth}});
    },
    text(c,id,text,x,y,outline) {
      const p = ink(outline ? c.state.stroke : c.state.fill,c), {font,align,base,m} = c.state;
      if (p && finite([x,y]) && /\S/.test(text)) add(id,c,{kind:'text',m,at:[x,y],text:String(text).slice(0,300),n:[font],...p,style:{align,base}});
    },
  };

  // Draw what was put off. Same calls, same code as the viewer's.
  const plain = {mode:'source-over',cap:'butt',join:'miter',align:'left',base:'alphabetic',even:false,smooth:true,width:1,miter:10,dashAt:0,dash:[]};
  const pixelsOf = from=>from?.surface === undefined ? from : canvases.get(from.surface)?.pixels;
  function catchUp(many = waiting.length) {
    for (const call of waiting.splice(0,many)) {
      const c = canvases.get(call.surface);
      if (!c) continue;
      if (call.kind === 'size') { c.pixels = new Surface(call.n[0],call.n[1]); continue; }
      const m = call.m, [x,y] = call.at ?? [0,0];
      draw[call.kind === 'copy' ? 'image' : call.kind](c.pixels,{alpha:1,...call,m:[m[0],m[1],m[2],m[3],m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]],paintM:m,style:{...plain,...call.style},from:pixelsOf(call.from),paint:call.paint?.kind === 'pattern' ? {...call.paint,from:pixelsOf(call.paint.from)} : call.paint});
    }
  }

  return {
    /** Take a list of [canvas, operation, ...values]. */
    run(list) {
      for (const [id,op,...v] of list) {
        if (op === 'paint') {
          if (paints.size > 3000) paints.delete(paints.keys().next().value);
          const [kind,a,b,m] = v;
          paints.set(id,kind === 'pattern' ? {kind,from:a,repeat:b,m:m ?? undefined} : {kind,v:a,stops:(finite(a) ? b : []).map(([o,t])=>[o,color(t) ?? [0,0,0,0]]).sort((p,q)=>p[0]-q[0])});
          continue;
        }
        if (op === 'drop') { drop(id); continue; }
        const c = canvases.get(id) ?? resize(id,300,150);
        if (Object.hasOwn(ops,op)) ops[op](c,id,...v);
      }
    },
    read(id,x,y,w,h,into) {
      const c = canvases.get(id);
      if (!c) return true;
      // Another site's picture was drawn here, so its pixels stay private.
      if (c.tainted) return false;
      catchUp();
      const from = new Uint32Array(c.pixels.data.buffer), to = new Uint32Array(into.buffer,into.byteOffset,w*h), l = Math.max(0,-x), r = Math.min(w,c.w-x);
      if (r > l) for (let j = Math.max(0,-y); j < Math.min(h,c.h-y); j++) to.set(from.subarray((y+j)*c.w+x+l,(y+j)*c.w+x+r),j*w+l);
      return true;
    },
    write(id,x,y,w,h,from,[dx = 0,dy = 0,dw = w,dh = h] = []) {
      const c = canvases.get(id);
      if (!c || from.length < w*h*4) return;
      if (dw < 0) { dx += dw; dw = -dw; } if (dh < 0) { dy += dh; dh = -dh; }
      // Transforms, clips and blending do not touch raw pixels.
      const held = c.state;
      c.state = fresh();
      const data = Uint8ClampedArray.from(from.subarray(0,w*h*4));
      add(id,c,{kind:'put',m:[1,0,0,1,x,y],n:[dx,dy,dw,dh],from:{slot:1,w,h,data,opaque:noHoles(data)}});
      c.state = held;
    },
    png(id) { const c = canvases.get(id); if (!c || c.tainted) return c ? null : ''; catchUp(); return encodePng(c.pixels.data,c.w,c.h); },
    /** The next packet starts a new stream, for a viewer that came late or lost its place. */
    again() {
      catchUp();
      encoder = new VectorEncoder();
      out = []; forget = []; shownBefore = undefined;
      for (const [id,c] of canvases) {
        out.push({kind:'size',surface:id,n:[c.w,c.h],covers:true},{kind:'put',surface:id,m:identity,n:[0,0,c.w,c.h],from:{slot:1,w:c.w,h:c.h,data:c.pixels.data.slice()},covers:true});
        for (const w of c.pixels.words) out.push({kind:'text',surface:id,m:identity,at:[w.x,w.y],text:w.text,n:[w.size],color:w.color,style:{align:w.align,base:'middle'}});
      }
    },
    /** How large the first canvas on view is. */
    size(shown) { for (const [id,c] of canvases) if (shown(id)) return {width:c.w,height:c.h}; },
    /** One packet for everything drawn since the last, or nothing. */
    packet(shown) {
      const list = [...canvases.keys()].filter(shown), view = list.join();
      if (!out.length && !forget.length && view === shownBefore) return;
      const calls = live(out), busy = id=>calls.some(c=>c.surface === id || uses(c,id)), gone = forget.filter(id=>!busy(id));
      forget = forget.filter(busy);
      waiting = live(waiting);
      // A canvas that is never cleared has to be drawn some day, in case a script
      // looks at it. Do that a little at a time, as fast as new work arrives.
      let left = waiting.reduce((n,c)=>n+weight(c),0)-EASY, many = 0;
      for (let most = added*2; left > 0 && most > 0; many++) { const n = weight(waiting[many]); left -= n; most -= n; }
      if (many) catchUp(many);
      added = 0;
      out = [];
      shownBefore = view;
      return encoder.frame(calls,{shown:list,forget:gone});
    },
  };
}
