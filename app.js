import {openVault} from './vault.js';
import {filterPhotos,photoMarkup,validateLibrary,cleanKeywords} from './data.js';
import {AtlasMap} from './map.js';
import {encryptLibrary,decryptLibrary} from './crypto.js';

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
