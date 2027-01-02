// The same picture for the same frame number, whoever runs it.
let seed = 7;
Math.random = ()=>(seed = seed*48271%2147483647)/2147483647;
const FRAMES = location.search === "?long" ? 1e9 : 300;
function play(draw) {
  let n = 0;
  (function next() { document.title = n; draw(n++); if (n < FRAMES) requestAnimationFrame(next); else console.log('done'); })();
}
