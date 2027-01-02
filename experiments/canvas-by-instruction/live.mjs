// Canvas pages, live in Relay: node live.mjs [--port 2323] [--host 127.0.0.1]
// Connect with Raw TCP and the TAF Auto profile. Needs a Relay that lists VECTOR1.
import {createServer as listen} from 'node:net';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {parseArgs} from 'node:util';
import * as wire from '@lowtolerance/rbi/transport';
import {createNet} from '../../src/engine/net.js';
import {createEngines} from '../../src/engine/page/engines.js';
import {createDecoder} from '../../src/engine/decoder.js';
import {runPage} from '../../src/engine/page/host.js';

const {values:flags} = parseArgs({options:{port:{type:'string',default:'0'},host:{type:'string',default:'127.0.0.1'}}});
const PAGES = [['bricks','Bricks. Arrows or A and D, space to serve'],['game','A side-scroller that plays itself'],['chart','Chart.js'],['particles','Particles'],['xor','XOR'],['fire','Fire']];
const need = createRequire(import.meta.url), source = name=>readFileSync(new URL('./pages/'+name,import.meta.url),'utf8');
// Long runs here. The measured pages stop after 300 frames.
const files = createServer((q,r)=>{ const name = q.url.slice(1).split('?')[0]; try { const body = name === 'chart.js' ? readFileSync(need.resolve('chart.js').replace(/chart\.\w+$/,'chart.umd.js')) : source(name).replace('const FRAMES = 300','const FRAMES = 1e9'); r.setHeader('content-type',name.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(body); } catch { r.statusCode = 404; r.end(); } });
await new Promise(r=>files.listen(0,'127.0.0.1',r));
const base = 'http://127.0.0.1:'+files.address().port+'/', engines = createEngines({kind:'fast'}), decoder = createDecoder();
const CODES = {A:['ArrowUp',38],B:['ArrowDown',40],C:['ArrowRight',39],D:['ArrowLeft',37]};
let session = Date.now()%1e9+1|0;

const server = listen(socket=>{
  socket.setNoDelay(true);
  const say = s=>{ if (!socket.destroyed) socket.write(s); };
  let text = '', ready = false, cols = 80, rows = 25, page, id, seq = 0, open = false, held = [], shape = '', jam = false, lost = false, sent = 0, count = 0, tick;
  const taps = new Map();

  const menu = ()=>{ stop(); say('\x1b[0m\x1b[2J\x1b[H\r\n  Canvas by instruction\r\n\r\n'+PAGES.map(([,t],i)=>'  '+(i+1)+'  '+t+'\r\n').join('')+'\r\n  Q  Quit\r\n\r\n  During a page, Esc comes back here.\r\n'); };
  const again = ()=>{ lost = true; page?.send('again'); };
  function stop() { clearInterval(tick); page?.stop(); page = undefined; if (id) say(wire.end(id)); id = undefined; open = false; held = []; shape = ''; jam = lost = false; for (const t of taps.values()) clearTimeout(t); taps.clear(); }
  function begin({width,height}) {
    // As large as it fits, centered, with a line left for the numbers. Cells are twice as tall as wide.
    const room = rows-1, k = Math.min(cols/(width/8),room/(height/16)), w = Math.max(1,Math.round(width/8*k)), h = Math.max(1,Math.round(height/16*k));
    shape = width+'x'+height; id = ++session; seq = 0; open = lost = false; held = [];
    say('\x1b[0m\x1b[2J\x1b[H'+wire.setup({vector:1,at:[cols-w>>1,room-h>>1,w,h],back:page.white ? 0xffffff : 0},[],id));
  }
  function put(packet) { const s = wire.frame(packet,id,++seq); sent += s.length; count++; say(s); }
  function start(name) {
    stop();
    say('\x1b[0m\x1b[2J');
    const mine = page = runPage({net:createNet({allowPrivate:true}),page:{url:base+name+'.html'},source:source(name+'.html'),policy:{inline:true,allows:()=>true},viewport:{width:cols*8,height:rows*16},agent:'Carrier',local:[],session:[],shows:()=>true,engines,decode:(b,w)=>decoder.decode(b,w),
      canvas:'vector',frameGap:16,limits:{frameMs:1,totalMs:1e12},onPage() {},onGo() {},onEvent(k,v) { if (k === 'stopped' || (k === 'log' && v[0] === 'error')) console.log(name,k,v); },
      onVector(packet,size) {
        if (page !== mine || jam || (lost && !size.fresh)) return;
        // A slow line gets a fresh start once it is clear, not a growing queue.
        if (socket.writableLength > 1<<20) { jam = true; socket.once('drain',()=>{ jam = false; again(); }); return; }
        if (size.fresh) begin(size); else if (shape !== size.width+'x'+size.height) return again();
        if (open) put(packet); else held.push(packet);
      }});
    mine.white = name === 'chart';
    tick = setInterval(()=>{ if (open) say('\x1b['+rows+';1H\x1b[0;2m '+count+' pictures a second, '+(sent/1024).toFixed(1)+' KB a second. Esc: menu\x1b[K'); sent = count = 0; },1000);
  }
  function key(code,name,which,up) { page?.send('hold',{key:name,code,which,up}); }
  // Without key releases, a press lasts a moment.
  function tap(code,name,which) { clearTimeout(taps.get(code)); key(code,name,which,false); taps.set(code,setTimeout(()=>{ taps.delete(code); key(code,name,which,true); },140)); }
  function typed(c,up) {
    if (c === '\x1b') { if (!up) menu(); return; }
    if (!page) { if (up) return; const n = +c; if (n >= 1 && n <= PAGES.length) start(PAGES[n-1][0]); else if (/q/i.test(c)) { stop(); socket.end('\x1b[<u\x1b[2J\x1b[HBye.\r\n'); } return; }
    const code = c === ' ' ? 'Space' : /[a-z]/i.test(c) ? 'Key'+c.toUpperCase() : /\d/.test(c) ? 'Digit'+c : c, which = c.toUpperCase().charCodeAt(0);
    if (up === undefined) tap(code,c,which); else key(code,c,which,up);
  }
  socket.on('data',d=>{
    text = (text+d.toString('latin1')).slice(-65536);
    for (;;) {
      const at = text.indexOf('\x1b');
      if (at > 0 || (at < 0 && text)) { const plain = at < 0 ? text : text.slice(0,at); text = at < 0 ? '' : text.slice(at); for (const c of plain) typed(c); continue; }
      if (at < 0) return;
      let m;
      if (/^\x1b[P_]/.test(text)) {
        const end = text.indexOf('\x1b\\'); if (end < 0) return;
        const whole = text.slice(0,end+2); text = text.slice(end+2);
        if (whole[1] === 'P') { if (!ready) { if (!wire.advertised(whole) || !/ VECTOR1[ \x1b]/.test(whole)) return void socket.end('This needs a Relay that lists VECTOR1, with the TAF Auto profile.\r\n'); ready = true; clearTimeout(wait); say('\x1b[>11u\x1b[18t'); menu(); } continue; }
        const got = wire.reply(whole);
        if (!got || got.session !== id) continue;
        if (got.type === 'ready') { open = true; for (const p of held.splice(0)) put(p); }
        else { console.log('The viewer lost its place at',got.sequence); open = false; again(); }
      } else if ((m = /^\x1b\[([\d;:]*)([A-Za-z~])/.exec(text))) {
        text = text.slice(m[0].length);
        const v = m[1].split(';'), event = +(v[1]?.split(':')[1] ?? 0), up = event ? event === 3 : undefined;
        if (m[2] === 't' && v[0] === '8') { rows = +v[1] || rows; cols = +v[2] || cols; if (!page) menu(); }
        else if (m[2] === 'u') typed(String.fromCodePoint(Math.min(0x10ffff,parseInt(v[0]) || 0)),up ?? false);
        else if (CODES[m[2]] && page) { const [name,which] = CODES[m[2]]; if (up === undefined) tap(name,name,which); else key(name,name,which,up); }
      } else if (text.length < 2 || /^\x1b\[[\d;:]*$/.test(text)) { if (text === '\x1b') { const was = text; setTimeout(()=>{ if (text === was) { text = ''; typed('\x1b'); } },60); } return; }
      else text = text.slice(1);
    }
  });
  const wait = setTimeout(()=>{ if (!ready) socket.end('This needs Relay with the TAF Auto profile.\r\n'); },4000);
  socket.on('error',()=>socket.destroy());
  socket.on('close',()=>{ clearTimeout(wait); stop(); });
  say(wire.probe);
});
server.listen(+flags.port,flags.host,()=>console.log('Relay, Raw TCP, '+flags.host+', port '+server.address().port+', TAF Auto. Ctrl+C stops.'));
