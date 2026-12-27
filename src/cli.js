#!/usr/bin/env node
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {openLocalSession} from '@lowtolerance/taf/term/client';
import {Disconnected} from '@lowtolerance/taf/session';
import {runApp} from '@lowtolerance/taf/runtime';
import {createSettings} from '@lowtolerance/taf/settings';
import {stdioTransport} from '@lowtolerance/taf/transport/stdio';
import {carrier} from './index.js';

const {positionals:[url],values} = parseArgs({allowPositionals:true,options:{
  detect:{type:'boolean'},local:{type:'boolean'},downloads:{type:'string'},'no-pictures':{type:'boolean'},fast:{type:'boolean'},help:{type:'boolean',short:'h'},
}});
if (values.help) {
  console.log(`Usage: carrier [address] [options]

  --detect             negotiate the local display and input before browsing
  --local              open pages on this computer and your home network
  --downloads <folder> allow saving files to this folder
  --no-pictures        start with pictures off
  --fast               start with compiled scripts (press X to switch any time)`);
  process.exit();
}

// Bookmarks live in one small file for the person at this terminal.
const folder = join(process.env.XDG_CONFIG_HOME || process.env.APPDATA || join(homedir(),'.config'),'taf-carrier'), file = join(folder,'settings.json');
const read = ()=>{ try { return readFileSync(file,'utf8'); } catch { return undefined; } };
const adapter = {
  load:read,
  save(key,before,value) {
    if (read() !== before) return false;
    mkdirSync(folder,{recursive:true});
    writeFileSync(file+'.new',value,{mode:0o600});
    renameSync(file+'.new',file);
    return true;
  },
};

const terminal = stdioTransport();
const web = {url,allowPrivate:!!values.local,allowFast:true,engine:values.fast ? 'fast' : 'sealed',pictures:!values['no-pictures']};
if (values.downloads) web.save = async (name,data)=>{
  const target = resolve(values.downloads);
  mkdirSync(target,{recursive:true});
  for (let n = 0; n < 100; n++) {
    const path = join(target,n ? name.replace(/(\.[^.]*)?$/,'-'+n+'$1') : name);
    // Never replace a file that is already there.
    try { writeFileSync(path,data,{flag:'wx'}); return path; } catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  throw new Error('Too many files with that name');
};
try {
  await runApp(await openLocalSession(terminal,{detect:values.detect}),carrier,{web,preferences:createSettings({adapter,maxBytes:262144}).open({tenant:'local',app:'taf.carrier',user:'me'})});
} catch (error) {
  if (!(error instanceof Disconnected)) throw error;
} finally {
  terminal.close();
}
