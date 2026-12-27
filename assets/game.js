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

const WORLD_WIDTH = 1400;
const WORLD_HEIGHT = 700;
const EARTH_CIRCUMFERENCE_KM = 40075.017;
const MERIDIAN_HALF_KM = 20003.932;
const WORLD_CITIES = [
  ['Reykjavík',64.1466,-21.9426],['London',51.5072,-.1276],['Paris',48.8566,2.3522],['Madrid',40.4168,-3.7038],['Rome',41.9028,12.4964],['Berlin',52.52,13.405],['Tallinn',59.437,24.7536],['Athens',37.9838,23.7275],['Cairo',30.0444,31.2357],['Nairobi',-1.2921,36.8219],['Cape Town',-33.9249,18.4241],['Dubai',25.2048,55.2708],['Mumbai',19.076,72.8777],['Delhi',28.6139,77.209],['Bangkok',13.7563,100.5018],['Singapore',1.3521,103.8198],['Beijing',39.9042,116.4074],['Tokyo',35.6762,139.6503],['Seoul',37.5665,126.978],['Jakarta',-6.2088,106.8456],['Sydney',-33.8688,151.2093],['Auckland',-36.8509,174.7645],['Honolulu',21.3099,-157.8581],['Vancouver',49.2827,-123.1207],['San Francisco',37.7749,-122.4194],['Los Angeles',34.0522,-118.2437],['Mexico City',19.4326,-99.1332],['Havana',23.1136,-82.3666],['New York',40.7128,-74.006],['Toronto',43.6532,-79.3832],['Rio de Janeiro',-22.9068,-43.1729],['Buenos Aires',-34.6037,-58.3816],['Santiago',-33.4489,-70.6693],['Brasília',-15.7939,-47.8828],['Istanbul',41.0082,28.9784],['Bucharest',44.4268,26.1025],['Moscow',55.7558,37.6173],['Tbilisi',41.7151,44.8271],['Ulaanbaatar',47.9184,106.9177],['Anchorage',61.2181,-149.9003]
];
function project(lat,lng) {
  return {x:(lng + 180) * WORLD_WIDTH / 360, y:(90 - lat) * WORLD_HEIGHT / 180};
}

class AtlasMap {
  constructor(element,onSelect,onDiscover,onConnections=()=>{}){
    this.onDiscover=onDiscover;
    this.onConnections=onConnections;
    this.element=element;this.world=element.querySelector('.map-world');this.pins=element.querySelector('#pins');this.leafletElement=element.querySelector('#leaflet-map');this.onSelect=onSelect;this.photos=[];this.allPhotos=[];this.selected=null;this.found=new Set();this.pan={x:0,y:0};this.scale=.5;this.userMoved=false;
    this.mode='map';this.globeCenterLat=0;this.globeCenterLng=0;
    this.leafletMap=L.map(this.leafletElement,{zoomControl:false,attributionControl:true,scrollWheelZoom:true,doubleClickZoom:true,touchZoom:true,dragging:true,keyboard:true,zoomSnap:.25,zoomDelta:.5,wheelPxPerZoomLevel:60,minZoom:1,maxZoom:19,worldCopyJump:false});
    this.leafletTiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{minZoom:1,maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap">Report map issue</a>'}).addTo(this.leafletMap);
    this.markerLayer=L.markerClusterGroup({maxClusterRadius:42,showCoverageOnHover:false,zoomToBoundsOnClick:true,spiderfyOnMaxZoom:true,removeOutsideVisibleBounds:false,iconCreateFunction:cluster=>this.createClusterIcon(cluster)}).addTo(this.leafletMap);
    let portal;
    try{portal=JSON.parse(sessionStorage.getItem('merry-connections-star')||'null');}catch{}
    if(!portal||!Number.isFinite(portal.lat)||!Number.isFinite(portal.lng)){
      portal={lat:-50+Math.random()*120,lng:-178+Math.random()*356};
      try{sessionStorage.setItem('merry-connections-star',JSON.stringify(portal));}catch{}
    }
    const portalIcon=L.divIcon({className:'atlas-location-pin-wrap',html:'<span class="atlas-location-pin atlas-location-pin--unfound" aria-label="Star"><b>✦</b></span>',iconSize:[38,38],iconAnchor:[19,19]});
    this.connectionsMarker=L.marker([portal.lat,portal.lng],{icon:portalIcon,keyboard:true,zIndexOffset:1000}).addTo(this.leafletMap);
    this.connectionsMarker.on('click',event=>{L.DomEvent.stopPropagation(event);this.onConnections();});
    this.leafletMap.on('zoomend moveend',()=>{if(this.mode==='map'){this.updateLeafletStatus();if(this.lastClose!==this.isCloseZoom())this.renderLeafletPins();}});
    this.globeOverlay=document.createElement('div');this.globeOverlay.className='globe-overlay';this.globeOverlay.setAttribute('aria-hidden','true');
    this.globeLabels=document.createElement('div');this.globeLabels.className='globe-labels';this.globeOverlay.append(this.globeLabels);element.append(this.globeOverlay);
    this.pinNodes = new Map();
    const resize = () => this.userMoved ? this.update() : this.reset();
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(resize);
      this.resizeObserver.observe(element);
    } else {
      window.addEventListener('resize', resize);
    }
    this.bindGestures();
    this.reset();
  }
  bindGestures() {
    const map = this.element;
    const pointers = new Map();
    const localPoint = event => {
      const bounds = map.getBoundingClientRect();
      return {x:event.clientX - bounds.left - map.clientWidth / 2,
              y:event.clientY - bounds.top - map.clientHeight / 2};
    };
    const gesture = () => {
      const [a,b] = pointers.values();
      if (!b) return {center:a, distance:0};
      return {center:{x:(a.x+b.x)/2, y:(a.y+b.y)/2}, distance:Math.hypot(a.x-b.x,a.y-b.y)};
    };
    map.addEventListener('pointerdown', event => {
      if(this.mode!=='globe')return;
      if(this.globeMap)return;
      if (event.button !== 0 || event.target.closest('button') || pointers.size >= 2) return;
      pointers.set(event.pointerId, localPoint(event));
      map.setPointerCapture(event.pointerId);
      map.focus({preventScroll:true});
      map.classList.add('dragging');
      event.preventDefault();
    });
    map.addEventListener('pointermove', event => {
      if(this.mode!=='globe')return;
      if (!pointers.has(event.pointerId)) return;
      const before = gesture();
      pointers.set(event.pointerId, localPoint(event));
      const after = gesture();
      const factor = before.distance > 0 && after.distance > 0 ? after.distance / before.distance : 1;
      this.moveView(factor, before.center, after.center);
    });
    const release = event => {
      pointers.delete(event.pointerId);
      if (!pointers.size) map.classList.remove('dragging');
    };
    for (const type of ['pointerup','pointercancel','lostpointercapture']) map.addEventListener(type, release);

    let safariScale = null;
    map.addEventListener('gesturestart', event => {
      if(this.globeMap)return;
      event.preventDefault();
      safariScale = event.scale || 1;
    }, {passive:false});
    map.addEventListener('gesturechange', event => {
      if(this.globeMap)return;
      event.preventDefault();
      if (safariScale && pointers.size < 2) this.zoom(event.scale / safariScale, localPoint(event));
      safariScale = event.scale;
    }, {passive:false});
    map.addEventListener('gestureend', event => {
      if(this.globeMap)return;
      event.preventDefault();
      safariScale = null;
    }, {passive:false});
    map.addEventListener('wheel', event => {
      if(this.mode!=='globe')return;
      if(this.globeMap)return;
      event.preventDefault();
      if (safariScale || pointers.size >= 2) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.clientHeight : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      if (!event.ctrlKey && (event.shiftKey || Math.abs(dx) > Math.abs(dy))) {
        this.moveView(1, {x:0,y:0}, {x:-(dx || dy), y:event.shiftKey ? 0 : -dy});
      } else {
        const rate = event.ctrlKey ? 0.012 : 0.003;
        const exponent = Math.max(-1, Math.min(1, -dy * rate));
        this.zoom(Math.exp(exponent), localPoint(event));
      }
    }, {passive:false});
    map.addEventListener('dblclick', event => {
      if(this.mode!=='globe')return;
      if(this.globeMap)return;
      if (!event.target.closest('button')) this.zoom(2, localPoint(event));
    });
  }

