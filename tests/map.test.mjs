import test from 'node:test';
import assert from 'node:assert/strict';
import {AtlasMap,project} from '../map.js';

class FakeLeafletMap {
  constructor(options){
    this.options=options;this.zoom=1.5;this.center={lat:0,lng:0};this.listeners=new Map();this.calls=[];
    for(const name of ['dragging','scrollWheelZoom','touchZoom','doubleClickZoom'])this[name]={enable(){},disable(){}};
  }
  on(names,callback){for(const name of names.split(' ')){if(!this.listeners.has(name))this.listeners.set(name,[]);this.listeners.get(name).push(callback);}return this;}
  emit(name){for(const callback of this.listeners.get(name)||[])callback();}
  fitWorld(options){this.calls.push(['fitWorld',options]);this.center={lat:0,lng:0};this.zoom=1.5;this.emit('moveend');this.emit('zoomend');return this;}
  setZoom(zoom,options){this.calls.push(['setZoom',zoom,options]);this.zoom=Math.max(this.options.minZoom,Math.min(this.options.maxZoom,zoom));this.emit('zoomend');return this;}
  setZoomAround(point,zoom){this.calls.push(['setZoomAround',point,zoom]);return this.setZoom(zoom);}
  getZoom(){return this.zoom;}
  getCenter(){return this.center;}
  getBounds(){const width=360/2**(this.zoom-1),height=170/2**(this.zoom-1);return{getWest:()=>this.center.lng-width/2,getEast:()=>this.center.lng+width/2,getNorth:()=>this.center.lat+height/2,getSouth:()=>this.center.lat-height/2};}
  distance(a,b){const lat=(a[0]+b[0])/2*Math.PI/180;return Math.hypot((b[0]-a[0])*111195,(b[1]-a[1])*111195*Math.cos(lat));}
  invalidateSize(){return this;}
  panTo(latlng){this.calls.push(['panTo',latlng]);this.center={lat:latlng[0],lng:latlng[1]};this.emit('moveend');return this;}
  flyTo(latlng,zoom,options){this.calls.push(['flyTo',latlng,zoom,options]);this.center={lat:latlng[0],lng:latlng[1]};this.setZoom(zoom);this.emit('moveend');return this;}
  fitBounds(bounds,options){this.calls.push(['fitBounds',bounds,options]);this.center={lat:(bounds[0][0]+bounds[1][0])/2,lng:(bounds[0][1]+bounds[1][1])/2};this.setZoom(options.maxZoom);return this;}
}
class FakeMarker {
  constructor(latlng,options){this.latlng=latlng;this.options=options;this.handlers={};}
  on(name,callback){this.handlers[name]=callback;return this;}
  fire(name){this.handlers[name]?.({target:this});}
  getLatLng(){return{lat:this.latlng[0],lng:this.latlng[1]};}
}
function createMap(width=800,height=650,onSelect=()=>{},onDiscover=()=>{}){
  class Node {
    constructor(){this.style={};this.children=[];this.classList={add(){},remove(){},toggle(){}};this.parentElement=null;}
    setAttribute(){} addEventListener(){} replaceChildren(){this.children=[];}
    append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node);}}
    remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(item=>item!==this);}
    getContext(){return {clearRect(){},beginPath(){},arc(){},fill(){},stroke(){}};}
  }
  const elements=new Map();const get=key=>{if(!elements.has(key))elements.set(key,new Node());return elements.get(key);};
  globalThis.document={getElementById:get,createElement:()=>new Node()};
  globalThis.ResizeObserver=class{observe(){}};
  const cluster={layers:[],addTo(){return this;},clearLayers(){this.layers=[];return this;},addLayers(layers){this.layers.push(...layers);return this;}};
  let leafletMap;
  globalThis.L={
    map:(_element,options)=>(leafletMap=new FakeLeafletMap(options)),
    tileLayer:()=>({addTo(){return this;}}),
    markerClusterGroup:options=>(cluster.options=options,cluster),
    divIcon:options=>options,
    marker:(latlng,options)=>new FakeMarker(latlng,options),
    latLngBounds:points=>[points.reduce((min,p)=>[Math.min(min[0],p[0]),Math.min(min[1],p[1])],[90,180]),points.reduce((max,p)=>[Math.max(max[0],p[0]),Math.max(max[1],p[1])],[-90,-180])]
  };
  const handlers={};const world=new Node();world.querySelector=()=>null;const pins=new Node();world.append(pins);const leafletElement=new Node();
  const element={clientWidth:width,clientHeight:height,querySelector:selector=>selector==='#pins'?pins:selector==='#leaflet-map'?leafletElement:world,append(){},addEventListener:(name,fn)=>handlers[name]=fn,classList:{add(){},remove(){},toggle(){}},getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture(){},focus(){},closest(){return null;}};
  const atlas=new AtlasMap(element,onSelect,onDiscover);return {atlas,element,handlers,leafletMap,cluster};
}

