import {singleLine} from './navigation.js';

// A fullscreen view of pictures already drawn on this page. Only the host
// decides whether TAF sends pixels or keeps the Bitmap's half-block fallback.
function bitmap({image:{cols,rows,data},under}) {
  // The decoder can return more samples than TAF permits for one bitmap.
  const scale = Math.min(1,8192/cols,8192/rows,Math.sqrt(524288/(cols*rows)));
  const width = Math.max(1,Math.floor(cols*scale)), height = Math.max(1,Math.floor(rows*scale));
  const pixels = new Uint16Array(width*height);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y+.5)*rows/height)*cols;
    for (let x = 0; x < width; x++) {
      const i = (row+Math.floor((x+.5)*cols/width))*4, alpha = data[i+3]/255;
      const r = Math.round(data[i]*alpha+under[0]*(1-alpha));
      const g = Math.round(data[i+1]*alpha+under[1]*(1-alpha));
      const b = Math.round(data[i+2]*alpha+under[2]*(1-alpha));
      pixels[y*width+x] = (r>>3)<<11 | (g>>2)<<5 | b>>3;
    }
  }
  return {width,height,pixels};
}

export function createGallery() {
  let owner, items, index, frame;
  function close() { owner = items = frame = undefined; }
  return {
    open(page,height,point) {
      const list = page?.laid?.pictures;
      if (!list?.length) return false;
      let first;
      if (point) {
        first = list.findLast(p=>point.x >= p.x && point.x < p.x+p.cw && point.y >= p.y && point.y < p.y+p.ch);
        if (!first) return false;
      } else {
        const focus = page.focus && page.laid.targets.find(t=>t.node === page.focus)?.id;
        const visible = p=>p.y+p.ch > page.scroll && p.y < page.scroll+height;
        first = (focus && list.find(p=>p.link === focus && visible(p))) ??
          list.find(p=>p.y+p.ch > page.scroll) ?? list.at(-1);
      }
      // One stop per decoded source, even for repeated icons. Use the selected
      // instance's background and caption for images placed more than once.
      const unique = new Map();
      for (const p of list) if (!unique.has(p.image) || p === first) unique.set(p.image,p);
      items = [...unique.values()];
      owner = page;
      index = items.indexOf(first);
      frame = undefined;
      return true;
    },
    active(page) {
      if (owner !== page || owner?.life?.signal.aborted || !owner?.laid?.pictures?.length) close();
      return !!owner;
    },
    step(by) {
      if (!items || items.length === 1) return;
      index = (index+by+items.length)%items.length;
      frame = undefined;
    },
    close,
    frame() { return frame ??= bitmap(items[index]); },
    describe() {
      if (!items) return '';
      const {alt,width,height} = items[index];
      const label = singleLine(alt).trim();
      return 'Image '+(index+1)+' of '+items.length+'. '+(label ? label+'. ' : '')+width+' by '+height+'. '+
        (items.length > 1 ? 'Use the arrow keys to browse. ' : '')+'Esc returns to the page.';
    },
  };
}