  moveView(factor, from, to) {
    if (!this.overviewScale || !Number.isFinite(factor) || factor <= 0) return;
    const previous = this.scale || this.overviewScale;
    const maxScale=Math.max(this.overviewScale*64,this.discoveryScale*4);
    this.scale = Math.max(this.overviewScale, Math.min(maxScale, previous * factor));
    if(this.mode==='globe'){
      const ratio=Math.max(1,previous/this.overviewScale);
      if(ratio<=5){
        const radius=Math.max(80,Math.min(this.element.clientWidth*.44,this.element.clientHeight*.44))*ratio;
        this.globeCenterLng=((this.globeCenterLng-(to.x-from.x)/radius*90+540)%360)-180;
        this.globeCenterLat=Math.max(-89,Math.min(89,this.globeCenterLat+(to.y-from.y)/radius*90));
      }else{
        this.globeCenterLng=((this.globeCenterLng-(to.x-from.x)/this.scale/WORLD_WIDTH*360+540)%360)-180;
        this.globeCenterLat=Math.max(-89,Math.min(89,this.globeCenterLat+(to.y-from.y)/this.scale/WORLD_HEIGHT*180));
      }
      this.userMoved=true;this.update();return;
    }
    const ratio = this.scale / previous;
    this.pan = {x:to.x - (from.x - this.pan.x) * ratio, y:to.y - (from.y - this.pan.y) * ratio};
    this.userMoved = true;
    this.update();
  }
  get overviewScale(){return Math.min(this.element.clientWidth / WORLD_WIDTH, this.element.clientHeight / WORLD_HEIGHT);}
  get centerLatitude(){if(this.mode==='globe')return this.globeCenterLat;return this.leafletMap.getCenter().lat;}
  get centerLongitude(){if(this.mode==='globe')return this.globeCenterLng;return this.leafletMap.getCenter().lng;}
  get viewKilometers(){
    if(this.mode==='map'){
      const bounds=this.leafletMap.getBounds(),center=this.leafletMap.getCenter();
      const longitudeSpan=Math.abs(bounds.getEast()-bounds.getWest());
      const width=longitudeSpan>=359?EARTH_CIRCUMFERENCE_KM*1000*Math.max(.02,Math.cos(center.lat*Math.PI/180)):this.leafletMap.distance([center.lat,bounds.getWest()],[center.lat,bounds.getEast()]);
      return Math.max(width,this.leafletMap.distance([bounds.getNorth(),center.lng],[bounds.getSouth(),center.lng]))/1000;
    }
    const latitude=this.centerLatitude*Math.PI/180;const widthKm=this.element.clientWidth*EARTH_CIRCUMFERENCE_KM*Math.cos(latitude)/(WORLD_WIDTH*this.scale);const heightKm=this.element.clientHeight*MERIDIAN_HALF_KM/(WORLD_HEIGHT*this.scale);return Math.max(widthKm,heightKm);
  }
  get discoveryZoom(){
    const latitude=this.centerLatitude*Math.PI/180,resolutionAtZoomOne=EARTH_CIRCUMFERENCE_KM*1000*Math.max(.02,Math.cos(latitude))/(256*2);
    for(let zoom=1;zoom<=19;zoom++)if(Math.max(this.element.clientWidth,this.element.clientHeight)*resolutionAtZoomOne/2**(zoom-1)<=1000)return zoom;
    return 19;
  }
  get discoveryScale(){return this.mode==='map'?this.discoveryZoom:Math.max(this.element.clientWidth*EARTH_CIRCUMFERENCE_KM*Math.cos(this.centerLatitude*Math.PI/180)/WORLD_WIDTH,this.element.clientHeight*MERIDIAN_HALF_KM/WORLD_HEIGHT)/1.4;}
  isCloseZoom(){return this.mode==='map'?this.leafletMap.getZoom()>=this.discoveryZoom:this.scale>=this.discoveryScale;}
  reset(){
    this.userMoved=false;this.pan={x:0,y:0};
    if(this.mode==='map'){this.lastClose=null;this.leafletMap.fitWorld({animate:false});this.leafletMap.setZoom(Math.min(1.5,this.leafletMap.getZoom()),{animate:false});this.leafletMap.invalidateSize({pan:false});this.update();return;}
    this.scale=this.overviewScale;this.globeCenterLat=0;this.globeCenterLng=0;if(this.globeMap)this.globeMap.jumpTo({center:[0,0],zoom:0});this.update();
  }
  zoom(factor, anchor=null) {
    if(this.mode==='map'){
      const target=Math.max(1,Math.min(19,this.leafletMap.getZoom()+Math.log2(factor)));
      if(anchor)this.leafletMap.setZoomAround([this.element.clientWidth/2+anchor.x,this.element.clientHeight/2+anchor.y],target);
      else this.leafletMap.setZoom(target);
      return;
    }
    this.moveView(factor,anchor||{x:0,y:0},anchor||{x:0,y:0});
  }
  focus(photo){if(this.mode==='map'){this.leafletMap.panTo([photo.lat,photo.lng]);this.userMoved=true;return;}if(this.mode==='globe'){this.globeCenterLat=photo.lat;this.globeCenterLng=photo.lng;this.userMoved=true;this.update();return;}const p=project(photo.lat,photo.lng);this.pan={x:-(p.x-700)*this.scale,y:-(p.y-350)*this.scale};this.userMoved=true;this.update();}
  focusToDiscovery(photo){
    if(this.mode==='map'){this.leafletMap.flyTo([photo.lat,photo.lng],this.discoveryZoom,{duration:.45});this.userMoved=true;return;}
    if(this.mode==='globe'){this.globeCenterLat=photo.lat;this.globeCenterLng=photo.lng;}
    else {const point=project(photo.lat,photo.lng);this.pan={x:-(point.x-700)*this.scale,y:-(point.y-350)*this.scale};}
    const target=this.discoveryScale*1.55;this.scale=Math.max(this.scale,target);
    if(this.mode==='map'){const point=project(photo.lat,photo.lng);this.pan={x:-(point.x-700)*this.scale,y:-(point.y-350)*this.scale};}
    this.userMoved=true;this.update();
  }
  expandLocationCluster(photos){
    if(photos.length<2){this.onSelect(photos[0].id);return;}
    if(this.mode==='globe'){
      const vectors=photos.map(photo=>{const lat=photo.lat*Math.PI/180,lng=photo.lng*Math.PI/180;return [Math.cos(lat)*Math.cos(lng),Math.cos(lat)*Math.sin(lng),Math.sin(lat)];});
      const mean=vectors.reduce((sum,v)=>sum.map((x,i)=>x+v[i]),[0,0,0]);
      this.globeCenterLng=Math.atan2(mean[1],mean[0])*180/Math.PI;this.globeCenterLat=Math.atan2(mean[2],Math.hypot(mean[0],mean[1]))*180/Math.PI;
      this.scale=Math.min(Math.max(this.overviewScale*64,this.discoveryScale*4),this.scale*2.2);
    }else{
      const points=photos.map(photo=>project(photo.lat,photo.lng));
      const x=points.reduce((sum,point)=>sum+point.x,0)/points.length,y=points.reduce((sum,point)=>sum+point.y,0)/points.length;
      this.scale=Math.min(Math.max(this.overviewScale*64,this.discoveryScale*4),this.scale*2.2);
      this.pan={x:-(x-700)*this.scale,y:-(y-350)*this.scale};
    }
    this.userMoved=true;this.update();
  }
  fit(photos=this.photos){
    if(!photos.length)return this.reset();
    if(this.mode==='map'){
      const valid=photos.filter(photo=>Number.isFinite(photo.lat)&&Number.isFinite(photo.lng));if(!valid.length)return;
      if(valid.length===1)this.leafletMap.flyTo([valid[0].lat,valid[0].lng],this.discoveryZoom,{duration:.45});
      else this.leafletMap.fitBounds(L.latLngBounds(valid.map(photo=>[photo.lat,photo.lng])),{padding:[70,70],maxZoom:this.discoveryZoom,animate:false});
      this.userMoved=true;return;
    }
    if(this.mode==='globe'){
      const points=photos.map(photo=>project(photo.lat,photo.lng));
      if(photos.length===1){this.globeCenterLat=photos[0].lat;this.globeCenterLng=photos[0].lng;this.scale=this.overviewScale*4;this.userMoved=true;this.update();return;}
      const vectors=photos.map(photo=>{const lat=photo.lat*Math.PI/180,lng=photo.lng*Math.PI/180;return [Math.cos(lat)*Math.cos(lng),Math.cos(lat)*Math.sin(lng),Math.sin(lat)];});
      const mean=vectors.reduce((sum,v)=>sum.map((x,i)=>x+v[i]),[0,0,0]);
      this.globeCenterLng=Math.atan2(mean[1],mean[0])*180/Math.PI;this.globeCenterLat=Math.atan2(mean[2],Math.hypot(mean[0],mean[1]))*180/Math.PI;
      const xs=points.map(point=>point.x),ys=points.map(point=>point.y),spanX=Math.max(...xs)-Math.min(...xs),spanY=Math.max(...ys)-Math.min(...ys);
      this.scale=Math.max(this.overviewScale,Math.min(this.overviewScale*4,(this.element.clientWidth-140)/Math.max(1,spanX),(this.element.clientHeight-190)/Math.max(1,spanY)));
      this.userMoved=true;this.update();return;
    }
    if(photos.length===1){this.scale=this.overviewScale*4;return this.focus(photos[0]);}
    const points=photos.map(p=>project(p.lat,p.lng));const xs=points.map(p=>p.x),ys=points.map(p=>p.y);const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);this.scale=Math.min(this.overviewScale*4,(this.element.clientWidth-140)/Math.max(1,maxX-minX),(this.element.clientHeight-190)/Math.max(1,maxY-minY));this.scale=Math.max(this.overviewScale,this.scale);this.pan={x:-(.5*(minX+maxX)-700)*this.scale,y:-(.5*(minY+maxY)-350)*this.scale+20};this.userMoved=true;this.update();
  }
  setData(photos,selected,found,photoMarkup,allPhotos=photos,highlightMatches=false){this.photos=photos;this.allPhotos=allPhotos;this.selected=selected;this.found=found;this.photoMarkup=photoMarkup;this.highlightMatches=highlightMatches;this.update();}
  update(){
    if(this.mode==='map'){
      this.leafletElement.style.display='block';this.world.style.display='none';this.globeOverlay.style.display='none';
      this.renderLeafletPins();this.updateLeafletStatus();return;
    }
  }
  createClusterIcon(cluster){
    const markers=cluster.getAllChildMarkers();
    const photos=markers.reduce((total,marker)=>total+(marker.options.photoRecords?.length||1),0);
    const found=markers.some(marker=>marker.options.foundRecords?.length);
    const undiscovered=markers.some(marker=>marker.options.unfoundRecords?.length);
    const matched=markers.some(marker=>marker.options.isMatch);
    const kind=found&&undiscovered?'mixed':found?'found':'unfound';
    const symbol=kind==='mixed'?'★<i>✦</i>':kind==='found'?'★':'✦';
    return L.divIcon({className:'atlas-cluster-wrap',html:`<span class="atlas-cluster atlas-cluster--${kind}${matched?' is-match':''}"><b>${symbol}</b><small>${photos}</small></span>`,iconSize:[46,46],iconAnchor:[23,23]});
  }
  updateLeafletStatus(){
    const close=this.isCloseZoom();
    const count=document.getElementById('map-count');
    if(count)count.textContent=close?'Click a photo to uncover it':'Click a marker or cluster to zoom in';
    const label=document.getElementById('scale-label');
    if(label){const view=this.viewKilometers;label.textContent=view<100?`~${Math.max(1,Math.round(view))} km view`:`${this.leafletMap.getZoom().toFixed(1)}×`;}
  }
  renderLeafletPins(){
    if(!this.markerLayer||this.mode!=='map')return;
    const close=this.isCloseZoom(),matching=new Set(this.photos.map(photo=>photo.id));
    const groups=new Map();
    for(const photo of this.allPhotos){
      if(!Number.isFinite(photo.lat)||!Number.isFinite(photo.lng))continue;
      const key=`${photo.lat.toFixed(5)},${photo.lng.toFixed(5)}`;
      if(!groups.has(key))groups.set(key,{lat:photo.lat,lng:photo.lng,photos:[]});
      groups.get(key).photos.push(photo);
    }
    const markers=[];
    const createMarker=(photoRecords,lat,lng,kind,foundRecords=[],unfoundRecords=[])=>{
      let icon,html,title;
      if(kind==='photo'){
        const photo=photoRecords[0],isFound=this.found.has(photo.id),isMatch=matching.has(photo.id);
        html=`<span class="atlas-photo-pin${isFound?' is-found':''}${isMatch?' is-match':''}">${this.photoMarkup(photo)}</span>`;
        icon=L.divIcon({className:'atlas-photo-pin-wrap',html,iconSize:[56,64],iconAnchor:[28,60]});
        title=`${photo.title} · ${photo.place}`;
      }else{
        const mixed=foundRecords.length>0&&unfoundRecords.length>0;
        const found=foundRecords.length>0;
        const symbol=mixed?'<b>★</b><i>✦</i>':found?'<b>★</b>':'<b>✦</b>';
        const count=photoRecords.length>1?`<small>${photoRecords.length}</small>`:'';
        const matched=photoRecords.some(photo=>matching.has(photo.id));
        html=`<span class="atlas-location-pin atlas-location-pin--${mixed?'mixed':found?'found':'unfound'}${matched?' is-match':''}">${symbol}${count}</span>`;
        icon=L.divIcon({className:'atlas-location-pin-wrap',html,iconSize:[38,38],iconAnchor:[19,19]});
        title=`${photoRecords.length} photo${photoRecords.length===1?'':'s'} · ${photoRecords[0].place}`;
      }
      const marker=L.marker([lat,lng],{icon,title,keyboard:true,photoRecords,foundRecords,unfoundRecords,kind,isMatch:photoRecords.some(photo=>matching.has(photo.id))});
      marker.on('click',()=>{
        if(kind!=='photo'){
          if(unfoundRecords.length){this.leafletMap.flyTo([lat,lng],Math.max(this.leafletMap.getZoom()+1,this.discoveryZoom),{duration:.4});return;}
          if(foundRecords[0])this.onSelect(foundRecords[0].id);
          return;
        }
        const photo=photoRecords[0];
        if(this.found.has(photo.id)){this.onSelect(photo.id);return;}
        Promise.resolve(this.onDiscover?.([photo])).then(()=>this.onSelect(photo.id)).catch(()=>{});
      });
      markers.push(marker);
    };
    if(close){
      for(const location of groups.values())for(const photo of location.photos)createMarker([photo],location.lat,location.lng,'photo',this.found.has(photo.id)?[photo]:[],this.found.has(photo.id)?[]:[photo]);
    }else{
      for(const location of groups.values()){
        const foundRecords=location.photos.filter(photo=>this.found.has(photo.id));
        const unfoundRecords=location.photos.filter(photo=>!this.found.has(photo.id));
        createMarker(location.photos,location.lat,location.lng,'location',foundRecords,unfoundRecords);
      }
    }
    this.markerLayer.clearLayers();this.markerLayer.addLayers(markers);this.lastClose=close;
  }
  globePoint(lat,lng){
    const phi=lat*Math.PI/180,phi0=this.globeCenterLat*Math.PI/180,delta=(lng-this.globeCenterLng)*Math.PI/180;
    return {x:Math.cos(phi)*Math.sin(delta),y:Math.cos(phi0)*Math.sin(phi)-Math.sin(phi0)*Math.cos(phi)*Math.cos(delta),z:Math.sin(phi0)*Math.sin(phi)+Math.cos(phi0)*Math.cos(phi)*Math.cos(delta)};
  }
  renderGlobeLabels(){
    this.globeLabels.replaceChildren();
    const ratio=this.scale/this.overviewScale;if(ratio<1.3)return;
    const width=this.element.clientWidth,height=this.element.clientHeight;
    for(const [name,lat,lng] of WORLD_CITIES){const point=this.globePoint(lat,lng);if(point.z<.08)continue;
      const projected=this.globeMap.project([lng,lat]),x=projected.x,y=projected.y;if(x<8||x>width-8||y<35||y>height-8)continue;
      const label=document.createElement('span');label.className='city-label';label.textContent=name;label.style.left=x+'px';label.style.top=y+'px';
      label.style.transform='translate(6px,-50%)';this.globeLabels.append(label);
    }
  }
  renderCityLabels(){
    const ratio=this.scale/this.overviewScale;
    let layer=this.world.querySelector('.city-labels');
    if(!layer){layer=document.createElement('div');layer.className='city-labels';layer.setAttribute('aria-hidden','true');this.world.append(layer);}
    layer.replaceChildren();
    if(ratio<1.35)return;
    const w=this.element.clientWidth,h=this.element.clientHeight;
    const candidates=WORLD_CITIES.map(([name,lat,lng])=>({name,...project(lat,lng)})).map(city=>({...city,
      screenX:(city.x-700)*this.scale+this.pan.x+w/2,
      screenY:(city.y-350)*this.scale+this.pan.y+h/2
    })).filter(city=>city.screenX>8&&city.screenX<w-8&&city.screenY>35&&city.screenY<h-8);
    const visible=[];
    for(const city of candidates){
      if(visible.some(other=>Math.hypot(other.screenX-city.screenX,other.screenY-city.screenY)<52))continue;
      visible.push(city);
      const label=document.createElement('span');
      label.className='city-label';label.textContent=city.name;
      label.style.left=city.x+'px';label.style.top=city.y+'px';
      label.style.transform=`translate(7px,-50%) scale(${1/this.scale})`;
      layer.append(label);
    }
  }
  renderPins(){
    const close=this.scale>=this.discoveryScale,globeMode=this.mode==='globe'&&(Boolean(this.globeMap)||this.scale/this.overviewScale<=5);
    const width=this.element.clientWidth,height=this.element.clientHeight;
    const flatCenter=this.mode==='globe'?project(this.globeCenterLat,this.globeCenterLng):{x:700-this.pan.x/this.scale,y:350-this.pan.y/this.scale};
    const flatPan={x:-(flatCenter.x-700)*this.scale,y:-(flatCenter.y-350)*this.scale};
    const worldPoint=photo=>project(photo.lat,photo.lng);
    const screenPoint=photo=>{
      if(globeMode&&this.globeMap){const facing=this.globePoint(photo.lat,photo.lng);if(facing.z<=0)return null;const p=this.globeMap.project([photo.lng,photo.lat]);return{x:p.x,y:p.y,globe:true};}
      if(globeMode){const point=this.globePoint(photo.lat,photo.lng);if(point.z<=0)return null;const radius=Math.min(width*.82,height*.82)*.47*(this.scale/this.overviewScale);return{x:width/2+point.x*radius,y:height/2-point.y*radius,globe:true};}
      const point=worldPoint(photo);return{x:(point.x-700)*this.scale+flatPan.x+width/2,y:(point.y-350)*this.scale+flatPan.y+height/2,globe:false};
    };
    const withinView=point=>point&&point.x>=25&&point.x<=width-25&&point.y>=35&&point.y<=height-4;
    const keepInView=(point,offset)=>({
      x:Math.max(25,Math.min(width-25,point.x+offset.x))-point.x,
      y:Math.max(35,Math.min(height-4,point.y+offset.y))-point.y
    });
    const clusterKey=(world,screen,pixelSize)=>{
      if(screen.globe)return `g:${Math.floor(screen.x/pixelSize)}:${Math.floor(screen.y/pixelSize)}`;
      const cell=Math.pow(2,Math.ceil(Math.log2(pixelSize/this.scale)));
      return `w:${Math.floor(world.x/cell)}:${Math.floor(world.y/cell)}`;
    };
    const makeGroups=(photos,pixelSize)=>{
      const groups=new Map();
      for(const photo of photos){
        if(photo.lat===null)continue;
        const point=screenPoint(photo);if(!point)continue;
        const world=worldPoint(photo),key=clusterKey(world,point,pixelSize);
        let group=groups.get(key);
        if(!group){group={members:[]};groups.set(key,group);}
        group.members.push({photo,point,world});
      }
      return [...groups.values()].map(group=>{
        // Keep a cluster visible when its average lies just outside the map,
        // even though some of its member locations are still on screen.
        const visible=group.members.filter(member=>withinView(member.point));
        const members=visible.length?visible:group.members;
        return {
          photos:group.members.map(member=>member.photo),
          inView:visible.length>0,
          point:{x:members.reduce((sum,item)=>sum+item.point.x,0)/members.length,y:members.reduce((sum,item)=>sum+item.point.y,0)/members.length,globe:members[0].point.globe},
          worldPoint:{x:members.reduce((sum,item)=>sum+item.world.x,0)/members.length,y:members.reduce((sum,item)=>sum+item.world.y,0)/members.length}
        };
      });
    };
    const foundByLocation=new Map();
    for(const photo of this.allPhotos){if(!this.found.has(photo.id)||photo.lat===null)continue;const key=`${photo.lat.toFixed(5)},${photo.lng.toFixed(5)}`;if(!foundByLocation.has(key))foundByLocation.set(key,{...photo,locationKey:key});}
    const allStarGroups=makeGroups([...foundByLocation.values()],32).map(group=>({...group,locations:group.photos.map(photo=>photo.locationKey)}));
    const starGroups=allStarGroups.filter(group=>group.inView);
    const matchingIds=new Set(this.photos.map(photo=>photo.id));
    const allUnfoundGroups=close?[]:makeGroups(this.allPhotos.filter(photo=>!this.found.has(photo.id)),32).map(group=>({...group,matched:group.photos.some(photo=>matchingIds.has(photo.id))}));
    for(const group of allUnfoundGroups){
      const nearest=allStarGroups.map(star=>({star,distance:Math.hypot(star.point.x-group.point.x,star.point.y-group.point.y)})).sort((a,b)=>a.distance-b.distance)[0];
      if(!nearest||nearest.distance>=72)continue;
      let angle=Math.atan2(group.point.y-nearest.star.point.y,group.point.x-nearest.star.point.x);
      if(nearest.distance<1){let hash=2166136261;for(const char of group.photos[0].id)hash=Math.imul(hash^char.charCodeAt(0),16777619)>>>0;angle=(hash/0xffffffff)*Math.PI*2;}
      const pushDistance=Math.max(0,68-nearest.distance)+8;
      group.offset=keepInView(group.point,{x:Math.cos(angle)*pushDistance,y:Math.sin(angle)*pushDistance});
    }
    const visibleUnfoundGroups=allUnfoundGroups.filter(group=>group.inView);
    const visiblePhotos=[];
    if(close){
      const groups=makeGroups(this.allPhotos.filter(photo=>!this.found.has(photo.id)),64);
      for(const group of groups){
        const items=group.photos.map(photo=>({photo,point:screenPoint(photo),worldPoint:worldPoint(photo)})).filter(item=>item.point);
        const overlapsStar=allStarGroups.some(star=>Math.hypot(star.point.x-group.point.x,star.point.y-group.point.y)<58);
        if(items.length===1&&!overlapsStar){visiblePhotos.push(...items.filter(item=>withinView(item.point)));continue;}
        items.sort((a,b)=>a.photo.id.localeCompare(b.photo.id));
        const radius=items.length===1?52:Math.min(86,48+items.length*7);
        let hash=2166136261;
        for(const char of items[0].photo.id)hash=Math.imul(hash^char.charCodeAt(0),16777619)>>>0;
        const startAngle=(hash/0xffffffff)*Math.PI*2;
        items.forEach((item,index)=>{
          const angle=startAngle+(Math.PI*2*index/items.length);
          item.offset=keepInView(item.point,{x:group.point.x+Math.cos(angle)*radius-item.point.x,y:group.point.y+Math.sin(angle)*radius-item.point.y});
          if(withinView({x:item.point.x+item.offset.x,y:item.point.y+item.offset.y}))visiblePhotos.push(item);
        });
      }
    }
    document.getElementById('map-count').textContent=close?'Click a photo to uncover it':'Click a marker to open a memory';
    const targets=new Map();
    for(const group of starGroups){const key='star:'+group.locations.sort().join('|');targets.set(key,{photo:group.photos[0],point:group.point,worldPoint:group.worldPoint,type:group.photos.length>1?'cluster':'star',count:group.photos.length,photos:group.photos});}
    for(const group of visibleUnfoundGroups){const photo=group.photos[0],key='unfound:'+group.photos.map(item=>item.id).sort().join('|');targets.set(key,{photo,point:group.point,worldPoint:group.worldPoint,offset:group.offset,type:group.photos.length>1?'unfound-cluster':'unfound',count:group.photos.length,photos:group.photos,matched:group.matched});}
    for(const {photo,point,worldPoint,offset} of visiblePhotos)targets.set('photo:'+photo.id,{photo,point,worldPoint,offset,type:'photo'});
    for(const [key,entry] of this.pinNodes){if(!targets.has(key)){entry.button.remove();this.pinNodes.delete(key);}}
    for(const [key,{photo,point,worldPoint,offset,type,count,photos,matched}] of targets){
      let entry=this.pinNodes.get(key);
      if(!entry||entry.photo!==photo||entry.type!==type){entry?.button.remove();const button=document.createElement('button');button.type='button';button.addEventListener('pointerdown',event=>event.stopPropagation());button.onclick=event=>{event.stopPropagation();if(type==='unfound-cluster'||type==='cluster'){this.expandLocationCluster(photos);return;}if((type==='unfound'||type==='photo')&&!this.found.has(photo.id)){Promise.resolve(this.onDiscover?.([photo])).then(()=>this.onSelect(photo.id)).catch(()=>{});return;}this.onSelect(photo.id);};this.pins.append(button);entry={button,photo,type};this.pinNodes.set(key,entry);}
      const button=entry.button;
      const foundPin=type==='star'||type==='cluster',unfoundPin=type==='unfound'||type==='unfound-cluster';
      button.className=foundPin?'pin location-star'+(type==='cluster'?' clustered-star':''):type==='unfound-cluster'?'pin unfound-location clustered-unfound'+(matched?' search-result':''):type==='unfound'?'pin unfound-location'+(matched?' search-result':''):type==='photo'?'pin photo-pin'+(matchingIds.has(photo.id)?' search-result':'')+(photo.id===this.selected?' selected':''):'pin';
      button.setAttribute('aria-label',type==='star'?'Found location: '+photo.place:type==='cluster'?`${count} found locations near ${photo.place}`:type==='unfound-cluster'?`${count} undiscovered photo locations near ${photo.place}`:type==='unfound'?`Undiscovered photo near ${photo.place}`:photo.title+', '+photo.place);
      if(type==='star'||type==='cluster')button.innerHTML=`<span aria-hidden="true">★</span>${type==='cluster'?`<small aria-hidden="true">${count}</small>`:''}`;
      else if(unfoundPin)button.innerHTML=count>1?`<span aria-hidden="true">✦</span><small aria-hidden="true">${count}</small>`:'<span aria-hidden="true">✦</span>';
      else button.innerHTML=`<span class="pin-image">${this.photoMarkup(photo)}</span><span class="pin-dot"></span>`;
      button.style.left=point.globe?point.x+(offset?.x||0)+'px':worldPoint.x+(offset?.x||0)/this.scale+'px';
      button.style.top=point.globe?point.y+(offset?.y||0)+'px':worldPoint.y+(offset?.y||0)/this.scale+'px';
      button.style.transform=point.globe?'translate(-50%,-50%)':`translate(-50%,-${type==='photo'?'100%':'50%'}) scale(${1/this.scale})`;
    }
  }
}


