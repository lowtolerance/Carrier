# Carrier

A web browser made of text. It has its own HTML parser, CSS engine, layout and image decoders in plain JavaScript, and runs page scripts in a sealed copy of QuickJS. There is nothing to install and no Chrome behind it. The same app runs in a terminal, over SSH or Telnet, and in a browser window. Built with [TAF](https://github.com/lowtolerance/TAF).

## Browse

You need Node.js 22.5 or newer, and git.

```sh
npm install
npm start                                        # in this terminal
npm start -- https://news.ycombinator.com
npm run web                                      # in a browser window, at http://127.0.0.1:3000
```

| Option | Effect |
| --- | --- |
| `--detect` | Ask the local terminal which graphics and input features it supports before browsing |
| `--local` | Open pages on this computer and your home network |
| `--fast` | Start with [fast scripts](#fast-scripts) |
| `--downloads <folder>` | Allow saving files to this folder |
| `--no-pictures` | Start with pictures off |

Press `G` for an address, `A` to search actions or `?` for the keys. Tab picks a link and Enter opens it. `F` labels the links on screen. The mouse works too.

### Reading a long page

- Press `.` and type part of a heading, link label or destination. Up and Down move through matches. Enter jumps to a heading or selects a link so you can check its destination. A second Enter follows the selected link. Esc closes the index.
- Press `/` to find text and `N` or `P` to move between matches. Each page keeps its own search when you switch tabs. Use `V` for reader view.
- Press `Z` to enlarge a picture that has already loaded. Use the arrow keys or mouse wheel to browse the other pictures, then Esc or a click to return. Click an unlinked picture to enlarge it directly. Linked pictures still follow their links.
- Where the host allows drag, pull the page to pan or drag the scrollbar to jump. The arrow keys, Page Up, Page Down, Home and End work without a pointer.

## What it does

- **Scripts:** modern JavaScript with modules, `fetch`, timers, storage, history, events, custom elements and shadow DOM. React, Vue, Angular, Svelte, Lit, jQuery and other TodoMVC builds run unmodified
- **Canvas:** the 2D API, animated at about 15 frames a second. Text drawn on a canvas appears as real characters. Press Enter on a canvas, or click it, to give it the keyboard. Esc takes it back
- **Live pages:** WebSockets and server-sent events
- **Pages:** the CSS cascade with variables and media queries, floats, tables, flex rows, grids, lists, forms, frames as links, `<details>`
- **Pictures:** PNG, JPEG and GIF decoded on a separate thread, with inline blocks and an optional fullscreen pixel view
- **Other files:** text, JSON, and ANSI art with SAUCE credits
- **Other networks:** Gopher, Gemini and Finger
- **Browsing:** tabs, history, bookmarks, find, forms with GET and POST, cookies for the visit, reader view, page source

## Fast scripts

```sh
npm start -- https://example.com --fast
```

Press `X` to switch at any time. The page then runs on V8, Node's own compiler, in a separate process. Measured here against the sealed engine: number crunching 17 times faster, selector lookups 15 times, building elements 3 times. It also adds WebAssembly.

**The trade-off is trust.** The sealed engine cannot name anything outside itself. The fast one is held in by its process: no files, no child processes, no environment variables, and no compiling code outside the page. Node 25 and newer also deny it the network on every system, and so does Linux with `unshare` on older versions. On Windows or macOS with Node 22 or 24, a page that broke out of V8 could still reach the network. Use it on your own computer. For a board, stay with the sealed engine unless you have weighed that. Hosts opt in with `allowFast: true`, or `engine: 'fast'` to start there.

## What it does not do

- Scripts have no WebGL, web workers, streaming responses or `crypto.subtle`. Canvas shadows and filters are ignored. Element sizes and positions are rough guesses, so pages that measure their own layout can misbehave. Expect some large sites to fail. Press `K` to see what a page's scripts reported.
- Scripts normally run in an interpreter, many times slower than Chrome. See [fast scripts](#fast-scripts).
- It does not show WebP, AVIF or SVG pictures, web fonts, background pictures or anything positioned on top of the page.
- It does not upload files or play sound and video. Media becomes a link.
- Layout runs on the caller's thread. Scripts and pictures do not. Real article pages took up to about 0.3 seconds on a small server.

## Put it on a board

Pass a `web` service to the app. Every setting is optional.

```js
import { carrier } from 'taf-carrier'

await runApp(session, carrier, {
  preferences,                       // a TAF settings handle, keeps bookmarks
  web: {
    home: 'nightline://welcome',
    encoding: 'cp437', blocks: 'half',        // for classic terminals
    schemes: {
      async nightline(url, {signal}) {        // your own pages, written as HTML
        return {type: 'text/html', body: await boardPage(url, signal)}
      }
    },
    external(url) {                           // telnet:, irc:, mailto: and so on
      return dialOut(url)                     // return true if you handled it
    },
    scripts: true,                            // false turns page scripts off
    save: async (name, bytes) => storeFile(name, bytes)
  }
})
```

**Network safety.** Callers choose the address, but the board makes the request. By default no page, picture, stylesheet or redirect can reach loopback, private or link-local addresses. The check runs on the address each socket connects to, so a name that changes its answer does not get through. Leave `allowPrivate` off for anyone but yourself. A host still decides who may use the browser and how much, and a caller's requests come from the host's IP address.

**Script safety.** By default each running page has its own thread and its own QuickJS engine inside WebAssembly. Page code gets no Node objects, files, environment or sockets, only a short list of operations that pass text. Everything it asks for goes through the same network guard, plus the usual browser rules: CORS between sites, the page's own Content-Security-Policy, HttpOnly cookies, and no address changes outside its own site. Scripts cannot open a host's scheme or your dialers at all. By default a page gets 128 MB for scripts, three seconds per event, and two minutes of processor time in total. Change that with `scriptLimits: {memory, turnMs, scriptMs, totalMs}`. Each caller has at most four pages running at once and one spare engine kept warm, so plan memory for that or turn scripts off.

A web page can link to a host's own scheme, so **a `schemes` handler must not change anything on a plain visit.** Web pages cannot load host pages as pictures or stylesheets, or post forms to them.

## Parts that could move into TAF

The files in `src/engine` know nothing about the browser's screen. Import one as `taf-carrier/engine/net`, for example.

| File | What it could become |
| --- | --- |
| `layout.js`, `style.js`, `css.js`, `html.js` | A rich document component: help pages, bulletins and mail written as HTML |
| `page/raster.js` | Drawing for games, charts and demos, with real text on top |
| `socket.js` | A guarded WebSocket client |
| `picture.js`, `image.js`, `decoder.js` | The picture component proposed in [TAF issue 35](https://github.com/lowtolerance/TAF/issues/35) |
| `page/` | A sealed place to run code you did not write: door games, plugins, tinycode sketches from callers |
| `net.js` | A guarded fetch service any app can be granted |
| `smallnet.js` | Gopher, Gemini and Finger clients |
| `schemes` in `net.js` | Internal links between applications |
| Link labels, find and field editing in `src/app.jsx` | Shared behavior for any scrolling view |

## What was tested

- 20 TodoMVC builds add and complete tasks in both script engines. The Polymer, Aurelia, Riot and GWT builds did not work.
- 130 saved real pages render, and none lost content with scripts on.
- The test suite covers Node 22.5 to 26, on Linux and Windows.
- **Live websites and Gemini connections have not been tested yet.** Expect to find bugs there.

## Work on it

`src/app.jsx` is the interface, `src/browser.js` is tabs, history and forms, and `src/engine` does the rest. After editing `src/app.jsx`, run `npm run build`. Run `npm test` before you commit.

MIT licensed. `src/engine/vendor` holds [QuickJS](src/engine/vendor/README.md), also MIT.

### Optional private article handoff

A trusted host may pass `input: { articleCopy: 1 }` and a `transfer` function to
`createHosted`. Press **E** in normal page view to offer a copy and exit to
Reader. The only call is `transfer('article', {type:'text/plain', text})`.
Only an `{ok:true}` receipt exits. A refusal leaves the tab in place.

The offer contains up to 32,000 characters of styled HTML prose from the
already loaded page, with no new request, page address, link targets, form
controls or request metadata. Visible prose can itself be sensitive. The
host must validate the copy, check current access and ask before saving it
to a private collection. No grant is enabled by default.

## TAF 1.6

This branch uses the pinned [TAF 1.6 development revision](https://github.com/lowtolerance/TAF/commit/688c2c0bd3359e7cdb67fa08dcd0c71498060a99) for R1. The SDK's development package version alone does not identify the required APIs.

| Client or setting | What changes |
| --- | --- |
| Compact terminal, minimum 24 columns by 6 rows | The active tab stays visible. `A` opens the searchable actions dialog. The page index lists up to 2,048 stops, including up to 512 block headings. |
| At least 60 columns by 27 rows | TAF's CommandBar shows the actions that fit and a menu for the rest. |
| Classic CP437 or 16 colors | Inline pictures use half blocks. UTF-8 text stays available on 16-color UTF-8 clients. |
| Authorized Kitty or Sixel graphics | The fullscreen Bitmap can use pixels. Inline pictures stay in the text grid. The viewer uses the decoded preview without another request. |
| Browser cells, passive terminal or insufficient graphics budget | The viewer uses half blocks. Plain sessions receive the image description and controls. |
| Reduced motion, plain mode or a zero frame budget | The loading indicator stays still. Input and page completion still update the screen. |

Use `npm start -- --detect` to negotiate once on a local terminal. The default stays passive. The host and TAF decide whether graphics are available. A terminal name or color depth cannot authorize pixel output.

A hosted caller can pass `display: {encoding, color, pointer, drag, reducedMotion, maxFPS}` to `createHosted`. Drag requires both a supporting session and an explicit hosted drag hint. Hosted pictures start off and `I` can enable them under the existing HTTPS rules. Turning pictures off cancels queued and in-flight image requests across tabs. Display hints cannot grant network, storage, download, script or article-transfer permissions.

The offline tests use TAF's capture harness and in-memory transports, including simulated Kitty and Sixel replies. They check resulting protocol bytes, cell and plain output, navigation, modal focus, resize, form editing, touch and teardown. Physical terminal compatibility still needs a check on the intended client.

### Opening a view from a host

Pass a canonical path in `services.destination` or in the isolated
`createHosted({input:{destination}})` handoff. Both keyboard and web callers
can open `/carrier/directory`, `/carrier/help`, `/carrier/history` or
`/carrier/bookmarks`. A missing destination preserves normal startup. Unknown
links open the local directory. Links never specify an external URL, enable
scripts, edit bookmarks or grant article transfer. Hosted history and bookmarks
are local to the new session.

### Nightline hosted JavaScript

Hosted sessions start with sealed QuickJS enabled. J switches scripts off or on.
One live page at a time gets a 32 MiB QuickJS heap. The worker and terminal
use additional memory. Each session shares 30 seconds of measured engine
execution across tabs, with 10 seconds per page, 1.5 seconds per script and
500 ms per event. Interrupted turns can forfeit their remaining reservation.
After exhaustion new pages still open with scripts off. Fast mode is unavailable.
Only the hosted HTTPS GET adapter is exposed. The 300-request session quota,
six concurrent requests, public addresses only and 2 MiB response cap still apply.
