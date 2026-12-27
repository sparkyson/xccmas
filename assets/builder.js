(() => {
const FILTER_TAGS = ['Snow','Christmas trees','Family','Night lights'];
const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const keywordIrregulars = {people:'person',men:'man',women:'woman',children:'child',feet:'foot',teeth:'tooth',mice:'mouse',geese:'goose',buses:'bus',gases:'gas',statuses:'status'};
const keywordNoSingular = new Set(['glasses','sunglasses','headphones','clothes','series','species','news']);
function normalizeKeyword(value) {
  const text=normalize(value).replace(/[’']/g,'').replace(/[_\s]+/g,' ').trim().replace(/\s+/g,' ');
  if(!text)return '';
  const words=text.split(' '),last=words.at(-1);
  let singular=keywordIrregulars[last]||last;
  if(!keywordIrregulars[last]&&!keywordNoSingular.has(last)){
    if(singular.length>4&&/[^aeiou]ies$/.test(singular))singular=singular.slice(0,-3)+'y';
    else if(singular.length>4&&/(ches|shes|sses|xes|zes)$/.test(singular))singular=singular.slice(0,-2);
    else if(singular.length>3&&/s$/.test(singular)&&!/(ss|us|is)$/.test(singular))singular=singular.slice(0,-1);
  }
  words[words.length-1]=singular;
  return words.join(' ');
}
const IGNORED_KEYWORDS = new Set([
  'two people','smiling','jeans','window','close-up','man','woman','person','kissing','sky','shoes','black shirt','curly hair','building','sunlight','backpack','close together','buildings','t-shirt','water','beard','phone','flowers','green jacket','reflection','striped shirt','clouds','headphones','curtains','hand'
].map(normalizeKeyword));
function cleanKeywords(values,{limit=30}={}) {
  const result=[],seen=new Set();
  for(const value of values||[]){
    const keyword=normalizeKeyword(value);
    if(!keyword||IGNORED_KEYWORDS.has(keyword)||seen.has(keyword))continue;
    seen.add(keyword);result.push(keyword);
    if(result.length>=limit)break;
  }
  return result;
}
function matchesDate(date,iso,input) {
  const tokens = value => normalize(value).split(/[^a-z0-9]+/).filter(Boolean);
  const formats = ['long','short'].map(month => date.toLocaleDateString('en-GB',{day:'numeric',month,year:'numeric'}));
  const parts = new Set(tokens([iso,...formats].join(' ')));
  const numeric = input.trim().match(/^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/);
  if (numeric) return iso.startsWith(numeric.slice(1).filter(Boolean).map(part => part.padStart(2,'0')).join('-'));
  const requested = tokens(input);
  return requested.length > 0 && requested.every(token => parts.has(token));
}
function filterPhotos(photos,{query='',month='',tags=[],foundOnly=false,found=new Set()}={}) {
  const words=normalize(query).trim().split(/\s+/).filter(Boolean);
  return photos.filter(p => {
    const date=new Date(p.date);
    const haystack=normalize([p.title,p.place,p.date,...(Array.isArray(p.locationTerms)?p.locationTerms:[]),date.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})].join(' '));
    return (!month || matchesDate(date,p.date.slice(0,10),month))&&(!foundOnly||found.has(p.id))&&tags.every(t=>p.tags.includes(t))&&words.every(w=>haystack.includes(w));
  });
}

const imageSources={scarf:'assets/photos/red-scarf.jpg',market:'assets/photos/market.jpg',tree:'assets/photos/market.jpg',forest:'assets/photos/forest.jpg',cabin:'assets/photos/cabin.jpg',mountains:'assets/photos/mountains.jpg',road:'assets/photos/road.jpg',traditions:'assets/photos/traditions.jpg'};
function photoMarkup(photo,className='',urls=new Map()) {
  const descriptions={scarf:'A woman wearing a red scarf in a snowy evergreen forest',market:'A Christmas market with golden lights and wooden stalls',tree:'A gold-lit Christmas tree in the town square',forest:'A quiet path through snow-covered evergreen trees',cabin:'A snowy woodland cabin with warmly lit windows',mountains:'Snow-covered Carpathian mountain peaks',road:'A car on a snowy forest road at sunset',traditions:'Hands hanging a paper star on a Christmas tree'};
  const src=urls.get(photo.image)||imageSources[photo.image]||'assets/tree.svg';
  return `<img class="photo ${className}" src="${src}" alt="${descriptions[photo.image]||'Collected photograph'}" draggable="false">`;
}

function validateLibrary(data,validImage=name=>Object.hasOwn(imageSources,name),validVideo=()=>false) {
  if(!data||data.version!==1||!Array.isArray(data.photos)||data.photos.length<1||data.photos.length>5000||!Array.isArray(data.found)) throw new Error('This file does not contain a supported photo library.');
  const ids=new Set();
  for(const p of data.photos) {
    const validLocation = p && ((p.lat === null && p.lng === null) || (Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat)<=90 && Math.abs(p.lng)<=180));
    const sidecarValid=p?.metadataPath===undefined||(typeof p.metadataPath==='string'&&p.metadataPath.length<=1000&&p.metadataPath.startsWith('sidecars/')&&!p.metadataPath.split('/').includes('..')&&!p.metadataPath.startsWith('/'));
    const videoValid=p?.video===undefined||validVideo(p.video);
    const originalValid=p?.originalImage===undefined||typeof p.originalImage==='string'&&p.originalImage.length<=100;
    if(!p||typeof p.id!=='string'||!p.id.length||p.id.length>100||ids.has(p.id)||!['title','place','date','caption','image','clue'].every(k=>typeof p[k]==='string'&&p[k].length<=2000)||!validImage(p.image)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(p.date)||!Number.isFinite(new Date(p.date).getTime())||!Array.isArray(p.tags)||p.tags.length>30||!p.tags.every(t=>typeof t==='string'&&t.length<=100)||!validLocation||!sidecarValid||!videoValid||!originalValid) throw new Error('The photo library contains an invalid entry.');
    ids.add(p.id);
  }
  if(data.found.some(id=>!ids.has(id))) throw new Error('The saved progress does not match this library.');
  return {
    version:1,
    libraryId:typeof data.libraryId==='string'?data.libraryId:null,
    photos:data.photos.map(p=>({id:p.id,title:p.title,place:p.place,date:p.date,caption:p.caption,image:p.image,clue:p.clue,tags:[...p.tags],lat:p.lat,lng:p.lng,metadataPath:p.metadataPath,kind:p.kind==='video'?'video':'image',video:p.video,originalImage:p.originalImage})),
    found:[...new Set(data.found)],
  };
}

const encoder=new TextEncoder();
const ITERATIONS=310000;
function base64(bytes){let text='';for(const byte of bytes)text+=String.fromCharCode(byte);return btoa(text);}
function decode(text){if(typeof text!=='string'||text.length>14000000||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text))throw new Error('Invalid encrypted library format.');return Uint8Array.from(atob(text),c=>c.charCodeAt(0));}
async function derive(password,salt,usage){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,[usage]);
}
async function encryptLibrary(data,password){
  if(password.length<10)throw new Error('Choose a password with at least 10 characters.');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await derive(password,salt,'encrypt');
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));
  return {format:'merry-memories',version:1,cipher:'AES-256-GCM',kdf:'PBKDF2-SHA-256',iterations:ITERATIONS,salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(ciphertext))};
}
async function decryptLibrary(envelope,password){
  if(!envelope||envelope.format!=='merry-memories'||envelope.version!==1||envelope.cipher!=='AES-256-GCM'||envelope.kdf!=='PBKDF2-SHA-256'||envelope.iterations!==ITERATIONS)throw new Error('This is not a supported Merry Memories encrypted file.');
  const salt=decode(envelope.salt),iv=decode(envelope.iv),ciphertext=decode(envelope.ciphertext);
  if(salt.length!==16||iv.length!==12||ciphertext.length<16)throw new Error('The encrypted library is incomplete.');
  const key=await derive(password,salt,'decrypt');
  let plaintext;
  try{plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ciphertext);}catch{throw new Error('Could not open this library. Check the password and that the file is unchanged.');}
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));}catch{throw new Error('The decrypted file does not contain valid JSON.');}
}