const $=selector=>document.querySelector(selector);
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iconPaths={search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',map:'<path d="m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3V5Zm6-3v17m6-14v17"/>',heart:'<path d="M20.5 4.5a5 5 0 0 0-7 0L12 6l-1.5-1.5a5 5 0 0 0-7 7L12 20l8.5-8.5a5 5 0 0 0 0-7Z"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18"/>',pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',expand:'<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',globe:'<circle cx="12" cy="12" r="9.5"/><path d="M2.8 8h18.4M2.8 16h18.4M12 2.5c2.4 2.5 3.5 5.7 3.5 9.5s-1.1 7-3.5 9.5C9.6 19 8.5 15.8 8.5 12S9.6 5 12 2.5Z"/>',mouse:'<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 2v7M6 9h12"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5a2.5 2.5 0 1 1 4.3 1.7c-1.5 1-1.8 1.3-1.8 2.8m0 3h.01"/>',check:'<path d="m4 12 5 5L20 6"/>',filter:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="9" cy="18" r="2" fill="currentColor"/>'};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name]||''}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));

let activeVault = null;
const photoView = (photo,classes) => photoMarkup(photo,classes,activeVault?.urls);
const state={photos:[],query:'',month:'',tags:[],foundOnly:false,found:new Set(),foundLocations:new Set(),selected:null};
let matches=[],toastTimeout;
const atlas=new AtlasMap($('#map'),id=>selectPhoto(id), collectPhotos, openConnectionsGame);

function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('#toast').classList.remove('visible'),3500);}
function locationKey(photo){return photo.lat===null?`unplaced:${photo.id}`:`${photo.lat.toFixed(5)},${photo.lng.toFixed(5)}`;}
function readCookie(){const item=document.cookie.split('; ').find(part=>part.startsWith('merry_progress='));return item?decodeURIComponent(item.slice('merry_progress='.length)):'';}
function writeCookie(value){document.cookie=`merry_progress=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`;}
const progressResetMarker='merry-xccmas-progress-reset-20261224';
const rememberedPasswordKey='merry-xccmas-library-password';
const urlParams=new URLSearchParams(location.search);
const rememberPasswordRequested=urlParams.get('remember')==='1';
const logoutRequested=urlParams.get('logout')==='1';
let startWithFreshProgress=false;
if(logoutRequested){try{localStorage.removeItem(rememberedPasswordKey);}catch{}urlParams.delete('logout');const cleanQuery=urlParams.toString();history.replaceState(null,'',location.pathname+(cleanQuery?`?${cleanQuery}`:'')+location.hash);}
try{if(localStorage.getItem(progressResetMarker)!=='done'){writeCookie('');localStorage.setItem(progressResetMarker,'pending');}startWithFreshProgress=localStorage.getItem(progressResetMarker)==='pending';}catch{writeCookie('');startWithFreshProgress=true;}
function packBits(values,ordered){const bytes=new Uint8Array(Math.ceil(ordered.length/8)),set=new Set(values);ordered.forEach((value,i)=>{if(set.has(value))bytes[i>>3]|=1<<(i&7);});return btoa(String.fromCharCode(...bytes));}
function unpackBits(bits,ordered){try{const bytes=Uint8Array.from(atob(bits),c=>c.charCodeAt(0));return new Set(ordered.filter((_,i)=>Boolean(bytes[i>>3]&(1<<(i&7)))));}catch{return new Set();}}
function saveProgress(){if(!activeVault?.data.libraryId)return;const photos=state.photos.map(p=>p.id),locations=[...new Set(state.photos.map(locationKey))];writeCookie(`${activeVault.data.libraryId}.${packBits(state.found,photos)}.${packBits(state.foundLocations,locations)}`);}
async function selectPhoto(id,{focus=false}={}){
  if(!state.found.has(id))return;
  const photo=state.photos.find(item=>item.id===id);
  if(!photo)return;
  try{if(activeVault?.loadMedia)await activeVault.loadMedia(photo.image);}
  catch(error){toast(`Could not open this photo: ${error.message}`);return;}
  state.selected=id;render();$('#inspector').classList.remove('mobile-hidden');
  if(focus)atlas.focus(photo);
}
function updateFilters(){
  state.query = $('#search').value.trim();
  state.month = $('#date-search').value.trim();
  render();
}
function clearFilters(){
  state.foundOnly = false;
  for (const id of ['search','date-search']) $('#' + id).value = '';
  updateFilters();
}
async function collectPhotos(photos){
  const fresh=photos.filter(photo=>!state.found.has(photo.id));
  for(const photo of fresh){state.found.add(photo.id);state.foundLocations.add(locationKey(photo));}
  if(!fresh.length)return;
  saveProgress();
  try{
    await Promise.all(fresh.map(photo=>activeVault.loadMedia(photo.image)));
    render();
    toast(fresh.length===1?'Memory found · '+fresh[0].title:'New memories added to your collection');
  }catch(error){
    for(const photo of fresh)state.found.delete(photo.id);
    for(const key of [...state.foundLocations])if(!state.photos.some(photo=>locationKey(photo)===key&&state.found.has(photo.id)))state.foundLocations.delete(key);
    saveProgress();render();toast(`Could not open this photo: ${error.message}`);throw error;
  }
}
function render(){
  matches = filterPhotos(state.photos, {
    query: state.query, month: state.month, foundOnly: state.foundOnly, found: state.found
  });
  for (const [id,active] of [['explore',!state.foundOnly],['found',state.foundOnly]]) {
    $('#' + id).classList.toggle('active',active);
    $('#' + id).setAttribute('aria-pressed',String(active));
  }
  atlas.setData(matches.filter(p=>p.lat !== null),state.selected,state.found,photoView,state.photos.filter(p=>p.lat!==null),Boolean(state.query||state.month));
  renderCollection();
  renderInspector();
}
function renderCollection(){
  const collection = state.photos.filter(photo => state.found.has(photo.id));
  $('#found-count').textContent = collection.length;
  const list = $('#photo-list');
  list.replaceChildren();
  for (const photo of collection) {
    const button = document.createElement('button');
    button.className = 'photo-card is-found' + (photo.id === state.selected ? ' selected' : '');
    button.dataset.id = photo.id;
    button.innerHTML = photoView(photo);
    button.onclick = () => selectPhoto(photo.id);
    list.append(button);
  }
  if (!collection.length) list.textContent = 'Choose a photo date, click Locate, then zoom in to uncover your first photograph.';
  const dates = new Set(collection.map(p => p.date.slice(0,10)));
  const keywords = new Set(collection.flatMap(p => p.tags));
  for (const [selector, values, field] of [['#found-dates',dates,'#date-search'],['#found-keywords',keywords,null]]) {
    const group = $(selector);
    group.replaceChildren();
    for (const value of values) {
      const chip = document.createElement(field?'button':'span');
      chip.className = 'chip';
      chip.textContent = value;
      if(field)chip.onclick = () => { $(field).value = value; updateFilters(); };
      group.append(chip);
    }
  }
  $('#collection-empty').hidden = collection.length > 0;
  $('#reset-collected').hidden = collection.length === 0;
}

