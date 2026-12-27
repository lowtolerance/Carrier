// Carrier's own pages use the same HTML and CSS engine as a website.
// CSS media queries see eight pixels per column, after the scrollbar.
import {escapeHTML as e} from './engine/html.js';
import {truncate} from '@lowtolerance/taf/term/width';

const STYLE = `<style>
body{background:#091422;color:#dae8f6;margin:0 auto;max-width:110ch;padding:0 2ch}
a{color:#59e2ce} b,.k{color:#ffbf69} .dim{color:#8da6bf}
h1,h2{font-size:18px;color:#59e2ce;padding-left:1ch;border-left:3px solid #ffbf69;background:#122b3d}
h1{margin:16px 0} h2{margin:0}
table{margin:0} td{padding:0 1ch 0 0}
.logo,.compact,.tag,.hint,nav{text-align:center}
.logo{margin:16px 0 0;color:#59e2ce} .crest{color:#b6fff1} .base{color:#36b6b0}
.compact{display:none} .tag,.hint{margin:0;color:#8da6bf}
form{margin:16px 0;display:grid;grid-template-columns:1fr 6ch;column-gap:1ch} input{width:100%}
button{background:#59e2ce;color:#091422}
.groups,.saved,.guide{display:grid;grid-template-columns:repeat(auto-fit,minmax(24ch,1fr));gap:16px 1ch}
ul{list-style:none;padding:0 0 0 1ch;margin:0}
.saved{row-gap:0;margin-bottom:16px}
.groups a,.saved a{color:#dae8f6;text-decoration:none}
nav{display:flex;justify-content:center;flex-wrap:wrap;column-gap:3ch;margin:16px 0} nav a{white-space:nowrap;text-decoration:none}
.guide{grid-template-columns:repeat(auto-fit,minmax(36ch,1fr))}
.guide td{padding-left:1ch;padding-right:0}
.entry{margin:0 0 16px;padding-left:1ch;border-left:2px solid #2b5469}
.messages{margin:0;white-space:pre-wrap}
.remove{color:#ffbf69;padding-left:1ch}
@media(max-width:575px){.wave,.hint{display:none} body{padding:0 1ch}}
@media(max-width:383px){
  .logo,.tag{display:none} .compact{display:block;margin:0;border:0;padding:0}
  .groups,.saved,.guide{display:block} .guide section{margin-bottom:16px} .guide td{padding-left:0;padding-right:1ch}
  nav{column-gap:1ch}
}
@media(max-width:287px){
  .guide table,.guide tbody,.guide tr{display:block} .guide td{display:inline}
}
</style>`;
const page = (title,body)=>'<!doctype html><title>'+e(title)+'</title>'+STYLE+body;

// The wave and wordmark use only CP437 blocks. Both collapse on narrow screens.
const LOGO = `<pre class=logo><b class=wave>       ▄█▄       </b><span class=crest>▄▀▀▀ ▄▀▀▄ █▀▀▄ █▀▀▄ ▀█▀ █▀▀▀ █▀▀▄</span><b class=wave>       ▄█▄       </b>
<b class=wave>──▄▄█▄█▀ ▀█▄█──  </b>█    █▀▀█ █▀█▀ █▀█▀  █  █▀▀  █▀█▀<b class=wave>  ──█▄█▀ ▀█▄█▄▄──</b>
<b class=wave>    ▀█▀    ▀     </b><span class=base> ▀▀▀ ▀  ▀ ▀  ▀ ▀  ▀ ▀▀▀ ▀▀▀▀ ▀  ▀</span><b class=wave>     ▀    ▀█▀    </b></pre>
<h1 class=compact>─<b>▄█▄</b>─ CARRIER ─<b>▄█▄</b>─</h1>
<p class=tag>A web browser made of text.</p>`;

export const places = [
  ['Reading',[['https://text.npr.org/','NPR, text edition'],['https://lite.cnn.com/','CNN Lite'],['https://news.ycombinator.com/','Hacker News'],['https://en.wikipedia.org/','Wikipedia']]],
  ['The old web',[['http://info.cern.ch/','The first website'],['http://www.textfiles.com/','textfiles.com'],['https://16colo.rs/','16colo.rs artpacks'],['https://wiby.me/','Wiby, small-site search']]],
  ['Off the web',[['gopher://gopher.floodgap.com/','Floodgap Gopher'],['gopher://sdf.org/','SDF Gopher'],['gemini://geminiprotocol.net/','Project Gemini']]],
];

const link = (href,name)=>'<a href="'+e(href)+'">'+e(name || href)+'</a>';
const hint = '<p class=hint><b>Tab</b> selects a link. <b>Enter</b> opens it. <b>F</b> labels visible links.</p>';
const shortcuts = '<nav><a href="about:bookmarks"><b>L</b> Bookmarks</a> <a href="about:history"><b>Y</b> History</a> <a href="about:help"><b>?</b> Keys</a></nav>';

export function home({bookmarks,start = places}) {
  const saved = bookmarks.length ? '<h2>Bookmarks</h2><ul class=saved>'+bookmarks.slice(0,12)
    .map(b=>'<li>'+link(b.url,truncate(b.title || b.url,20))+'</li>').join('')+'</ul>' : '';
  const groups = start.map(([name,items])=>'<section><h2>'+e(name)+'</h2><ul>'+
    items.map(([href,label])=>'<li>'+link(href,label)+'</li>').join('')+'</ul></section>').join('');
  return page('Carrier',LOGO+
    '<form action="about:go"><input name=q size=44 autofocus placeholder="URL / search"> <button>Go</button></form>'+
    saved+'<div class=groups>'+groups+'</div>'+shortcuts+(bookmarks.length ? '' : hint));
}