const vaultName = /^[a-f0-9-]{36}\.vault$/;
const imageTypes = new Set(['image/jpeg','image/png','image/webp','image/gif','image/avif']);
const videoTypes = new Set(['video/quicktime','video/mp4','video/x-m4v','video/x-msvideo','video/x-matroska']);

function encodeKey(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

async function packVault(catalog, readImage, password) {
  const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
  const media = {};
  const files = new Map();
  const names = new Map();
  const photos = [];
  for (const photo of catalog.photos) {
    if (!names.has(photo.image)) {
      const file = await readImage(photo.image);
      if (!imageTypes.has(file.type)) throw new Error('Unsupported photo type: ' + file.type);
      const name = crypto.randomUUID() + '.vault';
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await file.arrayBuffer());
      files.set(name,new Uint8Array(bytes));
      names.set(photo.image,name);
      media[name] = {iv:encodeKey(iv),type:file.type};
    }
    photos.push({...photo,image:names.get(photo.image)});
  }
  validateLibrary({version:1,photos,found:catalog.found},name=>Object.hasOwn(media,name));
  const index = {version:2,photos,found:catalog.found,media,contentKey:encodeKey(await crypto.subtle.exportKey('raw',key))};
  return {envelope:await encryptLibrary(index,password),files};
}

