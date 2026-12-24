import test from 'node:test';
import assert from 'node:assert/strict';
import {AtlasMap,project} from '../map.js';

function createMap(width=800,height=650){
  const elements=new Map();const get=key=>{if(!elements.has(key))elements.set(key,{style:{},textContent:''});return elements.get(key);};
  globalThis.document={getElementById:get};
  globalThis.ResizeObserver=class{observe(){}};
  const handlers={};
  const element={clientWidth:width,clientHeight:height,querySelector:get,addEventListener:(name,fn)=>handlers[name]=fn,classList:{add(){},remove(){}},getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture(){}};
  const atlas=new AtlasMap(element,()=>{});return {atlas,element,handlers};
}
test('world projection includes both poles and the complete longitude range',()=>{
  assert.deepEqual(project(90,-180),{x:0,y:0});
  assert.deepEqual(project(-90,180),{x:1400,y:700});
  assert.deepEqual(project(0,0),{x:700,y:350});
});
test('zoom retains the map location under the cursor',()=>{
  const {atlas}=createMap();atlas.reset();atlas.pan={x:30,y:-20};
  const anchor={x:100,y:60};const before={x:(anchor.x-atlas.pan.x)/atlas.scale,y:(anchor.y-atlas.pan.y)/atlas.scale};
  atlas.zoom(1.5,anchor);
  assert.ok(Math.abs((anchor.x-atlas.pan.x)/atlas.scale-before.x)<1e-8);
  assert.ok(Math.abs((anchor.y-atlas.pan.y)/atlas.scale-before.y)<1e-8);
});
test('zoom limits, keyboard controls and reset remain usable',()=>{
  const {atlas,element,handlers}=createMap();atlas.reset();atlas.zoom(1000);assert.equal(atlas.scale,atlas.overviewScale * 64);atlas.zoom(.0001);assert.equal(atlas.scale,atlas.overviewScale);
  const pan=atlas.pan.x;handlers.keydown({target:element,key:'ArrowLeft',preventDefault(){}});assert.equal(atlas.pan.x,pan+50);
  atlas.reset();assert.deepEqual(atlas.pan,{x:0,y:0});assert.equal(atlas.userMoved,false);
});
test('focus and fit bring matching photos into view',()=>{
  const {atlas,element}=createMap();atlas.reset();const photo={lat:45.64,lng:25.58};atlas.focus(photo);const p=project(photo.lat,photo.lng);
  assert.ok(Math.abs((p.x-700)*atlas.scale+atlas.pan.x)<1e-8);
  const photos=[photo,{lat:45.35,lng:25.36}];atlas.fit(photos);
  for(const photo of photos){const p=project(photo.lat,photo.lng);const x=(p.x-700)*atlas.scale+atlas.pan.x+element.clientWidth/2;const y=(p.y-350)*atlas.scale+atlas.pan.y+element.clientHeight/2;assert.ok(x>0&&x<element.clientWidth);assert.ok(y>0&&y<element.clientHeight);}
});
