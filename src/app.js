// Generated from app.jsx with npm run build.
import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "@lowtolerance/taf/jsx-runtime";
import { Bitmap, CommandBar, Dialog, runView } from '@lowtolerance/taf';
import { createCommands } from '@lowtolerance/taf/ui/commands';
import { createGallery } from './media.js';
import { carrierStart, pageIndex, singleLine, tabLayout } from './navigation.js';
import { Screen, BOLD, rgb } from '@lowtolerance/taf/term/screen';
import { pad, truncate, strWidth } from '@lowtolerance/taf/term/width';
import { articleCopy } from './article.js';
import { createBrowser, findText } from './browser.js';
import { paintPage, selectOptions } from './engine/layout.js';
import { textContent } from './engine/html.js';
import { tier } from './chrome.js';
const LETTERS = 'asdfghjklqwertyuiopzxcvbnm';
const TYPED = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'time', 'datetime-local', 'month', 'week', 'color', 'textarea']);
/**
 * A web browser as a TAF application. A host can pass services.web with any of
 * {home, start, search, scripts, scriptLimits, engine, allowFast, schemes, external, save, allowPrivate, pictures, encoding,
 * blocks, net} and services.preferences to keep bookmarks.
 */
export default async function carrier(ui) {
    const level = tier(ui.capabilities);
    const ink = level === 0 ? { bar: 4, deep: 0, text: 15, faint: 7, amber: 6, teal: 3, field: 1, mark: 7 }
        : level === 1 ? { bar: 24, deep: 233, text: 231, faint: 250, amber: 215, teal: 80, field: 237, mark: 222 }
            : { bar: rgb(19, 38, 56), deep: rgb(9, 20, 34), text: rgb(218, 232, 246), faint: rgb(141, 166, 191),
                amber: rgb(255, 191, 105), teal: level === 3 ? rgb(143, 255, 235) : rgb(89, 226, 206), field: rgb(31, 55, 76), mark: rgb(255, 232, 147) };
    const theme = { base: { fg: ink.text, bg: ink.deep }, field: { fg: ink.text, bg: ink.field }, button: { fg: ink.teal, bg: ink.deep },
        focus: { fg: ink.deep, bg: ink.teal }, placeholder: {}, box: { fg: ink.teal, bg: ink.bar },
        title: { fg: ink.teal, at: BOLD }, selected: { fg: ink.deep, bg: ink.amber } };
    const supplied = ui.services.web ?? {}, caps = ui.capabilities;
    const encoding = caps?.encoding === 'cp437' ? 'cp437' : supplied.encoding ?? caps?.encoding ?? 'utf8';
    const blocks = encoding === 'cp437' || caps?.color === 16 ? 'half' : supplied.blocks;
    const web = { ...supplied, encoding, blocks }, glyphs = web.encoding === 'cp437' ? { reload: 'R', home: '^', on: '*', off: '-' } : { reload: '↻', home: '⌂', on: '★', off: '☆' };
    const profile = { encoding: web.encoding ?? 'utf8', width: 'grapheme' };
    let redraw = () => { }, ctx, body = new Screen(1, 1), bar = new Screen(1, 1), strip = new Screen(1, 1), foot = new Screen(1, 1);
    let draft, edit, playing, finding, hints, ticker, beat = 0, panel, pendingAddress;
    const searches = new WeakMap(), gallery = createGallery();
    const pointer = caps?.pointer !== false && web.pointer !== false && !caps?.plain;
    const drag = pointer && caps?.drag && web.drag !== false;
    // Loading is decorative. Completion and key input invalidate independently.
    function loadingPulse() {
        const current = ui.capabilities;
        const fps = Math.min(current?.maxFPS ?? 60, web.maxFPS ?? 60);
        if (!browser.loading || panel || gallery.active(page()) || web.reducedMotion || current?.plain || current?.reducedMotion || !fps) {
            clearTimeout(ticker);
            ticker = undefined;
        }
        else if (!ticker) {
            ticker = setTimeout(() => { ticker = undefined; beat++; redraw(); }, Math.max(120, Math.ceil(1000 / fps)));
        }
    }
    const browser = createBrowser({ ...web, preferences: ui.services.preferences, onChange: () => redraw() });
    const page = () => browser.page;
    // Short terminals keep both rows of chrome and every command through A.
    const toolbar = () => ui.rows >= 27 && ui.cols >= 60 && !caps?.plain;
    const size = () => ({ w: Math.max(1, ui.cols - 1), h: Math.max(1, ui.rows - 2 - Number(browser.tabs.length > 1) - Number(toolbar())) });
    const focused = () => page()?.laid?.targets.find(t => t.node === page().focus);
    const fit = (screen, w, h) => screen.cols === w && screen.rows === h ? screen : new Screen(w, h);
    function scroll(by) {
        const p = page();
        if (!p?.laid)
            return false;
        const before = p.scroll;
        p.scroll = Math.max(0, Math.min(p.laid.height - size().h, p.scroll + by));
        return p.scroll !== before;
    }
    function show(y, h = 1) {
        const p = page(), view = size().h;
        if (y < p.scroll || y + Math.min(h, view) > p.scroll + view)
            p.scroll = Math.max(0, Math.min(p.laid.height - view, y - Math.floor(view / 3)));
    }
    function reveal({ x, y, w, h }) {
        const p = page(), view = size().w;
        if (x < p.left || x + Math.min(w, view) > p.left + view)
            p.left = Math.max(0, x - Math.floor(view / 4));
        show(y, h);
    }
    function step(by) {
        const p = page(), list = p?.laid?.targets;
        if (!list?.length)
            return browser.say('There are no links on this page.');
        let at = list.findIndex(t => t.node === p.focus);
        const seen = t => t.rects.some(r => r.y + r.h > p.scroll && r.y < p.scroll + size().h);
        // Start from what is on screen when the last selection has scrolled away.
        if (at < 0 || !seen(list[at])) {
            at = by > 0 ? list.findIndex(t => t.rects[0].y >= p.scroll) : list.findLastIndex(t => t.rects[0].y < p.scroll + size().h);
            if (at < 0)
                at = by > 0 ? 0 : list.length - 1;
        }
        else
            at = (at + by + list.length) % list.length;
        p.focus = list[at].node;
        reveal(list[at].rects[0]);
        if (browser.notice)
            browser.say('');
    }
    function activate(target, newTab = false, at) {
        if (!target)
            return;
        const p = page(), { node, kind } = target;
        p.focus = node;
        const live = browser.running;
        if (kind === 'canvas') {
            // Games want the keyboard as soon as you touch them.
            if (live) {
                playing = { page: p, node };
                if (at)
                    void browser.press(node, { at });
            }
            return;
        }
        if (live && !newTab && (kind !== 'field' || !(TYPED.has(target.type) || target.type === 'select' || target.type === 'file')))
            return void browser.press(node);
        if (kind === 'link')
            return void browser.visit(target.href, { newTab });
        if (kind === 'act')
            return;
        if (kind === 'summary') {
            const box = node.parent;
            if (box.attrs.open === undefined)
                box.attrs.open = '';
            else
                delete box.attrs.open;
            return browser.touch();
        }
        const { type } = target, state = p.fields.get(node) ?? {};
        if (type === 'checkbox')
            p.fields.set(node, { checked: !(state.checked ?? node.attrs.checked !== undefined) });
        else if (type === 'radio') {
            for (const t of p.laid.targets)
                if (t.type === 'radio' && t.node.attrs.name === node.attrs.name)
                    p.fields.set(t.node, { checked: t.node === node });
        }
        else if (type === 'select') {
            const options = selectOptions(node);
            if (options.length)
                edit = { page: p, live, kind: 'select', node, options, rect: target.rects[0], value: Math.max(0, state.value ?? options.findIndex(o => o.node.attrs.selected !== undefined)) };
            return;
        }
        else if (type === 'reset')
            p.fields.clear();
        else if (TYPED.has(type)) {
            show(target.rects[0].y, target.rects[0].h);
            const limit = parseInt(node.attrs.maxlength);
            edit = { page: p, live, kind: type === 'textarea' ? 'area' : 'line', node, rect: target.rects[0], secret: type === 'password',
                limit: Number.isSafeInteger(limit) && limit >= 0 ? limit : undefined,
                value: state.value ?? (type === 'textarea' ? textContent(node) : node.attrs.value ?? '') };
            return;
        }
        else if (type === 'file')
            return browser.say('Uploading files is not supported yet.');
        else if (type === 'button' && node.attrs.type?.toLowerCase() === 'button' && node.tag === 'button')
            return browser.say('That button only works with scripts.');
        else
            return void browser.submit(node);
        browser.touch();
    }
    function keep(value) {
        const { node, live, kind } = edit;
        page().fields.set(node, { value });
        edit = undefined;
        if (live && browser.running)
            browser.type(node, value, kind === 'select' ? undefined : 'blur');
        browser.touch();
    }
    // On a running page Enter belongs to the page first. Stay in the field if it is
    // still there, so a list or a chat can take one line after another.
    async function send() {
        const mine = edit, { node, live, value } = mine;
        if (!live || !browser.running) {
            keep(value);
            return browser.submit(node);
        }
        page().fields.set(node, { value });
        browser.type(node, value, true);
        const stay = await browser.enter(node);
        if (edit !== mine)
            return;
        if (stay && focusedOn(node))
            mine.value = page().fields.get(node)?.value ?? '';
        else
            edit = undefined;
        redraw();
    }
    const focusedOn = node => page()?.laid?.targets.find(t => t.node === node);
    function search(query) {
        finding = undefined;
        const p = page();
        if (!p?.laid)
            return;
        if (!query) {
            searches.delete(p);
            return browser.say('');
        }
        const matches = findText(p.laid, query);
        if (!matches.length) {
            searches.delete(p);
            return browser.say('"' + query + '" is not on this page.');
        }
        const match = Math.max(0, matches.findIndex(m => m.y >= p.scroll));
        searches.set(p, { laid: p.laid, query, matches, match });
        nextMatch(0);
    }
    function nextMatch(by) {
        const state = searches.get(page());
        if (!state?.matches.length)
            return browser.say('Press / to find something first.');
        const { matches } = state;
        state.match = (state.match + by + matches.length) % matches.length;
        reveal(matches[state.match]);
        browser.say('Match ' + (state.match + 1) + ' of ' + matches.length + '.');
    }
    function label() {
        const p = page(), shown = p?.laid?.targets.filter(t => t.rects.some(r => r.y + r.h > p.scroll && r.y < p.scroll + size().h && r.x >= p.left && r.x < p.left + size().w)) ?? [];
        if (!shown.length)
            return browser.say('There are no links on this screen.');
        const two = shown.length > LETTERS.length;
        hints = { laid: p.laid, typed: '', list: shown.slice(0, LETTERS.length ** 2).map((t, i) => ({ t, name: two ? LETTERS[Math.floor(i / LETTERS.length)] + LETTERS[i % LETTERS.length] : LETTERS[i] })) };
    }
    function leave() { ctx.exit(); }
    let offering = false;
    async function offer() {
        if (offering)
            return;
        const copy = articleCopy(browser);
        if (!copy)
            return browser.say('Use a complete HTML page with up to 32k of prose.');
        offering = true;
        try {
            if ((await web.offerArticle(copy))?.ok)
                return leave();
        }
        catch { /* Keep this tab on transfer failure. */ }
        finally {
            offering = false;
        }
        browser.say('Reader unavailable. Nothing saved.');
    }
    function address() {
        draft = '';
        // A modal still owns focus until TAF mounts the next frame.
        pendingAddress = !ctx.focus('address');
    }
    function zoom() {
        if (!gallery.open(page(), size().h))
            browser.say(browser.pictures ? 'No pictures ready on this page.' : 'Pictures are off. Press I to enable.');
    }
    const commands = {
        ...(web.offerArticle ? { e: () => void offer() } : {}),
        a: () => openPanel('Actions'), '.': () => openPanel('Page index'), z: zoom,
        ' ': () => scroll(size().h - 2), b: () => scroll(2 - size().h), f: label, g: address, r: () => void browser.reload(), h: () => void browser.open(web.home ?? 'about:home'),
        t: () => void browser.newTab(), w: () => { if (!browser.closeTab())
            leave(); }, '[': () => browser.select(browser.index - 1), ']': () => browser.select(browser.index + 1), o: () => activate(focused(), true),
        '+': () => void browser.move(1), '=': () => void browser.move(1), '/': () => { finding = ''; }, n: () => nextMatch(1), p: () => nextMatch(-1), d: () => browser.bookmark(), l: () => void browser.open('about:bookmarks'), y: () => void browser.open('about:history'),
        v: () => browser.cycleMode('reader'), c: () => browser.cycleMode('plain'), i: () => browser.togglePictures(), u: () => browser.viewSource(), j: () => void browser.toggleScripts(), k: () => browser.showConsole(), x: () => void browser.toggleFast(), m: () => { if (browser.running)
            playing = { page: page() };
        else
            browser.say('This page has no running scripts.'); }, s: () => void browser.save(), '?': () => void browser.open('about:help'), q: leave
    };
    function run(key) {
        hints = playing = undefined;
        ctx.focus('page');
        commands[key]();
    }
    // Keyboard, button strip and filtered action menu share the same operations.
    // Keep unavailable host services out of discovery and recheck on invocation.
    const actions = createCommands([
        ['address', 'g', 'Address'], ['index', '.', 'Page index'], ['find', '/', 'Find'], ['zoom', 'z', 'Pictures', () => !!page()?.laid?.pictures?.length],
        ['reader', 'v', 'Reader', () => !!page() && !page().internal], ['tab', 't', 'New tab'], ['saved', 'l', 'Bookmarks'], ['history', 'y', 'History'],
        ['label', 'f', 'Link labels'], ['bookmark', 'd', 'Toggle bookmark', () => !!page() && !page().internal],
        ['images', 'i', 'Toggle images'], ['colors', 'c', 'Toggle page colors'], ['reload', 'r', 'Reload'], ['home', 'h', 'Home'],
        ['next', ']', 'Next tab', () => browser.tabs.length > 1], ['previous', '[', 'Previous tab', () => browser.tabs.length > 1],
        ['close', 'w', 'Close tab', () => browser.tabs.length > 1], ['source', 'u', 'View source'],
        ['scripts', 'j', 'Toggle scripts', () => !web.lockScripts], ['console', 'k', 'Script messages', () => !web.lockScripts],
        ['engine', 'x', 'Toggle fast scripts', () => !!web.allowFast && !web.lockScripts],
        ['keys', 'm', 'Send keys to page', () => browser.running], ['save', 's', 'Save file', () => !!web.save && !!page()?.download],
        ['export', 'e', 'Exit to Reader', () => !!web.offerArticle && !page()?.internal && browser.mode === 'page'],
        ['help', '?', 'Keyboard help'], ['quit', 'q', 'Quit Carrier'],
    ].map(([name, shortcut, text, enabled]) => {
        const key = /^[a-z]$/.test(shortcut) ? shortcut : undefined;
        return { id: 'browser.' + name, key, label: key ? text : shortcut + ' ' + text, enabled, run: () => run(shortcut) };
    }));
    function openPanel(name) {
        const items = name === 'Actions' ? actions.list().map(({ id, key, label }) => ({ id, label: (key ? key.toUpperCase() + ' ' : '') + label })) : pageIndex(page()?.laid);
        if (!items.length)
            return browser.say('No headings or links on this page.');
        panel = { name, items, filtered: items, query: '', selected: 0, owner: page() };
    }
    function filterPanel(query) {
        panel.query = query;
        panel.selected = 0;
        const word = query.trim().toLowerCase();
        panel.filtered = panel.items.filter(item => item.label.toLowerCase().includes(word) || item.href?.toLowerCase().includes(word));
    }
    function choose(item) {
        if (!item)
            return;
        panel = undefined;
        if (item.id)
            return actions.invoke(item.id);
        const p = page(), laid = p?.laid;
        const current = (item.link ? laid?.targets : laid?.marks)?.find(x => x.node === item.node);
        if (!current)
            return browser.say('Page changed. Press . to refresh the index.');
        if (item.link) {
            p.focus = current.node;
            reveal(current.rects[0]);
            browser.say('');
        }
        else {
            p.focus = undefined;
            p.scroll = Math.max(0, Math.min(laid.height - size().h, current.y));
            p.left = 0;
            browser.say(item.label);
        }
    }
    function Panel() {
        const { name, query, selected, filtered } = panel;
        const w = Math.min(66, ui.cols - 2), h = Math.min(name === 'Actions' ? Math.max(18, panel.items.length + 4) : 18, ui.rows), rows = h - 4;
        const item = filtered[selected];
        function move(e) {
            if (e.target !== 'filter')
                return;
            const step = { up: -1, down: 1, pageup: -rows, pagedown: rows }[e.key.name];
            if (!step || !filtered.length)
                return;
            e.preventDefault();
            panel.selected = Math.max(0, Math.min(filtered.length - 1, selected + step));
        }
        const close = () => { panel = undefined; };
        const guide = item?.link ? resolve(item.href) : (name === 'Actions' ? 'Enter runs' : 'Enter jumps') + (w >= 38 ? '  /  Esc closes' : '');
        return _jsxs(Dialog, { id: "panel", title: name + '  ' + (item ? selected + 1 : 0) + '/' + filtered.length, onDismiss: close, w: w, h: h, bg: ink.bar, onKeyCapture: move, children: [_jsx("input", { id: "filter", w: w - 2, h: 1, textProfile: profile, accessibleLabel: 'Filter ' + name, value: query, maxLength: 80, placeholder: "Type to filter", focusStyle: { fg: ink.deep, bg: ink.teal }, onChange: e => filterPanel(e.value), onActivate: () => choose(item) }), filtered.length ? _jsx("menu", { id: "results", accessibleLabel: name, y: 1, w: w - 2, h: rows, items: filtered, selected: selected, fg: ink.text, bg: ink.bar, onChange: e => { panel.selected = e.value; }, onActivate: e => choose(filtered[e.value]) })
                    : _jsx("text", { y: 1, w: w - 2, fg: ink.faint, bg: ink.bar, children: "No matches" }), _jsx("text", { y: h - 3, w: w - 11, fg: ink.teal, bg: ink.field, children: truncate(singleLine(guide), w - 11) }), _jsx("button", { id: "dismiss", x: w - 11, y: h - 3, w: 9, onActivate: close, children: "Close" })] });
    }
    function Picture() {
        return _jsx(Bitmap, { id: "page", w: ui.cols, h: ui.rows, focusable: true, frame: gallery.frame(), describe: gallery.describe, onKey: e => {
                e.preventDefault();
                const { name, ch, ctrl } = e.key;
                if ((ctrl && name === 'c') || ch?.toLowerCase() === 'q')
                    leave();
                else if (name === 'escape' || name === 'enter' || ch?.toLowerCase() === 'z')
                    gallery.close();
                else if (name === 'left' || name === 'up' || name === 'pageup')
                    gallery.step(-1);
                else if (name === 'right' || name === 'down' || name === 'pagedown' || ch === ' ')
                    gallery.step(1);
            }, onPointer: e => { if (e.action === 'wheel')
                gallery.step(e.deltaRows);
            else
                gallery.close(); } });
    }
    function onKey(event) {
        const { key } = event, p = page();
        event.preventDefault();
        if (playing) {
            if (key.name === 'escape')
                playing = undefined;
            else
                browser.hold(playing.node, key);
            return;
        }
        if (hints) {
            const { list, typed } = hints;
            if (key.name !== 'char') {
                hints = undefined;
                return;
            }
            const now = typed + key.ch.toLowerCase(), hit = list.find(h => h.name === now);
            if (hit) {
                hints = undefined;
                return activate(hit.t);
            }
            hints = list.some(h => h.name.startsWith(now)) ? { ...hints, typed: now } : undefined;
            return;
        }
        if (key.ctrl) {
            if (key.name === 'l')
                commands.g();
            else if (key.name === 'c')
                leave();
            return;
        }
        switch (key.name) {
            case 'up':
                scroll(-1);
                break;
            case 'down':
                scroll(1);
                break;
            case 'left':
                if (p)
                    p.left = Math.max(0, p.left - 8);
                break;
            case 'right':
                if (p)
                    p.left += 8;
                break;
            case 'pageup':
                scroll(2 - size().h);
                break;
            case 'pagedown':
                scroll(size().h - 2);
                break;
            case 'home':
                scroll(-1e9);
                break;
            case 'end':
                scroll(1e9);
                break;
            case 'tab':
                step(key.shift ? -1 : 1);
                break;
            case 'backtab':
                step(-1);
                break;
            case 'enter':
                activate(focused());
                break;
            case 'backspace':
                browser.move(-1);
                break;
            case 'escape':
                if (!browser.stop()) {
                    searches.delete(p);
                    if (p)
                        p.focus = undefined;
                    browser.say('');
                }
                break;
            case 'f1':
                commands['?']();
                break;
            case 'f5':
                commands.r();
                break;
            case 'char': {
                const letter = key.ch.toLowerCase();
                if (Object.hasOwn(commands, letter))
                    return commands[letter]();
            }
        }
    }
    function scrub(row) {
        const p = page();
        const range = Math.max(0, p.laid.height - size().h);
        p.scroll = Math.round(range * Math.max(0, Math.min(1, row / Math.max(1, body.rows - 1))));
    }
    function pan(event) {
        const p = page();
        if (!p?.laid || playing)
            return;
        hints = undefined;
        if (event.startCol === body.cols - 1)
            return scrub(event.row);
        scroll(event.previousRow - event.row);
        p.left = Math.max(0, Math.min(p.laid.width - size().w, p.left + event.previousCol - event.col));
    }
    function onPointer(event) {
        const p = page();
        if (!p?.laid)
            return true;
        hints = undefined;
        if (event.action === 'wheel') {
            scroll(event.deltaRows * 3);
            return true;
        }
        if (event.col === body.cols - 1) {
            scrub(event.row);
            return true;
        }
        const id = p.laid.rows[p.scroll + event.row]?.link[p.left + event.col], target = id && p.laid.targets.find(t => t.id === id);
        if (target?.kind === 'canvas') {
            const r = target.rects[0];
            activate(target, false, { fx: (p.left + event.col - r.x + .5) / r.w, fy: (p.scroll + event.row - r.y + .5) / r.h });
        }
        else if (target) {
            playing = undefined;
            activate(target, event.ctrl);
        }
        else if (!playing)
            gallery.open(p, size().h, { x: p.left + event.col, y: p.scroll + event.row });
        return true;
    }
    function drawBody(w, h) {
        body = fit(body, w + 1, h);
        const p = page(), laid = p && browser.layout(w, h);
        if (playing && (playing.page !== p || !browser.running))
            playing = undefined;
        if (edit && edit.page !== p)
            edit = undefined;
        if (!laid) {
            body.clear({ bg: ink.deep });
            return;
        }
        if (edit) {
            const target = focusedOn(edit.node);
            if (target)
                edit.rect = target.rects[0];
            else
                edit = undefined;
        }
        if (edit?.live) {
            // The page may change what was typed, once it has seen all of it.
            if (p.typed === p.sent && edit.kind !== 'select' && p.sent)
                edit.value = p.fields.get(edit.node)?.value ?? edit.value;
        }
        if (hints && hints.laid !== laid)
            hints = undefined;
        const state = searches.get(p);
        if (state && state.laid !== laid) {
            state.matches = findText(laid, state.query);
            state.match = Math.max(0, Math.min(state.match, state.matches.length - 1));
            state.laid = laid;
        }
        paintPage(laid, body, { left: p.left, top: p.scroll, width: w });
        const paint = (x, y, n, fg, bg, at) => {
            for (let i = 0; i < n; i++) {
                const sx = x + i - p.left, sy = y - p.scroll, k = sy * body.cols + sx;
                if (sx < 0 || sx >= w || sy < 0 || sy >= h)
                    continue;
                body.fg[k] = fg;
                body.bg[k] = bg;
                if (at !== undefined)
                    body.at[k] = at;
            }
        };
        state?.matches.forEach((m, i) => paint(m.x, m.y, m.w, ink.deep, i === state.match ? ink.amber : ink.mark));
        const on = focused();
        if (on && !edit && !playing)
            for (const r of on.rects) {
                if (r.h === 1)
                    paint(r.x, r.y, r.w, ink.deep, ink.amber, BOLD);
                else
                    for (let j = 0; j < r.h; j++)
                        for (const x of [r.x, r.x + r.w - 1]) {
                            const sx = x - p.left, sy = r.y + j - p.scroll;
                            if (sx >= 0 && sx < w && sy >= 0 && sy < h)
                                body.set(sx, sy, x === r.x ? '▌' : '▐', ink.amber, body.bg[sy * body.cols + sx]);
                        }
            }
        if (hints)
            for (const { t, name } of hints.list) {
                if (!name.startsWith(hints.typed))
                    continue;
                const r = t.rects.find(r => r.y + r.h > p.scroll && r.y < p.scroll + h && r.x >= p.left && r.x < p.left + w);
                if (r)
                    body.put(Math.min(w - name.length, r.x - p.left), Math.max(0, r.y - p.scroll), name.toUpperCase(), { fg: ink.deep, bg: ink.mark, at: BOLD });
            }
        // A plain track when everything fits, so the page edge never moves.
        const tall = laid.height > h, thumb = tall ? Math.max(1, Math.round(h * h / laid.height)) : 0, at = tall ? Math.round((h - thumb) * p.scroll / (laid.height - h)) : 0;
        for (let y = 0; y < h; y++)
            body.set(w, y, tall && y >= at && y < at + thumb ? '█' : tall ? '│' : ' ', tall && y >= at && y < at + thumb ? ink.amber : ink.faint, ink.bar);
    }
    const buttons = [
        ['◄', () => browser.canGoBack, () => void browser.move(-1)],
        ['►', () => browser.canGoForward, () => void browser.move(1)],
        [glyphs.reload, () => true, () => browser.loading ? browser.stop() : commands.r()],
        [glyphs.home, () => true, commands.h],
    ];
    const star = new Screen(3, 1);
    function drawBar() {
        const brand = ui.cols >= 68 ? 9 : 0, pitch = ui.cols >= 40 ? 3 : 2;
        bar = fit(bar, brand + buttons.length * pitch, 1);
        bar.clear({ bg: ink.bar });
        if (brand)
            bar.put(0, 0, ' CARRIER ', { fg: ink.deep, bg: ink.teal, at: BOLD });
        buttons.forEach(([glyph, live], i) => bar.put(brand + i * pitch + 1, 0, i === 2 && browser.loading ? 'x' : glyph, { fg: live() ? ink.teal : ink.faint, bg: ink.bar }));
        const saved = browser.bookmarked;
        star.put(0, 0, ' ' + (saved ? glyphs.on : glyphs.off) + ' ', { fg: saved ? ink.amber : ink.faint, bg: ink.bar });
        return e => {
            if (e.action !== 'click')
                return;
            if (e.col < brand)
                return run('h');
            const [, live, go] = buttons[Math.floor((e.col - brand) / pitch)];
            if (live()) {
                ctx.focus('page');
                playing = hints = undefined;
                go();
            }
        };
    }
    function drawTabs() {
        const list = browser.tabs, w = ui.cols;
        const { first, visible, each, start, hit } = tabLayout(w, list.length, browser.index);
        strip = fit(strip, w, 1);
        strip.clear({ bg: ink.deep });
        for (let i = first; i < first + visible; i++) {
            const t = list[i], x = start + (i - first) * each, number = ' ' + (i + 1) + ' ';
            strip.put(x, 0, number, { fg: t.active ? ink.deep : ink.faint, bg: t.active ? ink.amber : ink.deep, at: BOLD });
            strip.put(x + number.length, 0, pad(t.loading ? 'Loading' : singleLine(t.title), each - number.length - 1), { fg: t.active ? ink.text : ink.faint, bg: t.active ? ink.field : ink.deep, at: t.active ? BOLD : 0 });
        }
        if (start) {
            strip.put(0, 0, '< ', { fg: ink.teal, bg: ink.bar });
            strip.put(w - 8, 0, ' >', { fg: ink.teal, bg: ink.bar });
        }
        strip.put(w - 6, 0, ' +  x ', { fg: ink.teal, bg: ink.bar });
        return e => {
            if (e.action === 'wheel')
                return run(e.deltaRows < 0 ? '[' : ']');
            const at = hit(e.col);
            if (typeof at === 'number') {
                ctx.focus('page');
                playing = hints = undefined;
                browser.select(at);
            }
            else if (at)
                run(at === 'new' ? 't' : 'w');
        };
    }
    function drawFoot() {
        const p = page(), w = ui.cols, load = browser.loading, view = size().h, laid = p?.laid;
        foot = fit(foot, w, 1);
        foot.clear({ bg: ink.bar, fg: ink.text });
        let x = 1, right = w;
        if (load && w >= 40) {
            for (let i = 0; i < 6; i++)
                foot.set(x + i, 0, '░▒▓█'[Math.max(0, 3 - Math.abs((beat % 10) - i))], ink.teal, ink.bar);
            x += 7;
        }
        const kb = load?.got ? Math.ceil(load.got / 1024) + (load.total ? ' of ' + Math.ceil(load.total / 1024) : '') + ' KB  ' : '';
        const on = focused();
        const text = singleLine(playing ? 'Esc returns keys to Carrier.' : hints ? 'Type a label to open it.' : load ? kb + 'Opening ' + load.url :
            browser.notice || (on?.kind === 'link' ? resolve(on.href) : on?.kind === 'field' && TYPED.has(on.type) ? 'Enter to type' :
                on?.kind === 'act' ? 'Enter to press' : on?.kind === 'canvas' ? 'Enter to play' : '') || p?.title || 'Carrier');
        // Reserve the message first. Lower priority controls disappear at small widths.
        const reserve = Math.min(Math.max(12, strWidth(text)), Math.max(18, Math.floor(w * .46)));
        const hits = [];
        function tag(label, key, accent = false) {
            const left = right - label.length - 2;
            if (left < x + reserve + 1)
                return;
            foot.put(left, 0, ' ' + label + ' ', { fg: accent ? ink.deep : ink.teal, bg: accent ? ink.amber : ink.bar, at: accent ? BOLD : 0 });
            if (key)
                hits.push({ left, right, key });
            right = left;
        }
        if (p?.cut || laid?.truncated)
            tag('cut short', null, true);
        if (browser.fast)
            tag('fast', null, true);
        if (browser.mode !== 'page')
            tag(browser.mode, browser.mode === 'reader' ? 'v' : 'c', true);
        if (laid && laid.height > view)
            tag(Math.round(100 * p.scroll / (laid.height - view)) + '%');
        if (web.offerArticle && !p?.internal && browser.mode === 'page')
            tag('E exit to Reader', 'e');
        if (!toolbar())
            tag(w >= 44 ? 'A actions' : 'A', 'a');
        tag('? keys', '?');
        if (laid?.pictures?.length && !toolbar())
            tag('Z pictures', 'z');
        if (!toolbar() && !load && laid?.targets.length)
            tag('. index', '.');
        foot.put(x, 0, truncate(text, right - x - 1), { fg: browser.notice || hints || playing ? ink.amber : ink.text, bg: ink.bar });
        return { describe: () => text + '  ' + foot.ch.slice(right).join('').trim(), onPointer: e => {
                if (e.action !== 'click')
                    return;
                const hit = hits.find(r => e.col >= r.left && e.col < r.right);
                if (hit)
                    run(hit.key);
            } };
    }
    function resolve(href) { try {
        return new URL(href, page().base).href;
    }
    catch {
        return href;
    } }
    function Editor() {
        const p = page(), { w, h } = size(), top = browser.tabs.length > 1 ? 2 : 1;
        const attrs = edit.node.attrs;
        const accessibleLabel = singleLine(attrs['aria-label'] || attrs.placeholder || attrs.name || attrs.type || edit.node.tag).trim() || 'Page field';
        if (edit.kind === 'select') {
            const width = Math.min(w, Math.max(16, ...edit.options.map(o => strWidth(o.label) + 4))), height = Math.min(h, edit.options.length + 2);
            const x = Math.max(0, Math.min(w - width, edit.rect.x - p.left)), y = Math.max(0, Math.min(h - height, edit.rect.y + 1 - p.scroll));
            return _jsx("box", { id: "choice", modal: true, x: x, y: y + top, w: width, h: height, onKeyCapture: leaveEdit, children: _jsx("menu", { id: "choices", accessibleLabel: accessibleLabel, w: width - 2, h: height - 2, defaultSelected: edit.value, items: edit.options.map(o => ({ label: o.label || ' ', disabled: o.disabled })), onActivate: ({ value }) => keep(value) }) });
        }
        const x = Math.max(0, Math.min(w - 4, edit.rect.x - p.left)), y = Math.max(0, Math.min(h - 1, edit.rect.y - p.scroll)), width = Math.min(edit.rect.w, w - x);
        const props = { accessibleLabel, value: edit.kind === 'area' ? edit.value : singleLine(edit.value), maxLength: edit.limit, textProfile: profile, grow: 1, focusStyle: { fg: ink.deep, bg: ink.mark }, onChange: e => { edit.value = e.value; if (edit.live && browser.running)
                browser.type(edit.node, e.value); } };
        return _jsx("row", { id: "field", modal: true, x: x, y: y + top, w: width, h: Math.min(edit.rect.h, h - y), onKeyCapture: leaveEdit, children: edit.kind === 'area' ? _jsx("editor", { id: "text", ...props }) : _jsx("input", { id: "text", password: edit.secret, ...props, onActivate: send }) });
    }
    function leaveEdit(event) {
        const { name, shift } = event.key;
        if (name !== 'escape' && name !== 'tab' && name !== 'backtab')
            return;
        event.preventDefault();
        event.stopPropagation();
        if (edit.kind === 'select')
            edit = undefined;
        else
            keep(edit.value);
        if (name !== 'escape') {
            browser.layout(size().w, size().h);
            step(name === 'backtab' || shift ? -1 : 1);
        }
    }
    // Assistive tools get words, not cells.
    function describe() {
        const p = page();
        if (!p?.laid)
            return 'No page open.';
        const lines = [];
        for (let y = p.scroll; y < Math.min(p.laid.height, p.scroll + size().h); y++) {
            const line = p.laid.rows[y].ch.join('').trim();
            if (p.internal && !/[\p{L}\p{N}]/u.test(line))
                continue;
            lines.push(line.replace(/\s{2,}/g, ' / '));
        }
        const on = focused();
        return p.title + '. ' + (on ? 'Selected: ' + (on.kind === 'link' ? textContent(on.node).trim() + ', link to ' + resolve(on.href) : on.type ?? on.kind) + '. ' : '') + lines.filter(Boolean).join('\n').slice(0, 6000);
    }
    try {
        void browser.newTab(carrierStart(ui.services.destination, web.url));
        return await runView(ui, context => {
            ctx = context;
            redraw = context.invalidate;
            loadingPulse();
            const { w, h } = size();
            if (ui.cols < 24 || ui.rows < 6)
                return _jsx("text", { children: "Make the window at least 24 by 6. Ctrl+C quits." });
            if (gallery.active(page()))
                return _jsx(Picture, {});
            drawBody(w, h);
            if (panel && panel.owner !== page())
                panel = undefined;
            const nav = drawBar(), status = drawFoot(), many = browser.tabs.length > 1, typing = pendingAddress || ctx.focused === 'address';
            return _jsxs(_Fragment, { children: [_jsxs("column", { children: [_jsxs("row", { h: 1, bg: ink.bar, children: [_jsx("surface", { id: "buttons", frame: bar, accessibleLabel: "Back, forward, reload, home", onPointer: nav }), _jsx("input", { id: "address", grow: 1, textProfile: profile, accessibleLabel: "Address", value: singleLine(typing ? draft ?? page()?.url : browser.loading?.url ?? page()?.url), placeholder: "Search or type an address", focusStyle: { fg: ink.deep, bg: ink.mark }, onChange: e => { draft = e.value; }, onBlur: () => { draft = undefined; }, onActivate: e => { const value = e.value; draft = undefined; ctx.focus('page'); void browser.open(value); }, onKey: e => { if (e.key.name === 'escape' || e.key.name === 'tab' || e.key.name === 'backtab') {
                                            e.preventDefault();
                                            ctx.focus('page');
                                        } } }), _jsx("surface", { id: "bookmark", frame: star, accessibleLabel: browser.bookmarked ? 'Remove bookmark' : 'Add bookmark', onPointer: e => { if (e.action === 'click')
                                            run('d'); } })] }), many ? _jsx("surface", { id: "tabs", onPointer: drawTabs(), frame: strip, describe: () => 'Tab ' + (browser.index + 1) + ' of ' + browser.tabs.length + '. ' + (page()?.title ?? 'Loading') }) : null, _jsx("surface", { id: "page", frame: body, focusable: true, describe: describe, onKey: onKey, onPointer: onPointer, onDrag: drag ? pan : undefined }), toolbar() ? _jsx(CommandBar, { id: "commands", w: ui.cols, commands: actions, keep: ['browser.address', 'browser.index', 'browser.find', 'browser.zoom'], moreLabel: "A Actions", onMore: () => run('a') }) : null, finding === undefined ? _jsx("surface", { id: "status", frame: foot, ...status }) : null] }), finding !== undefined ? _jsxs("row", { id: "find", modal: true, y: ui.rows - 1, h: 1, bg: ink.bar, onKeyCapture: e => { if (e.key.name === 'escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            finding = undefined;
                        } }, children: [_jsx("text", { w: 7, fg: ink.amber, bg: ink.bar, children: ' Find ' }), _jsx("input", { id: "query", accessibleLabel: "Find in page", grow: 1, textProfile: profile, value: finding, focusStyle: { fg: ink.deep, bg: ink.mark }, onChange: e => { finding = e.value; }, onActivate: e => search(e.value) })] }) : null, edit ? _jsx(Editor, {}) : null, panel ? _jsx(Panel, {}) : null] });
        }, { pointer, initialFocus: 'page', theme, motion: { mode: 'off' }, coalesceFrames: true,
            onFrame() {
                if (pendingAddress && ctx.focus('address')) {
                    pendingAddress = false;
                    redraw();
                }
            },
            onKey({ key }) { if (key.ctrl && key.name === 'c')
                leave(); },
        });
    }
    finally {
        clearTimeout(ticker);
        browser.close();
    }
}
