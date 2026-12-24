// Password is read from stdin. Run via pack_library.py for a hidden prompt.
import {readFile,mkdir,mkdtemp,writeFile,rename,rm,lstat,realpath} from 'node:fs/promises';
import {resolve,dirname,basename,extname,sep} from 'node:path';
import {packVault} from '../vault.js';
import {imageSources} from '../data.js';
import {SAMPLE_PHOTOS} from './sample-photos.mjs';

const [catalogPath,destination] = process.argv.slice(2);
if (!catalogPath || !destination) throw new Error('Expected catalog.json (or --demo) and a new output directory.');
const demo = catalogPath === '--demo';
const catalog = demo ? {photos:SAMPLE_PHOTOS,found:[]} : JSON.parse(await readFile(catalogPath,'utf8'));
const root = await realpath(demo ? '.' : dirname(resolve(catalogPath)));
const types = {'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif'};
const chunks=[];
for await (const chunk of process.stdin) chunks.push(chunk);
const password=Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/,'');
if (password.length<10) throw new Error('Use a password of at least 10 characters.');
const out=resolve(destination);
try { await lstat(out); throw new Error('Choose a new output directory.'); } catch(e) { if(e.code!=='ENOENT') throw e; }
const packed=await packVault({...catalog,found:catalog.found??[]},async image=>{
  const path=await realpath(resolve(root,demo?imageSources[image]:image));
  if(!path.startsWith(root+sep)) throw new Error('Photo paths must be inside the catalog directory.');
  return new Blob([await readFile(path)],{type:types[extname(path).toLowerCase()]||''});
},password);
await mkdir(dirname(out),{recursive:true});
const stage=await mkdtemp(resolve(dirname(out),'.'+basename(out)+'-'));
try {
  await writeFile(resolve(stage,'index.encrypted.json'),JSON.stringify(packed.envelope));
  for (const [name,bytes] of packed.files) await writeFile(resolve(stage,name),bytes);
  await rename(stage,out);
} finally { await rm(stage,{recursive:true,force:true}); }
console.log('Saved encrypted index and '+packed.files.size+' encrypted images to '+out);
