import {encryptLibrary,decryptLibrary} from './crypto.js';
import {validateLibrary} from './data.js';

const vaultName = /^[a-f0-9-]{36}\.vault$/;
const imageTypes = new Set(['image/jpeg','image/png','image/webp','image/gif','image/avif']);
const videoTypes = new Set(['video/quicktime','video/mp4','video/x-m4v','video/x-msvideo','video/x-matroska']);

function encodeKey(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

export async function packVault(catalog, readImage, password) {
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

export async function openVault(envelope,password,readBytes) {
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
