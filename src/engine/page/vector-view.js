// Plays a page's VECTOR1 packets into the same small pictures the rasterizer
// makes, for callers that cannot draw the packets themselves.
import {Player} from '@lowtolerance/rbi/vector';
import {shrink} from './raster.js';

export function createView() {
  const player = new Player();
  return packet=>{
    const {surfaces,shown} = player.frame(packet);
    return shown.filter(id=>surfaces.has(id)).map(id=>{ const s = surfaces.get(id); return {id,width:s.w,height:s.h,...shrink(s.data,s.w,s.h),words:s.words.slice(-1500)}; });
  };
}