test('world projection includes both poles and the complete longitude range',()=>{
  assert.deepEqual(project(90,-180),{x:0,y:0});
  assert.deepEqual(project(-90,180),{x:1400,y:700});
  assert.deepEqual(project(0,0),{x:700,y:350});
});
test('Leaflet owns drag, touch, wheel, and anchored zoom behavior',()=>{
  const {atlas,leafletMap}=createMap();
  assert.equal(leafletMap.options.dragging,true);assert.equal(leafletMap.options.touchZoom,true);assert.equal(leafletMap.options.scrollWheelZoom,true);
  atlas.zoom(2,{x:40,y:-20});
  const call=leafletMap.calls.find(item=>item[0]==='setZoomAround');
  assert.deepEqual(call[1],[440,305]);assert.equal(call[2],2.5);
  atlas.zoom(100000000);assert.equal(leafletMap.getZoom(),19);
  atlas.zoom(.000001);assert.equal(leafletMap.getZoom(),1);
});
test('reset and date search use Leaflet world fitting and bounds fitting',()=>{
  const {atlas,leafletMap}=createMap();
  atlas.reset();assert.ok(leafletMap.calls.some(call=>call[0]==='fitWorld'));
  const photos=[{id:'one',lat:52.5,lng:13.4},{id:'two',lat:52.6,lng:13.5}];
  atlas.fit(photos);
  const fit=leafletMap.calls.find(call=>call[0]==='fitBounds');
  assert.deepEqual(fit[1],[[52.5,13.4],[52.6,13.5]]);assert.ok(fit[2].maxZoom>=1&&fit[2].maxZoom<=19);
  atlas.focus(photos[0]);assert.deepEqual(leafletMap.calls.at(-1),['panTo',[52.5,13.4]]);
});
test('markers switch from locations to photos at the one kilometre zoom threshold',async()=>{
  const discoveries=[],selected=[];
  const {atlas,leafletMap,cluster}=createMap(800,650,id=>selected.push(id),items=>discoveries.push(...items));
  const photos=Array.from({length:3},(_,i)=>({id:`photo-${i}`,title:`Photo ${i}`,place:'Tallinn',lat:59.43+i*.01,lng:24.75+i*.01}));
  atlas.setData(photos,null,new Set(['photo-0']),()=>'<img class="photo" src="photo.jpg">',photos);
  assert.equal(cluster.layers.length,3);assert.ok(cluster.layers.every(marker=>marker.options.kind==='location'));
  const discoveryZoom=atlas.discoveryZoom;
  const marker=cluster.layers.find(item=>item.options.unfoundRecords.length);
  marker.fire('click');
  assert.ok(leafletMap.calls.some(call=>call[0]==='flyTo'&&call[2]===discoveryZoom));
  assert.equal(cluster.layers.length,3);assert.ok(cluster.layers.every(item=>item.options.kind==='photo'));
  cluster.layers.find(item=>item.options.photoRecords[0].id==='photo-1').fire('click');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(discoveries.map(photo=>photo.id),['photo-1']);assert.deepEqual(selected,['photo-1']);
});
test('mixed clusters keep their found and undiscovered counts',()=>{
  const {atlas}=createMap();
  const icon=atlas.createClusterIcon({getAllChildMarkers:()=>[
    {options:{photoRecords:[{},{}],foundRecords:[{}],unfoundRecords:[]}},
    {options:{photoRecords:[{}],foundRecords:[],unfoundRecords:[{}]}}
  ]});
  assert.match(icon.html,/atlas-cluster--mixed/);assert.match(icon.html,/★<i>✦<\/i>/);assert.match(icon.html,/>3</);
});
