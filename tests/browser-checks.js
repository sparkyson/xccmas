// Runs against real Leaflet and the browser DOM in tests/browser.html.
(async()=>{
  const checks=[];
  const assert=(condition,label)=>{if(!condition)throw new Error(label);checks.push(label);};
  const $=selector=>document.querySelector(selector);
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const d=window.__demo;let priorStorage=null;
  try{
    assert(!!d&&!!window.L?.MarkerClusterGroup,'Leaflet and the app initialize');
    try{priorStorage=localStorage.getItem('merry-memories-found-v1');}catch{}
    $('#library-dialog').close();
    const map=d.atlas.leafletMap,container=map.getContainer();
    d.atlas.reset();await wait(250);

    const beforeDrag=map.getCenter();
    const bounds=container.getBoundingClientRect(),x=bounds.left+bounds.width/2,y=bounds.top+bounds.height/2;
    container.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y}));
    document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,cancelable:true,buttons:1,clientX:x+120,clientY:y+55}));
    document.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true,button:0,clientX:x+120,clientY:y+55}));
    await wait(450);
    const afterDrag=map.getCenter();
    assert(Math.abs(afterDrag.lat-beforeDrag.lat)>.01||Math.abs(afterDrag.lng-beforeDrag.lng)>.01,'A real mouse drag pans the Leaflet map');

    const zoomBefore=map.getZoom();
    container.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:x,clientY:y,deltaY:-180,deltaMode:0}));
    await wait(450);
    assert(map.getZoom()>zoomBefore,'A real wheel event zooms the Leaflet map');

    const photos=Array.from({length:8},(_,i)=>({id:`browser-${i}`,title:`Browser photo ${i}`,place:'Tallinn, Estonia',date:'2026-12-24T12:00:00',lat:59.43+i*.0015,lng:24.75+i*.0015,image:'tree',tags:['snow'],caption:'Browser interaction check',clue:'',kind:'image'}));
    d.state.photos=photos;d.state.found=new Set(['browser-0']);d.atlas.setData(photos,null,d.state.found,p=>`<img class="photo" src="assets/photos/market.jpg" alt="${p.title}">`,photos);
    assert(d.atlas.markerLayer.getLayers().length===photos.length&&d.atlas.markerLayer.getLayers().every(marker=>marker.options.kind==='location'),'The map initially renders all photo locations');
    map.setView([59.43,24.75],d.atlas.discoveryZoom,{animate:false});await wait(250);
    assert(d.atlas.markerLayer.getLayers().every(marker=>marker.options.kind==='photo'),'Close zoom replaces location pins with photo pins');
    let discovered=null,selected=null;
    d.atlas.onDiscover=items=>{discovered=items[0].id;d.state.found.add(discovered);d.atlas.found=d.state.found;};
    d.atlas.onSelect=id=>{selected=id;};
    const target=[...document.querySelectorAll('#leaflet-map .atlas-photo-pin-wrap')].find(node=>node.querySelector('.atlas-photo-pin:not(.is-found)'));
    assert(!!target,'An undiscovered photo pin is visible at close zoom');
    target.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));await wait(0);
    assert(discovered==='browser-1'&&selected==='browser-1','Clicking a photo pin discovers and opens that photo');
    assert(!!$('.leaflet-control-attribution a[href*="openstreetmap.org/copyright"]'),'OpenStreetMap attribution stays visible');
    report(`${checks.length} browser checks passed`,checks,false);
  }catch(error){report('Browser check failed',[...checks,`FAILED: ${error.message}`],true);}
  finally{try{if(priorStorage===null)localStorage.removeItem('merry-memories-found-v1');else localStorage.setItem('merry-memories-found-v1',priorStorage);}catch{}}
  function report(title,lines,error){const dialog=document.createElement('dialog');const heading=document.createElement('h2');heading.textContent=title;dialog.append(heading);const list=document.createElement('ol');for(const line of lines){const li=document.createElement('li');li.textContent=line;li.style.cssText='font-size:12px;line-height:1.6;margin:6px 0';list.append(li);}dialog.append(list);const close=document.createElement('button');close.className='primary full';close.textContent='Close results';close.onclick=()=>dialog.close();dialog.append(close);document.body.append(dialog);dialog.showModal();document.title=(error?'FAIL':'PASS')+' — Merry Xccmas browser checks';}
})();
