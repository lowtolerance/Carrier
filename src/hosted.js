// Restricted entry for a trusted host. No CLI settings, user files or persistent cookies.
import carrier from './app.js';
import {createNet,NetError} from './engine/net.js';

export function requestPolicy() {
  let remaining = 300;
  return (url,method) => {
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        url.href.length > 4096 || method !== 'GET')
      throw new NetError('Address not allowed','Hosted browsing supports HTTPS GET on port 443 only.');
    if (--remaining < 0) throw new NetError('Session limit','Close the browser and return later.');
  };
}

export function createHosted({classic = false, display, input, destination = input?.destination, transfer} = {}) {
  // A display handoff cannot grant network, script, storage or download rights.
  const cp437 = classic || display?.encoding === 'cp437';
  const beforeRequest = requestPolicy();
  const client = createNet({beforeRequest,allowPrivate:false});
  let active = 0;
  // Reserve execution time before each turn, including across navigations.
  const credit = new Int32Array(new SharedArrayBuffer(4));
  credit[0] = 30000000; // microseconds
  const net = {
    cookies:client.cookies,
    async load(address, options = {}) {
      const url = new URL(address);
      // Filter non-web transports before createNet dispatches to a protocol handler.
      if (url.protocol !== 'https:' || options.body != null)
        throw new NetError('Address not allowed','This host accepts only HTTPS reading requests.');
      if (active >= 6) throw new NetError('Browser busy','Try again after the current page loads.');
      active++;
      try {
        return await client.load(url,{...options,timeoutMs:10000,
          limit:Math.min(options.limit ?? 2097152,2097152)});
      } finally { active--; }
    }
  };
  return {app:carrier, close:()=>client.close(), services:{...(destination !== undefined ? {destination} : {}),web:{
    ...(input?.articleCopy === 1 && typeof transfer === 'function' ?
      {offerArticle:copy=>transfer('article',copy)} : {}),
    reducedMotion:display?.reducedMotion===true,
    pointer:display?.pointer!==false,
    drag:display?.pointer!==false && display?.drag===true,
    ...(Number.isInteger(display?.maxFPS) && display.maxFPS>=0 && display.maxFPS<=60 ? {maxFPS:display.maxFPS} : {}),
    net, hosted:true, scripts:true, engine:'sealed',
    scriptLimits:{memory:32*1024*1024,turnMs:500,scriptMs:1500,totalMs:10000,credit}, allowFast:false, pictures:false,
    encoding:cp437?'cp437':'utf8', blocks:cp437 || display?.color===16?'half':'quadrant',
    start:[
      ['Nightline / HTTPS only',[
        ['https://text.npr.org/','News in text'],
        ['https://16colo.rs/','ANSI art archive'],
        ['https://news.ycombinator.com/','Hacker News']
      ]],
      ['Shared terminal',[
        ['about:help','G address / Q quit / no logins'],
        ['about:history','History clears on exit']
      ]]
    ]
  }}};
}