function renderInspector(){
  const panel=$('#inspector');const p=state.photos.find(p=>p.id===state.selected);
  if(!p){panel.innerHTML='<div class="inspector-empty"><span>✧</span><h2>A story is waiting.</h2><p>Select a photo on the map<br>to unwrap a little memory.</p></div>';panel.classList.add('mobile-hidden');return;}
  const date=new Date(p.date);
  panel.innerHTML=`<div class="inspector-heading"><div class="eyebrow"><span class="gold-star">✦</span> A MEMORY FOUND</div><button class="close-inspector" aria-label="Close memory details">×</button></div>${photoView(p,'hero-photo')}<div class="location-row">${icon('pin')}<span>${escape(p.place)}</span></div><div class="photo-date">${icon('calendar')}<span>${date.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})} · ${date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</span></div><p class="caption">${escape(p.caption)}</p><details class="inspector-tags"><summary class="eyebrow">IN THIS PICTURE</summary><div class="chips">${p.tags.map(tag=>`<span class="chip">${escape(tag)}</span>`).join('')}</div></details><p class="inspector-progress">${state.found.size} of ${state.photos.length} on your Christmas trail</p><div class="tree-footer" aria-hidden="true"><img src="assets/tree.svg" alt=""><img src="assets/tree.svg" alt=""><img src="assets/tree.svg" alt=""></div>`;
  if(p.video){const wrap=document.createElement('div');wrap.className='movie-playback';const videoUrl=activeVault?.urls.get(p.video);if(videoUrl){wrap.innerHTML=`<video controls playsinline preload="metadata" aria-label="${escape(p.title)}"><source src="${videoUrl}"></video>`;}else{const button=document.createElement('button');button.className='outline';button.textContent='Play movie';button.onclick=async()=>{button.disabled=true;button.textContent='Decrypting movie…';try{await activeVault.loadMedia(p.video);renderInspector();}catch(error){button.disabled=false;button.textContent=error.message;}};wrap.append(button);}panel.querySelector('.hero-photo')?.after(wrap);}
  panel.querySelector('.close-inspector').onclick=()=>{if(matchMedia('(max-width:800px)').matches)panel.classList.add('mobile-hidden');else {state.selected=null;render();}};
}

