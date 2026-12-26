const WORLD_WIDTH = 1400;
const WORLD_HEIGHT = 700;
const EARTH_CIRCUMFERENCE_KM = 40075.017;
const MERIDIAN_HALF_KM = 20003.932;
const WORLD_CITIES = [
  ['Reykjavík',64.1466,-21.9426],['London',51.5072,-.1276],['Paris',48.8566,2.3522],['Madrid',40.4168,-3.7038],['Rome',41.9028,12.4964],['Berlin',52.52,13.405],['Tallinn',59.437,24.7536],['Athens',37.9838,23.7275],['Cairo',30.0444,31.2357],['Nairobi',-1.2921,36.8219],['Cape Town',-33.9249,18.4241],['Dubai',25.2048,55.2708],['Mumbai',19.076,72.8777],['Delhi',28.6139,77.209],['Bangkok',13.7563,100.5018],['Singapore',1.3521,103.8198],['Beijing',39.9042,116.4074],['Tokyo',35.6762,139.6503],['Seoul',37.5665,126.978],['Jakarta',-6.2088,106.8456],['Sydney',-33.8688,151.2093],['Auckland',-36.8509,174.7645],['Honolulu',21.3099,-157.8581],['Vancouver',49.2827,-123.1207],['San Francisco',37.7749,-122.4194],['Los Angeles',34.0522,-118.2437],['Mexico City',19.4326,-99.1332],['Havana',23.1136,-82.3666],['New York',40.7128,-74.006],['Toronto',43.6532,-79.3832],['Rio de Janeiro',-22.9068,-43.1729],['Buenos Aires',-34.6037,-58.3816],['Santiago',-33.4489,-70.6693],['Brasília',-15.7939,-47.8828],['Istanbul',41.0082,28.9784],['Bucharest',44.4268,26.1025],['Moscow',55.7558,37.6173],['Tbilisi',41.7151,44.8271],['Ulaanbaatar',47.9184,106.9177],['Anchorage',61.2181,-149.9003]
];
export function project(lat,lng) {
  return {x:(lng + 180) * WORLD_WIDTH / 360, y:(90 - lat) * WORLD_HEIGHT / 180};
}