export const keys = [
  ['Getting started',[
    ['A','Open Actions'],['G','Address or search'],['Tab','Next link or field'],['Shift+Tab','Previous link or field'],
    ['Enter','Open or edit'],['Esc','Stop or leave a field'],['Q','Quit Carrier']
  ]],
  ['Find and read',[
    ['.','Search headings and links'],['F','Label links and type a label'],['/','Find text on this page'],
    ['N / P','Next or previous match'],['V','Toggle reader view'],['C','Toggle plain colors'],['U','Show source']
  ]],
  ['Going places',[
    ['Backspace','Back'],['+','Forward'],['R','Reload'],['H','Home'],['D','Add or remove a bookmark'],
    ['L','Bookmarks'],['Y','History for this visit']
  ]],
  ['Moving',[
    ['Up / Down','Scroll a line'],['Space / PgDn','Next screen'],['B / PgUp','Previous screen'],
    ['Home / End','Top or bottom'],['Left / Right','Scroll sideways']
  ]],
  ['Tabs',[
    ['T','New tab'],['W','Close tab'],['[ / ]','Previous or next tab'],['O','Open link in a new tab']
  ]],
  ['Pictures',[
    ['I','Toggle pictures'],['Z','View a picture full screen'],['Arrows','Change picture'],['Esc','Return to the page']
  ]],
  ['Scripts and files',[
    ['J','Toggle page scripts'],['K','See script messages'],['X','Toggle fast scripts if allowed'],
    ['M','Send keys to the page until Esc'],['S','Save the file if allowed']
  ]],
];

export function help({hosted = false,articleCopy = false} = {}) {
  const sections = hosted ? keys.slice(0,-1) : keys;
  const groups = sections.map(([name,list])=>'<section><h2>'+e(name)+'</h2><table>'+
    list.map(([key,action])=>'<tr><td class=k>'+e(key)+'</td><td>'+e(action)+'</td></tr>').join('')+
    '</table></section>').join('');
  const policy = hosted ? 'This host accepts HTTPS reading requests only. Scripts and downloads are off. Avoid logins. History clears on exit.'
    : 'Open web pages, text, JSON, ANSI art, PNG, JPEG and GIF pictures, or browse Gopher, Gemini and Finger.';
  return page('Keys','<h1>Keys</h1><div class=guide>'+groups+'</div>'+
    (articleCopy ? '<p><b>E</b> Offer a text copy of the article and exit to Reader.</p>' : '')+
    '<p class=dim>'+policy+'</p>');
}

export function list(title,items,empty,remove) {
  const entries = items.map((b,i)=>'<div class=entry>'+link(b.url,b.title)+
    (remove ? ' <a class=remove href="about:bookmarks?remove='+i+'">Remove</a>' : '')+
    (b.title && b.title !== b.url ? '<div class=dim>'+e(b.url)+'</div>' : '')+'</div>').join('');
  return page(title,'<h1>'+e(title)+'</h1>'+(entries || '<p class=dim>'+e(empty)+'</p>'));
}

export const failure = (error,url,retry = true)=>page(error.message,
  '<h1>'+e(error.message)+'</h1><p>'+e(error.detail ?? 'Something went wrong while opening this page.')+'</p>'+
  '<p class=dim>'+e(url)+'</p><p class=dim>'+(retry ? link(url,'Try again')+' / ' : '')+
  '<b>G</b> Address / <b>H</b> Home</p>');

export function file({name,type,data},url,canSave) {
  const bytes = data.length;
  const size = bytes < 1024 ? bytes+' bytes' : bytes < 1048576 ?
    (bytes/1024).toFixed(1)+' KB' : (bytes/1048576).toFixed(1)+' MB';
  return page(name,'<h1>'+e(name)+'</h1><div class=entry><b>File type</b> '+e(type || 'unknown')+
    '<br><b>Size</b> '+size+'<div class=dim>'+e(url)+'</div></div>'+
    (canSave ? link('about:save','Save file') : '<p>Saving files is turned off here.</p>'));
}

export function log(title,lines,on) {
  const empty = !on ? 'Page scripts are off.' : lines ? 'Nothing reported.' : 'This page has no scripts.';
  const messages = lines?.map(([level,text])=>'<pre class=messages><b>'+e(level)+'</b> '+e(text)+'</pre>').join('');
  return page('Script messages','<h1>Script messages</h1><p class=dim>'+e(title)+'</p>'+
    (messages || '<p>'+empty+'</p>'));
}

const PAPER = 'background:#091422;color:#dae8f6';
export const plain = (title,text)=>'<!doctype html><title>'+e(title)+'</title><style>body{margin:0 8px;'+PAPER+'}pre{margin:0;white-space:pre-wrap}</style><pre>'+e(text)+'</pre>';
export const picture = (title,url)=>'<!doctype html><title>'+e(title)+'</title><style>body{margin:0;'+PAPER+';text-align:center}img{max-width:100%}</style><img src="'+e(url)+'" alt="'+e(title)+'">';
