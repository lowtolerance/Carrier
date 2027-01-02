# Canvas by instruction

An experiment, January 2027. Carrier's script engine already listed what a page draws on a canvas, drew it on the server and sent pixels. Can the list go to the client instead?

Yes. Ordinary canvas drawing gets 3 to 60 times smaller than IDX1, at four times the pixels. A page that makes its own pixels gains only when those pixels follow a pattern.

## Results

640 x 400, 300 frames, the first 30 left out. Average bytes a frame, packets only: no framing or Base64.

| | Game | Chart.js | Particles | XOR | Fire |
| --- | ---: | ---: | ---: | ---: | ---: |
| **By instruction**, 640 x 400 | **39** | **88** | **1,970** | **16** | **21,635** |
| IDX1, 320 x 200, 252 fixed colors | 2,441 | 822 | 6,632 | 6,011 | 12,365 |
| Packed differences, 320 x 200 | 8,147 | 1,668 | 27,221 | 203 | 28,178 |
| Packed differences, 640 x 400 | 20,698 | 3,939 | 94,260 | 761 | 37,610 |
| Largest packet after the start | 124 | 1,416 | 2,147 | 16 | 37,502 |
| Start: first 30 frames together | 2,173 | 4,713 | 15,344 | 11,478 | 47,338 |
| Color error against Chromium | 0.08% | 0.05% | 0.86% | 0 | 0 |
| Pixels visibly off, worst frame | 0.04% | 0.1% | 0 | 0 | 0 |
| Server, ms a frame, pixels before | 38 | 63 | 102 | 4 | 29 |
| Server, ms a frame, by instruction | 1.4 | 4.3 | 106 | 2.3 | 11 |
| Drawing at the client, ms | 35 | 57 | 118 | 1.4 | 23 |

- **Packed differences** are what changed since the last frame, through Deflate with its 32 KB memory.
- **Visibly off** means more than 24 of 255 in some channel. Words are left out of both pictures, because Carrier keeps them as words.
- Against Carrier's own rasterizer, at the 320 x 200 it shows, the error is at most 0.012%. So nearly all of the error against Chromium was there before.
- Times are from one shared two-core machine and move by a third from run to run.

**In a terminal today**, block characters at 100 x 50 take 101 KB a second for the game, 26 for the chart, 89 for the particles, 1,069 for XOR and 187 for the fire. That is a far coarser picture, so it is not in the table.

## The pages

- **Game.** Scrolling hills, turning coins, a jumping hero, sparks and a score. Written for this.
- **Chart.js 4.6.5**, unmodified: two lines and 60 bars, with a new reading every six frames.
- **Particles.** 400 glowing dots, each with a new gradient in every frame. Never cleared, only dimmed, so mistakes would pile up.
- **XOR.** Raw pixels, one pattern, moving colors. Only the colors are sent.
- **Fire.** Raw pixels with chance in every one. There is nothing to describe, so this is lossless pixels. IDX1 is smaller because it rounds colors.

## How it works

`src/engine/page/vector.js` turns the page's list into calls that each say all they need. RBI's encoder compares them with the last frame's. Covered drawing is dropped.

**Scripts can still read pixels back.** The server keeps what it has not drawn and draws it when a script asks. A canvas that gets cleared or painted over costs nothing until then. One that never is, like the particles, is drawn on the server bit by bit, which is why its server time does not fall. Pictures from other sites stay unreadable, as before.

`test/vector.test.js` scribbles at random on three canvases that draw on each other and compares every picture and every reading with the rasterizer's.

## Limits

- **Nothing draws this in a terminal yet.** Relay would need a native VECTOR1 renderer. Until then `canvas: 'vector'` has Carrier play its own packets, on the caller's thread, which costs more than pixels do. Leave it off on a board.
- Packets from the fast engine are checked before they are drawn, but not for how long they take to draw.
- No shadows or filters, as before. No WebGL.
- Carrier's frame rate has not changed. Pages are still told about 30 frames a second at most.

## Run it

    npm install
    node experiments/canvas-by-instruction/measure.mjs game chart
    node experiments/canvas-by-instruction/measure.mjs --idx1 path/to/Relay/indexed/index.mjs --out pictures

With Playwright installed beside it, the script also compares with Chromium.