let connectionGroups=[],connectionTiles=[],connectionSelected=new Set(),connectionSolved=new Set(),connectionHintWords=new Set(),connectionHintCandidates=new Set(),connectionBoardReady=false;
let previewPhotoId=null;
const shuffled=items=>{const out=[...items];for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;};
function makeConnectionGroups(){
  const candidates=state.photos.filter(photo=>!state.found.has(photo.id)&&cleanKeywords(photo.tags).length>=4);
  for(let attempt=0;attempt<80;attempt++){
    const used=new Set(),groups=[];
    for(const photo of shuffled(candidates)){
      const terms=shuffled(cleanKeywords(photo.tags).filter(term=>!used.has(term))).slice(0,4);
      if(terms.length!==4)continue;
      terms.forEach(term=>used.add(term));groups.push({photo,terms});
      if(groups.length===4)return groups;
    }
  }
  return [];
}
function setConnectionFeedback(message,type=''){$('#connections-feedback').textContent=message;$('#connections-feedback').className='connections-feedback'+(type?' '+type:'');}
function showConnectionsPhoto(photo){
  previewPhotoId=photo.id;
  const content=$('#connections-viewer-content');content.replaceChildren();content.insertAdjacentHTML('beforeend',photoView(photo,'connections-viewer-photo'));
  const img=content.querySelector('img');if(img)img.alt=`Photograph from ${photo.place}`;
  const place=document.createElement('div');place.className='connections-viewer-caption';place.textContent=photo.place;
  const date=document.createElement('div');date.className='connections-viewer-date';date.textContent=new Date(photo.date).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  content.append(place,date);$('#connections-viewer').hidden=false;$('#connections-viewer-close').focus({preventScroll:true});
}
function hideConnectionsPhoto(){
  const viewer=$('#connections-viewer');if(viewer.hidden)return;viewer.hidden=true;
  const photoId=previewPhotoId;previewPhotoId=null;
  const card=[...document.querySelectorAll('.connections-photo')].find(item=>item.dataset.photoId===photoId);card?.focus({preventScroll:true});
}
function renderConnections(){
  const grid=$('#connections-tiles'),solved=$('#connections-solved');grid.replaceChildren();solved.replaceChildren();
  for(const item of connectionTiles){const button=document.createElement('button');button.type='button';button.className='connections-tile'+(connectionSelected.has(item.word)?' selected':'')+(connectionHintWords.has(item.word)?' hint-highlight':'');button.textContent=item.word;button.setAttribute('aria-pressed',String(connectionSelected.has(item.word)));button.onclick=()=>{connectionHintWords.clear();connectionHintCandidates.clear();if(connectionSelected.has(item.word))connectionSelected.delete(item.word);else if(connectionSelected.size<4)connectionSelected.add(item.word);setConnectionFeedback(connectionSelected.size===4?'Ready to submit these four clues.':'Select four clues that describe the same picture.');renderConnections();};grid.append(button);}
  for(const group of connectionGroups){if(connectionSolved.has(group.photo.id)){const card=document.createElement('button');card.type='button';card.className='connections-photo';card.dataset.photoId=group.photo.id;card.setAttribute('aria-label',`View found photo from ${group.photo.place}`);card.innerHTML=photoView(group.photo);const img=card.querySelector('img');if(img)img.alt=`Memory from ${group.photo.place}`;const label=document.createElement('div');label.className='connections-photo-label';label.textContent=group.photo.place;const small=document.createElement('small');small.textContent=new Date(group.photo.date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});label.append(small);card.append(label);card.onclick=()=>showConnectionsPhoto(group.photo);solved.append(card);}else{const slot=document.createElement('div');slot.className='connections-slot';slot.textContent='✧ Hidden memory';solved.append(slot);}}
  $('#connections-count').textContent=`${connectionTiles.length} clues`;
  $('#connections-progress').textContent=`${connectionSolved.size} of ${connectionGroups.length} photos revealed`;
  $('#connections-submit').disabled=connectionSelected.size!==4||connectionSolved.size===connectionGroups.length;
  $('#connections-deselect').disabled=connectionSelected.size===0;
  $('#connections-shuffle').disabled=connectionTiles.length===0;
  $('#connections-hint').disabled=connectionHintCandidates.size===0;
}
function openConnectionsGame(){
  if(!activeVault)return toast('Unlock your photo library to play Picture Connections.');
  if(!connectionBoardReady||connectionSolved.size===4){
    connectionGroups=makeConnectionGroups();connectionSelected.clear();connectionSolved.clear();connectionHintWords.clear();connectionHintCandidates.clear();connectionBoardReady=connectionGroups.length===4;
    if(connectionBoardReady)connectionTiles=shuffled(connectionGroups.flatMap(group=>group.terms.map(word=>({word,photoId:group.photo.id}))));
  }
  if(!connectionBoardReady){
    connectionTiles=[];renderConnections();$('#connections-solved').innerHTML='<p class="connections-empty">There are not yet four photos with four usable clues each. Reanalyze the local photos with the updated keyword indexer, then reload the library.</p>';
    setConnectionFeedback('This board needs more specific picture keywords.','bad');$('#connections-dialog').showModal();return;
  }
  renderConnections();setConnectionFeedback('Select four clues that describe the same picture.');$('#connections-dialog').showModal();
}
async function submitConnections(){
  if(connectionSelected.size!==4)return;
  const picked=connectionTiles.filter(item=>connectionSelected.has(item.word));
  const match=connectionGroups.find(group=>!connectionSolved.has(group.photo.id)&&picked.every(item=>item.photoId===group.photo.id));
  if(match){
    try{await activeVault.loadMedia(match.photo.image);}catch(error){setConnectionFeedback(`Could not reveal this photo: ${error.message}`,'bad');return;}
    connectionSolved.add(match.photo.id);connectionTiles=connectionTiles.filter(item=>!connectionSelected.has(item.word));connectionSelected.clear();connectionHintWords.clear();connectionHintCandidates.clear();
    state.found.add(match.photo.id);state.foundLocations.add(locationKey(match.photo));saveProgress();render();renderConnections();
    setConnectionFeedback(`Memory found · ${match.photo.place}. Click its photo to view it again.`,'good');showConnectionsPhoto(match.photo);return;
  }
  const closest=connectionGroups.filter(group=>!connectionSolved.has(group.photo.id)).map(group=>({group,words:picked.filter(item=>item.photoId===group.photo.id).map(item=>item.word)})).sort((a,b)=>b.words.length-a.words.length)[0];
  connectionHintWords.clear();connectionHintCandidates=new Set(closest?.words||[]);renderConnections();
  const distance=4-(closest?.words.length||0);setConnectionFeedback(`You were ${distance} word${distance===1?'':'s'} off. Your selection stays in place.`, 'bad');
}
$('#connections-close').onclick=()=>$('#connections-dialog').close();
$('#connections-viewer-close').onclick=hideConnectionsPhoto;
$('#connections-dialog').addEventListener('cancel',event=>{if(!$('#connections-viewer').hidden){event.preventDefault();hideConnectionsPhoto();}});
$('#connections-dialog').addEventListener('close',()=>{$('#connections-viewer').hidden=true;previewPhotoId=null;setTimeout(()=>atlas.leafletMap.invalidateSize({pan:false}),0);});
$('#connections-submit').onclick=submitConnections;
$('#connections-shuffle').onclick=()=>{connectionTiles=shuffled(connectionTiles);connectionSelected.clear();connectionHintWords.clear();connectionHintCandidates.clear();setConnectionFeedback('Clues shuffled. Look for another connection.');renderConnections();};
$('#connections-deselect').onclick=()=>{connectionSelected.clear();connectionHintWords.clear();connectionHintCandidates.clear();setConnectionFeedback('Selection cleared.');renderConnections();};
$('#connections-hint').onclick=()=>{connectionHintWords=new Set(connectionHintCandidates);renderConnections();setConnectionFeedback(`Hint: ${connectionHintWords.size} of your selected clues belong together.`,'good');};