export class AtlasMap {
  constructor(element,onSelect,onDiscover){
    this.onDiscover=onDiscover;
    this.element=element;this.world=element.querySelector('.map-world');this.pins=element.querySelector('#pins');this.leafletElement=element.querySelector('#leaflet-map');this.onSelect=onSelect;this.photos=[];this.allPhotos=[];this.selected=null;this.found=new Set();this.pan={x:0,y:0};this.scale=.5;this.userMoved=false;
    this.mode='map';this.globeCenterLat=0;this.globeCenterLng=0;
    this.leafletMap=L.map(this.leafletElement,{zoomControl:false,attributionControl:true,scrollWheelZoom:true,doubleClickZoom:true,touchZoom:true,dragging:true,keyboard:true,zoomSnap:.25,zoomDelta:.5,wheelPxPerZoomLevel:60,minZoom:1,maxZoom:19,worldCopyJump:false});
    this.leafletTiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{minZoom:1,maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.org/fixthemap">Report map issue</a>'}).addTo(this.leafletMap);
    this.markerLayer=L.markerClusterGroup({maxClusterRadius:42,showCoverageOnHover:false,zoomToBoundsOnClick:true,spiderfyOnMaxZoom:true,removeOutsideVisibleBounds:false,iconCreateFunction:cluster=>this.createClusterIcon(cluster)}).addTo(this.leafletMap);
    this.leafletMap.on('zoomend moveend',()=>{if(this.mode==='map'){this.updateLeafletStatus();if(this.lastClose!==this.isCloseZoom())this.renderLeafletPins();}});
    this.globeCanvas=document.createElement('canvas');this.globeCanvas.className='globe-canvas';this.globeCanvas.setAttribute('aria-hidden','true');
    this.globeOverlay=document.createElement('div');this.globeOverlay.className='globe-overlay';this.globeOverlay.setAttribute('aria-hidden','true');
    this.globeLabels=document.createElement('div');this.globeLabels.className='globe-labels';this.globeOverlay.append(this.globeLabels);element.append(this.globeCanvas,this.globeOverlay);
    this.globeContext=this.globeCanvas.getContext('2d',{alpha:true});this.textureCanvas=document.createElement('canvas');this.textureCanvas.width=WORLD_WIDTH;this.textureCanvas.height=WORLD_HEIGHT;this.textureReady=false;this.texturePixels=null;
    this.pinNodes = new Map();
    const resize = () => this.userMoved ? this.update() : this.reset();
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(resize);
      this.resizeObserver.observe(element);
    } else {
      window.addEventListener('resize', resize);
    }
    this.bindGestures();
    this.loadVectorMap();
    element.addEventListener('keydown',e=>{if(this.mode!=='globe'||e.target!==element)return;const directions={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]};if(directions[e.key]){e.preventDefault();this.pan.x+=directions[e.key][0];this.pan.y+=directions[e.key][1];this.userMoved=true;this.update();}else if(['+','=','-'].includes(e.key)){e.preventDefault();this.zoom(e.key==='-'?1/1.3:1.3);}});
    this.reset();
  }
  async loadVectorMap() {
    const image=this.world.querySelector('.map-art');
    if(!image)return;
    try{
      const response=await fetch(image.src,{cache:'force-cache'});
      if(!response.ok)return;
      const documentSvg=new DOMParser().parseFromString(await response.text(),'image/svg+xml');
      if(documentSvg.querySelector('parsererror'))return;
      const svg=document.importNode(documentSvg.documentElement,true);
      svg.classList.add('map-art');svg.setAttribute('aria-hidden','true');
      image.replaceWith(svg);
      const source=new Image();
      source.onload=()=>{const context=this.textureCanvas.getContext('2d');context.drawImage(source,0,0,WORLD_WIDTH,WORLD_HEIGHT);this.texturePixels=context.getImageData(0,0,WORLD_WIDTH,WORLD_HEIGHT).data;this.textureReady=true;if(this.mode==='globe')this.update();};
      source.src=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
    }catch{/* Keep the external SVG image as a fallback. */}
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
      event.preventDefault();
      safariScale = event.scale || 1;
    }, {passive:false});
    map.addEventListener('gesturechange', event => {
      event.preventDefault();
      if (safariScale && pointers.size < 2) this.zoom(event.scale / safariScale, localPoint(event));
      safariScale = event.scale;
    }, {passive:false});
    map.addEventListener('gestureend', event => {
      event.preventDefault();
      safariScale = null;
    }, {passive:false});
    map.addEventListener('wheel', event => {
      if(this.mode!=='globe')return;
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
    this.scale=this.overviewScale;this.globeCenterLat=0;this.globeCenterLng=0;this.update();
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
  setMode(mode){
    if(!['map','globe'].includes(mode)||mode===this.mode)return;
    if(mode==='globe'){this.globeCenterLat=this.centerLatitude;this.globeCenterLng=this.centerLongitude;this.scale=this.overviewScale;this.leafletElement.style.display='none';this.leafletMap.dragging.disable();this.leafletMap.scrollWheelZoom.disable();this.leafletMap.touchZoom.disable();this.leafletMap.doubleClickZoom.disable();}
    else {this.leafletElement.style.display='block';this.world.style.display='none';this.leafletMap.dragging.enable();this.leafletMap.scrollWheelZoom.enable();this.leafletMap.touchZoom.enable();this.leafletMap.doubleClickZoom.enable();this.leafletMap.invalidateSize({pan:false});}
    this.mode=mode;this.userMoved=true;this.lastClose=null;this.update();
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
      this.leafletElement.style.display='block';this.world.style.display='none';this.globeOverlay.style.display='none';this.globeCanvas.style.display='none';
      this.renderLeafletPins();this.updateLeafletStatus();return;
    }
    this.leafletElement.style.display='none';
    const globeRatio=this.scale/this.overviewScale;
    const globeMode=this.mode==='globe'&&globeRatio<=5;
    this.element.classList.toggle('globe-mode',globeMode);
    this.element.classList.toggle('globe-flat-zoom',this.mode==='globe'&&!globeMode);
    if(globeMode){
      this.world.style.display='none';
      this.world.style.transform='';
      this.globeOverlay.style.display='block';
      if(this.pins.parentElement!==this.globeOverlay)this.globeOverlay.append(this.pins);
      this.renderGlobe();this.renderGlobeLabels();
    }else{
      this.world.style.display='block';
      this.globeOverlay.style.display='none';this.globeCanvas.style.display='none';
      if(this.pins.parentElement!==this.world)this.world.append(this.pins);
      const center= this.mode==='globe'?project(this.globeCenterLat,this.globeCenterLng):{x:700-this.pan.x/this.scale,y:350-this.pan.y/this.scale};
      const flatPan=this.mode==='globe'?{x:-(center.x-700)*this.scale,y:-(center.y-350)*this.scale}:this.pan;
      if(this.mode==='globe')this.pan=flatPan;
    // Keep at least a portion of the atlas visible while still allowing free exploration.
      const limitX=700*this.scale+this.element.clientWidth*.3,limitY=350*this.scale+this.element.clientHeight*.3;
      flatPan.x=Math.max(-limitX,Math.min(limitX,flatPan.x));flatPan.y=Math.max(-limitY,Math.min(limitY,flatPan.y));
      this.world.style.transform=`translate(-50%,-50%) translate(${flatPan.x}px,${flatPan.y}px) scale(${this.scale})`;
      this.renderCityLabels();
    }
    const viewKm=this.viewKilometers;
    document.getElementById('scale-label').textContent=viewKm<100?`~${Math.max(1,Math.round(viewKm))} km view`:`${Math.round((this.scale / this.overviewScale) * 10) / 10}×`;
    if(this.photoMarkup)this.renderPins();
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
  renderGlobe(){
    const context=this.globeContext;if(!context)return;
    const width=this.element.clientWidth,height=this.element.clientHeight;
    const ratio=this.scale/this.overviewScale;
    const base=Math.min(width*.82,height*.82);
    const diameter=base*Math.min(ratio,5);
    const pixels=Math.max(240,Math.min(1024,Math.round(diameter)));
    if(this.globeCanvas.width!==pixels||this.globeCanvas.height!==pixels){this.globeCanvas.width=pixels;this.globeCanvas.height=pixels;}
    this.globeCanvas.style.display='block';this.globeCanvas.style.width=diameter+'px';this.globeCanvas.style.height=diameter+'px';
    this.globeCanvas.style.left=(width-diameter)/2+'px';this.globeCanvas.style.top=(height-diameter)/2+'px';
    context.clearRect(0,0,pixels,pixels);
    const radius=pixels*.47,cx=pixels/2,cy=pixels/2;
    if(!this.textureReady){context.beginPath();context.arc(cx,cy,radius,0,Math.PI*2);context.fillStyle='#bad8d6';context.fill();return;}
    const texture=this.texturePixels;
    const output=context.createImageData(pixels,pixels),phi0=this.globeCenterLat*Math.PI/180,lambda0=this.globeCenterLng*Math.PI/180;
    for(let py=0;py<pixels;py++)for(let px=0;px<pixels;px++){
      const nx=(px-cx)/radius,ny=(cy-py)/radius,r2=nx*nx+ny*ny;if(r2>1)continue;
      const nz=Math.sqrt(1-r2);
      const lat=Math.asin(Math.max(-1,Math.min(1,ny*Math.cos(phi0)+nz*Math.sin(phi0))));
      const delta=Math.atan2(nx,nz*Math.cos(phi0)-ny*Math.sin(phi0));
      const lon=lambda0+delta;
      const sx=(lon/(Math.PI*2)+.5)*WORLD_WIDTH,sy=(.5-lat/Math.PI)*WORLD_HEIGHT;
      const ix=((Math.floor(sx)%WORLD_WIDTH)+WORLD_WIDTH)%WORLD_WIDTH,iy=Math.max(0,Math.min(WORLD_HEIGHT-1,Math.floor(sy)));
      const si=(iy*WORLD_WIDTH+ix)*4,di=(py*pixels+px)*4;
      const light=Math.max(.48,Math.min(1.12,.78-.28*nx-.3*ny+.22*nz));
      output.data[di]=texture[si]*light;output.data[di+1]=texture[si+1]*light;output.data[di+2]=texture[si+2]*light;output.data[di+3]=255;
      if(Math.abs(Math.sin(lon*6))<.009||Math.abs(Math.sin(lat*6))<.009){output.data[di]=Math.min(255,output.data[di]+13);output.data[di+1]=Math.min(255,output.data[di+1]+15);output.data[di+2]=Math.min(255,output.data[di+2]+13);}
    }
    context.putImageData(output,0,0);
    context.beginPath();context.arc(cx,cy,radius,0,Math.PI*2);context.strokeStyle='#fff0c1';context.lineWidth=Math.max(2,pixels*.008);context.stroke();
  }
  renderGlobeLabels(){
    this.globeLabels.replaceChildren();
    const ratio=this.scale/this.overviewScale;if(ratio<1.3)return;
    const width=this.element.clientWidth,height=this.element.clientHeight,radius=Math.min(width*.82,height*.82)*.47*Math.min(ratio,5);
    for(const [name,lat,lng] of WORLD_CITIES){const point=this.globePoint(lat,lng);if(point.z<.08)continue;
      const x=width/2+point.x*radius,y=height/2-point.y*radius;if(x<8||x>width-8||y<35||y>height-8)continue;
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
    const close=this.scale>=this.discoveryScale,globeMode=this.mode==='globe'&&this.scale/this.overviewScale<=5;
    const width=this.element.clientWidth,height=this.element.clientHeight;
    const flatCenter=this.mode==='globe'?project(this.globeCenterLat,this.globeCenterLng):{x:700-this.pan.x/this.scale,y:350-this.pan.y/this.scale};
    const flatPan={x:-(flatCenter.x-700)*this.scale,y:-(flatCenter.y-350)*this.scale};
    const worldPoint=photo=>project(photo.lat,photo.lng);
    const screenPoint=photo=>{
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
