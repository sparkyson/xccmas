import test from 'node:test';
import assert from 'node:assert/strict';
import {SAMPLE_PHOTOS} from "../tools/sample-photos.mjs";
import {filterPhotos,validateLibrary} from '../data.js';
import {encryptLibrary,decryptLibrary} from '../crypto.js';

const library=()=>({version:1,photos:structuredClone(SAMPLE_PHOTOS),found:['scarf','market']});

test('search combines accent-insensitive place names and picture details',()=>{
  assert.deepEqual(filterPhotos(SAMPLE_PHOTOS,{query:'BRASOV red scarf'}).map(p=>p.id),['scarf']);
  assert.equal(filterPhotos(SAMPLE_PHOTOS,{query:'rasnov snow'}).length,1);
  assert.equal(filterPhotos(SAMPLE_PHOTOS,{query:'December 2023'}).length,2);
  assert.equal(filterPhotos(SAMPLE_PHOTOS,{query:'2024-12-22'}).length,2);
});
test('date, tags, search and discovered filters combine without altering the source',()=>{
  const before=JSON.stringify(SAMPLE_PHOTOS);
  const results=filterPhotos(SAMPLE_PHOTOS,{month:'2024-12',tags:['Snow','Evergreen trees'],query:'outdoors',foundOnly:true,found:new Set(['scarf','forest','last-year'])});
  assert.deepEqual(results.map(p=>p.id),['scarf','forest']);
  assert.equal(filterPhotos(SAMPLE_PHOTOS,{tags:['Snow','Family']}).length,0);
  assert.equal(filterPhotos(SAMPLE_PHOTOS,{foundOnly:true}).length,0);
  assert.equal(JSON.stringify(SAMPLE_PHOTOS),before);
});
test('sample index validates and restores discoveries',()=>{
  const data=library();data.found.push('scarf');
  const result=validateLibrary(data);
  assert.deepEqual(result.found,['scarf','market']);
  assert.equal(result.photos.length,12);
  assert.notEqual(result.photos,data.photos);
});
test('unsupported indexes and malformed records are rejected before use',()=>{
  for(const mutate of [
    d=>{d.version=9;},d=>{d.photos=[];},d=>{d.photos[0].lat=NaN;},
    d=>{d.photos[0].date='not-a-date';},d=>{d.photos[0].image='https://invalid.example/photo.png';},
    d=>{d.photos[1].id=d.photos[0].id;},d=>{d.photos[0].tags=[17];},
    d=>{d.found=['missing'];},d=>{delete d.photos[0].caption;},
  ]){const data=library();mutate(data);assert.throws(()=>validateLibrary(data));}
});
test('encrypted JSON round-trip preserves the complete index and progress',async()=>{
  const original=library();const password='a cozy Christmas test password';
  const encrypted=await encryptLibrary(original,password);
  assert.equal(encrypted.cipher,'AES-256-GCM');
  assert.equal(encrypted.kdf,'PBKDF2-SHA-256');
  assert.equal('photos' in encrypted,false);
  assert.equal(JSON.stringify(encrypted).includes('A snowy afternoon'),false);
  const reopened=validateLibrary(await decryptLibrary(JSON.parse(JSON.stringify(encrypted)),password));
  assert.deepEqual(reopened,original);
});
test('separate saves use fresh parameters and can each be reopened',async()=>{
  const password='winter wanderings 2024';
  const one=await encryptLibrary(library(),password),two=await encryptLibrary(library(),password);
  assert.notEqual(one.salt,two.salt);assert.notEqual(one.iv,two.iv);assert.notEqual(one.ciphertext,two.ciphertext);
  assert.deepEqual(await decryptLibrary(two,password),library());
});
test('wrong passwords and changed files produce a useful error',async()=>{
  const encrypted=await encryptLibrary(library(),'correct holiday password');
  await assert.rejects(decryptLibrary(encrypted,'different holiday password'),/Check the password/);
  const bytes=Uint8Array.from(atob(encrypted.ciphertext),c=>c.charCodeAt(0));bytes[0]^=1;
  const changed={...encrypted,ciphertext:btoa(String.fromCharCode(...bytes))};
  await assert.rejects(decryptLibrary(changed,'correct holiday password'),/Check the password/);
});
test('short new passwords, malformed envelopes and unknown formats are rejected',async()=>{
  await assert.rejects(encryptLibrary(library(),'short'),/10 characters/);
  await assert.rejects(decryptLibrary({version:6},'password'),/not a supported/);
  const encrypted=await encryptLibrary(library(),'correct holiday password');
  await assert.rejects(decryptLibrary({...encrypted,iv:'!!!'},'password'),/Invalid encrypted/);
  await assert.rejects(decryptLibrary({...encrypted,salt:'AA=='},'password'),/incomplete/);
  await assert.rejects(decryptLibrary({...encrypted,iterations:1},'password'),/not a supported/);
});
