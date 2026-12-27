export const FILTER_TAGS = ['Snow','Christmas trees','Family','Night lights'];
export const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const keywordIrregulars = {people:'person',men:'man',women:'woman',children:'child',feet:'foot',teeth:'tooth',mice:'mouse',geese:'goose',buses:'bus',gases:'gas',statuses:'status'};
const keywordNoSingular = new Set(['glasses','sunglasses','headphones','clothes','series','species','news']);
export function normalizeKeyword(value) {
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
export const IGNORED_KEYWORDS = new Set([
  'two people','smiling','jeans','window','close-up','man','woman','person','kissing','sky','shoes','black shirt','curly hair','building','sunlight','backpack','close together','buildings','t-shirt','water','beard','phone','flowers','green jacket','reflection','striped shirt','clouds','headphones','curtains','hand'
].map(normalizeKeyword));
export function cleanKeywords(values,{limit=30}={}) {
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
export function filterPhotos(photos,{query='',month='',tags=[],foundOnly=false,found=new Set()}={}) {
  const words=normalize(query).trim().split(/\s+/).filter(Boolean);
  return photos.filter(p => {
    const date=new Date(p.date);
    const haystack=normalize([p.title,p.place,p.date,...(Array.isArray(p.locationTerms)?p.locationTerms:[]),date.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})].join(' '));
    return (!month || matchesDate(date,p.date.slice(0,10),month))&&(!foundOnly||found.has(p.id))&&tags.every(t=>p.tags.includes(t))&&words.every(w=>haystack.includes(w));
  });
}

export const imageSources={scarf:'assets/photos/red-scarf.jpg',market:'assets/photos/market.jpg',tree:'assets/photos/market.jpg',forest:'assets/photos/forest.jpg',cabin:'assets/photos/cabin.jpg',mountains:'assets/photos/mountains.jpg',road:'assets/photos/road.jpg',traditions:'assets/photos/traditions.jpg'};
export function photoMarkup(photo,className='',urls=new Map()) {
  const descriptions={scarf:'A woman wearing a red scarf in a snowy evergreen forest',market:'A Christmas market with golden lights and wooden stalls',tree:'A gold-lit Christmas tree in the town square',forest:'A quiet path through snow-covered evergreen trees',cabin:'A snowy woodland cabin with warmly lit windows',mountains:'Snow-covered Carpathian mountain peaks',road:'A car on a snowy forest road at sunset',traditions:'Hands hanging a paper star on a Christmas tree'};
  const src=urls.get(photo.image)||imageSources[photo.image]||'assets/tree.svg';
  return `<img class="photo ${className}" src="${src}" alt="${descriptions[photo.image]||'Collected photograph'}" draggable="false">`;
}

export function validateLibrary(data,validImage=name=>Object.hasOwn(imageSources,name),validVideo=()=>false) {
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