async function openVault(envelope,password,readBytes) {
  const index = await decryptLibrary(envelope,password);
  if (index?.version === 1) return {data:validateLibrary(index), urls:new Map(), index:null};
  if (index?.version !== 2 || !index.media || typeof index.media !== 'object') throw new Error('Unsupported photo index.');
  const validImage = name => vaultName.test(name) && Object.hasOwn(index.media,name) && imageTypes.has(index.media[name]?.type);
  const validVideo = name => vaultName.test(name) && Object.hasOwn(index.media,name) && videoTypes.has(index.media[name]?.type);
  const data = validateLibrary({...index,version:1},validImage,validVideo);
  const decodeBytes = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw',decodeBytes(index.contentKey),{name:'AES-GCM',length:256},false,['decrypt']);
  const urls = new Map();
  const loadMedia = async name => {
    if (urls.has(name)) return urls.get(name);
    const entry = index.media[name];
    if (!entry || !vaultName.test(name)) throw new Error('The encrypted index references a missing media item.');
    let bytes;
    if (entry.parts !== undefined) {
      if (!Array.isArray(entry.parts) || entry.parts.length < 2 || entry.parts.length > 32 || !entry.parts.every((part,index) => typeof part === 'string' && part === `${name}.part-${String(index + 1).padStart(3,'0')}`)) {
        throw new Error('The encrypted index contains invalid split media references.');
      }
      const chunks = await Promise.all(entry.parts.map(part => readBytes(part)));
      const total = chunks.reduce((size,chunk) => size + chunk.byteLength,0);
      bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(new Uint8Array(chunk),offset); offset += chunk.byteLength; }
    } else bytes = await readBytes(name);
    let plain;
    try { plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBytes(entry.iv)},key,bytes); }
    catch (error) { if (error.name === 'OperationError') throw new Error('An encrypted media file does not match this index.'); throw error; }
    const url = URL.createObjectURL(new Blob([plain],{type:entry.type}));
    urls.set(name,url);
    return url;
  };
  return {data,urls,index,loadMedia};
}


const form = document.querySelector('#pack-form');
const output = document.querySelector('#output');
const message = document.querySelector('#message');
let links = [];
form.onsubmit = async event => {
  event.preventDefault();
  const submit = form.querySelector('button');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const password = form.elements.secret.value;
    if (password !== form.elements.repeat.value) throw new Error('The passwords do not match.');
    const files = new Map(Array.from(form.elements.source.files,file=>[file.webkitRelativePath.split('/').slice(1).join('/'),file]));
    const source = files.get('catalog.json');
    if (!source) throw new Error('Choose a folder with catalog.json at its top level.');
    const catalog = JSON.parse(await source.text());
    message.textContent = 'Encrypting photos on this device…';
    const packed = await packVault({...catalog,found:catalog.found??[]},path=>{
      const file = files.get(path);
      if (!file) throw new Error('Missing photo: ' + path);
      return file;
    },password);
    const entries = new Map([['index.encrypted.json',new Blob([JSON.stringify(packed.envelope)],{type:'application/json'})]]);
    for (const [name,bytes] of packed.files) entries.set(name,new Blob([bytes]));
    for (const url of links) URL.revokeObjectURL(url);
    links = [];
    output.replaceChildren();
    if (window.showDirectoryPicker) {
      const save = document.createElement('button');
      save.className = 'primary';
      save.textContent = 'Save all to an empty folder';
      save.onclick = async () => {
        try {
          const dir = await window.showDirectoryPicker({mode:'readwrite'});
          for await (const name of dir.keys()) throw new Error('Choose an empty output folder.');
          // Write the index last so a partial save cannot appear complete.
          for (const [name,blob] of [...entries].reverse()) {
            const handle = await dir.getFileHandle(name,{create:true});
            const stream = await handle.createWritable();
            await stream.write(blob); await stream.close();
          }
          message.textContent = 'Library saved. Open it from Your local library in the atlas.';
        } catch (error) {if(error.name!=='AbortError')message.textContent=error.message;}
      };
      output.append(save);
    }
    const list = document.createElement('ul');
    for (const [name,blob] of entries) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob); links.push(link.href);
      link.download = name; link.textContent = name;
      const item = document.createElement('li'); item.append(link); list.append(item);
    }
    output.append(list);
    form.reset();
    message.textContent = 'Encrypted. Save the index and every image file together.';
  } catch (error) {message.textContent = error.message;}
  finally {submit.disabled=false;}
};

})();