for (const field of ['#search','#date-search']) $(field).oninput = updateFilters;
$('#clear').onclick = clearFilters;
$('.brand').onclick = event => {event.preventDefault(); atlas.reset(); clearFilters();};
$('#explore').onclick = () => {state.foundOnly=false; render();};
$('#found').onclick = () => {state.foundOnly=true; render();};
$('#zoom-in').onclick=()=>atlas.zoom(1.35);
$('#zoom-out').onclick=()=>atlas.zoom(1/1.35);
$('#recenter').onclick=()=>atlas.reset();
function locateMatches() {
  if (!matches.length) return toast('Try another date, place, or photo name.');
  const mapped = matches.filter(photo => photo.lat !== null);
  const unplaced = matches.filter(photo => photo.lat === null && !state.found.has(photo.id));
  if (!mapped.length) return toast(unplaced.length?`${unplaced.length} matching photo${unplaced.length===1?' has':'s have'} no map location.`:'No matching locations to show on the map.');
  if (mapped.length) {
    atlas.reset();
    atlas.fit(mapped);
  }
  if(unplaced.length)toast(`${unplaced.length} matching photo${unplaced.length===1?' has':'s have'} no map location and cannot be highlighted.`);
  $('#sidebar').classList.remove('open');
  $('#map').focus({preventScroll:true});
}
$('#fit').onclick = locateMatches;
for (const form of document.querySelectorAll('.locate-form')) {
  form.addEventListener('submit', event => {
    event.preventDefault();
    updateFilters();
    locateMatches();
  });
}
$('#mobile-filters').onclick=()=>$('#sidebar').classList.toggle('open');$('#map').addEventListener('pointerdown',()=>$('#sidebar').classList.remove('open'));
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#search').focus();}if(e.key==='Escape'){$('#sidebar').classList.remove('open');if(matchMedia('(max-width:800px)').matches)$('#inspector').classList.add('mobile-hidden');}});
for(const id of ['library','library-open'])$(`#${id}`).onclick=()=>{
  if(activeVault){for(const url of activeVault.urls.values())URL.revokeObjectURL(url);activeVault=null;state.photos=[];state.found.clear();state.foundLocations.clear();state.selected=null;render();}
  $('#password').value='';$('#library-status').textContent='';$('#library-dialog').showModal();
};
document.querySelectorAll('[data-close]').forEach(button=>button.onclick=()=>button.closest('dialog').close());
document.querySelectorAll('dialog').forEach(dialog=>{dialog.addEventListener('cancel',e=>{if(dialog.id==='library-dialog'&&!activeVault)e.preventDefault();});dialog.addEventListener('click',e=>{if(e.target===dialog){if(dialog.id==='library-dialog'&&!activeVault)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});dialog.addEventListener('close',()=>{if(dialog.id==='library-dialog'){$('#password').value='';$('#password').type='password';$('#toggle-password').textContent='Show';$('#toggle-password').setAttribute('aria-label','Show password');updateCipher('');updatePasswordMask('');}});});
const cipherSymbols=['✦','✧','❄','✺','❋','❅','♧','✷','❆','✹','✵','✥'];
function updateCipher(value){
  const chars=[...value];
  document.querySelectorAll('.cipher-wheel-row').forEach((row,index)=>{
    let code=0x811c9dc5+index*97;
    for(const char of chars)code=Math.imul(code^char.codePointAt(0),0x01000193)>>>0;
    const wheel=row.querySelector('.cipher-wheel');
    wheel.textContent=chars.length?cipherSymbols[(code+chars.length*index)%cipherSymbols.length]:['✦','✧','❄','✺'][index];
    row.classList.toggle('has-input',chars.length>index);
    row.classList.remove('turning');void row.offsetWidth;row.classList.add('turning');
  });
}
function updatePasswordMask(value){const marks=['✦','❄','✧','❅'];$('#password-mask').textContent=[...value].map((_,index)=>marks[index%marks.length]).join(' ');}
$('#password').addEventListener('input',event=>{updateCipher(event.target.value);updatePasswordMask(event.target.value);});
$('#library-unlock-form').addEventListener('submit',event=>{event.preventDefault();unlockLibrary();});
$('#toggle-password').onclick=()=>{const input=$('#password');input.type=input.type==='password'?'text':'password';const visible=input.type==='text';$('#toggle-password').textContent=visible?'Hide':'Show';$('#toggle-password').setAttribute('aria-label',visible?'Hide password':'Show password');updatePasswordMask(input.value);};
let busy=false;
async function libraryAction(action){
  if(busy)return;busy=true;$('#import-library').disabled=true;$('#library-status').classList.remove('error');$('#library-status').textContent='Unlocking your local library…';
  try{if(!crypto.subtle)throw new Error('Open this app on localhost to use encrypted libraries.');await action();}catch(e){$('#library-status').textContent=e.message||'Could not open the library.';$('#library-status').classList.add('error');}finally{busy=false;$('#import-library').disabled=false;}
}
function installLibrary(vault) {
  atlas.reset();
  const previous=activeVault;activeVault=vault;state.photos=vault.data.photos;state.selected=null;
  const photoIds=state.photos.map(p=>p.id),locations=[...new Set(state.photos.map(locationKey))],cookie=readCookie().split('.');
  state.found=startWithFreshProgress?new Set():cookie[0]===vault.data.libraryId?unpackBits(cookie[1]||'',photoIds):new Set(vault.data.found);
  state.foundLocations=startWithFreshProgress?new Set():cookie[0]===vault.data.libraryId?unpackBits(cookie[2]||'',locations):new Set([...state.found].map(id=>{const p=state.photos.find(photo=>photo.id===id);return p?locationKey(p):null;}).filter(Boolean));
  if(startWithFreshProgress){saveProgress();try{localStorage.setItem(progressResetMarker,'done');}catch{}startWithFreshProgress=false;}
  $('#reset-progress').hidden=false;
  clearFilters();if(previous)for(const url of previous.urls.values())URL.revokeObjectURL(url);
}
async function unlockLibrary(){return libraryAction(async()=>{
  const password=$('#password').value;if(!password)throw new Error('Enter your master password.');
  const base='pages-library/';
  const read=async(path,json=false)=>{const response=await fetch(base+path,{cache:'no-store'});if(!response.ok)throw new Error(`Could not load ${path} (${response.status}).`);return json?response.json():response.arrayBuffer();};
  const envelope=await read('index.encrypted.json',true);
  const vault=await openVault(envelope,password,name=>read('media/'+name));
  await Promise.all(vault.data.photos.map(async photo=>{if(!photo.metadataPath)return;const response=await fetch(base+photo.metadataPath,{cache:'no-store'});if(!response.ok)throw new Error(`Could not load sidecar ${photo.metadataPath}.`);const sidecar=await response.json();if(Array.isArray(sidecar.keywords))photo.tags=cleanKeywords(sidecar.keywords);if(Array.isArray(sidecar.contextKeywords))photo.locationTerms=[...new Set(sidecar.contextKeywords.filter(term=>typeof term==='string').map(term=>term.trim()).filter(Boolean))].slice(0,10);if(typeof sidecar.caption==='string')photo.caption=sidecar.caption.slice(0,2000);}));
  installLibrary(vault);await Promise.all(state.photos.filter(photo=>state.found.has(photo.id)).map(photo=>vault.loadMedia(photo.image)));
  let rememberFailed=false;
  if(rememberPasswordRequested){try{localStorage.setItem(rememberedPasswordKey,password);}catch{rememberFailed=true;}}
  $('#password').value='';$('#library-dialog').close();toast(rememberFailed?'Library opened, but this browser could not save the password.':'Your photo library is open.');render();
});}
let resetTimer, resetButton;
function requestProgressReset(button, defaultText, confirmText){
  if(button.dataset.confirm==='yes'){
    clearTimeout(resetTimer);resetButton=null;
    atlas.reset();state.selected=null;state.found.clear();state.foundLocations.clear();state.foundOnly=false;
    saveProgress();render();
    button.dataset.confirm='';button.textContent=defaultText;
    if(button.id==='reset-progress')$('#library-status').textContent='Your Christmas trail is ready to begin again.';
    toast('Your collected photos were reset.');
    return;
  }
  if(resetButton&&resetButton!==button){resetButton.dataset.confirm='';resetButton.textContent=resetButton.id==='reset-progress'?'Reset discovery progress':'Reset collection';}
  clearTimeout(resetTimer);resetButton=button;button.dataset.confirm='yes';button.textContent=confirmText;
  resetTimer=setTimeout(()=>{button.dataset.confirm='';button.textContent=defaultText;resetButton=null;},5000);
}
$('#reset-progress').onclick=()=>requestProgressReset($('#reset-progress'),'Reset discovery progress','Click again to reset all discoveries');
$('#reset-collected').onclick=()=>requestProgressReset($('#reset-collected'),'Reset collection','Click again to clear collection');

window.sampleReady=Promise.resolve();
atlas.reset();
$('#library-dialog').showModal();
if(rememberPasswordRequested&&!logoutRequested){try{const rememberedPassword=localStorage.getItem(rememberedPasswordKey);if(rememberedPassword){$('#password').value=rememberedPassword;updateCipher(rememberedPassword);updatePasswordMask(rememberedPassword);unlockLibrary();}}catch{}}
if(matchMedia('(max-width:800px)').matches)$('#inspector').classList.add('mobile-hidden');
if(window.MERRY_TEST||new URLSearchParams(location.search).has('test'))window.__demo={state,atlas,render,selectPhoto,clearFilters,filterPhotos,validateLibrary,encryptLibrary,decryptLibrary,openConnectionsGame,makeConnectionGroups,submitConnections};

})();