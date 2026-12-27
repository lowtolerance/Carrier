// All menu text is literal. Strip controls before drawing page-supplied titles,
// labels and destinations outside the document.
export const singleLine = value => String(value ?? '').replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}\p{Cs}]/gu,' ')
const caption = value => singleLine(value).replace(/\s+/g,' ').trim()

// Do not walk arbitrary hidden descendants for a label, especially controls
// inside a linked card. Bound both the number of stops and work per caption.
function title(root) {
  let text = '', budget = 256
  function read(node) {
    if (--budget < 0 || text.length >= 160) return
    if (node.text !== undefined) { text += node.text.slice(0,160); return }
    const s = node.style
    if (s?.hidden || s?.hiddenText || s?.visible === false || node.attrs?.['aria-hidden']==='true' ||
        /^(script|style|textarea|select|input|template)$/.test(node.tag)) return
    if (node.tag === 'img') text += (node.attrs.alt ?? '').slice(0,160)
    if (node.tag === 'br') text += ' '
    for (const child of node.children ?? []) {
      if (budget <= 0 || text.length >= 160) break
      read(child)
    }
  }
  read(root)
  return caption(text.slice(0,160)) || caption(root.attrs?.['aria-label']?.slice(0,160))
}

// Store the original node, never an offset into the next layout. Selection
// just reveals a link. Following it still takes the usual activation path.
export function pageIndex(laid) {
  const items = []
  if (!laid) return items
  for (const {node,y} of laid.marks) {
    if (!/^h[1-6]$/.test(node.tag) || y >= laid.height || node.style?.visible === false) continue
    const name = title(node)
    if (name) items.push({node,y,label:node.tag.toUpperCase()+'   '+name})
    if (items.length === 512) break
  }
  for (const target of laid.targets) {
    if (target.kind !== 'link') continue
    const href = caption(target.href.slice(0,256))
    items.push({node:target.node,y:target.rects[0].y,link:true,label:'Link '+(title(target.node) || href),href})
    if (items.length === 2048) break
  }
  return items.sort((a,b)=>a.y-b.y)
}

// Keep the active tab visible at 24 columns even with twelve tabs open.
// The pointer router uses exactly the same coordinates as the painter.
export function tabLayout(width,count,active) {
  const room = width-6 // new and close buttons
  const overflow = count*10 > room
  const visible = Math.min(count,Math.floor((room-(overflow ? 4 : 0))/10))
  const first = Math.max(0,Math.min(count-visible,active-Math.floor(visible/2)))
  const each = Math.min(30,Math.floor((room-(overflow ? 4 : 0))/visible))
  const start = overflow ? 2 : 0
  return {first,visible,each,start,hit(col) {
    if (col >= room) return col < room+3 ? 'new' : 'close'
    if (overflow && col < start) return (first+count-1)%count
    if (overflow && col >= room-2) return (first+visible)%count
    const n = Math.floor((col-start)/each)
    if (n >= 0 && n < visible) return first+n
  }}
}

// Resolve only internal, read-only views. Never interpret a destination as an
// address, search query or about: action (including bookmark removal).
export function carrierStart(destination, fallback) {
  if (destination === undefined) return fallback
  switch (destination) {
    case '/carrier/help': return 'about:help'
    case '/carrier/history': return 'about:history'
    case '/carrier/bookmarks': return 'about:bookmarks'
    default: return 'about:home' // /carrier, /carrier/directory or unavailable
  }
}
