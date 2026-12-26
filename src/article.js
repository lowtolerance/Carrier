// Copy only the prose of an already styled HTML article. Never re-read the
// source, resolve links or look at a field's current (or default) value.
import {walk} from './engine/html.js';

const omit = new Set(('nav aside footer form input select option button textarea label output script style template iframe object embed canvas svg math audio video img picture details dialog noscript').split(' '));
const blocked = n => !n.style || n.style.hidden || !n.style.visible || n.style.hiddenText ||
  n.style.size < 2 || n.attrs.hidden !== undefined || n.attrs['aria-hidden'] === 'true' ||
  n.attrs.contenteditable !== undefined || omit.has(n.tag);

export function articleCopy(browser) {
  const p = browser.page;
  if (!p?.laid || browser.loading || browser.mode !== 'page' || !p.scriptable ||
      p.internal || p.scripted || !p.url.startsWith('https:') || p.status !== 200 ||
      p.cut || p.doc.truncated || p.laid.truncated) return;
  const blocks = [];
  let article, main;
  walk(p.doc.body,n=>{
    if (!n.tag || blocked(n)) return false;
    if (n.tag === 'article' || n.attrs.role === 'article') article ??= n;
    if (n.tag === 'main' || n.attrs.role === 'main') main ??= n;
  });
  const prose = new WeakMap();
  walk(article ?? main ?? p.doc.body,n=>{
    let block = prose.get(n.parent);
    if (n.text !== undefined) {
      if (block) block.push(n.text);
      return;
    }
    if (blocked(n)) return false;
    if (/^(p|h[1-6]|li|blockquote|pre)$/.test(n.tag)) {
      block = [];
      blocks.push(block);
    } else if (n.tag === 'br') block?.push(' ');
    if (block) prose.set(n,block);
  });
  const text = blocks.map(parts=>parts.join('')
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}|]/gu,' ')
    .replace(/\s+/gu,' ').trim())
    .filter(Boolean).join('\n\n')
    .replace(/\S+/g,word=>/:\/\/|www\.|[?#].*=/i.test(word) ? '[link]' : word);
  if (!text || [...text].length > 32000) return;
  return {type:'text/plain',text};
}
