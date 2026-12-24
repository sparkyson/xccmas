// Runs against the real DOM in the standalone browser test build.
(async()=>{
  const checks=[];
  const assert=(condition,label)=>{if(!condition)throw new Error(label);checks.push(label);};
  const $=s=>document.querySelector(s);
  const input=(selector,value)=>{const el=$(selector);el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));};
  const d=window.__demo;let priorStorage=null;
  try{
    assert(!!d,'App initializes without an exception');
    try{priorStorage=localStorage.getItem('merry-memories-found-v1');}catch{}
    d.atlas.reset();
    d.state.found.clear();
    d.clearFilters();
    input('#keyword-search','red scarf');
    input('#date-search','2024-12-22');
    assert(!$('.photo-card') && !$('.pin'),'Distant searches keep pictures hidden');
    $('#fit').click();
    assert(!$('.pin'),'Centering a search leaves the photo hidden');
    d.atlas.zoom(2);
    assert(d.state.found.has('scarf') && $('.pin'),'Close exploration uncovers the matching memory');
    assert($('#found-dates').textContent.includes('2024-12-22'),'A discovery collects its date');
    assert($('#found-keywords').textContent.includes('Red scarf'),'A discovery collects its keywords');
    $('#recenter').click();
    input('#keyword-search','unrelated');
    assert(!$('.pin') && $('.photo-card'),'Collected photographs survive zoom and search changes');
    $('.photo-card').click();
    assert($('#inspector h2').textContent==='A snowy afternoon','A collected photograph can be reopened');
    $('#help').click();assert($('#help-dialog').open,'How to play opens an accessible dialog');$('#help-dialog').close();
    $('#library').click();$('#password').value='a browser test password';$('#library-dialog').close();
    assert($('#password').value==='','Closing the library clears its password field');
    const data={version:1,photos:d.state.photos,found:[...d.state.found]};
    const encrypted=await d.encryptLibrary(data,'a browser test password');
    const restored=await d.decryptLibrary(encrypted,'a browser test password');
    assert(restored.photos.length===12&&restored.found.includes('scarf'),'Native browser Web Crypto restores the encrypted library');
    await Promise.all([...document.images].map(image=>image.complete?Promise.resolve():new Promise((resolve,reject)=>{image.addEventListener('load',resolve,{once:true});image.addEventListener('error',()=>reject(new Error('A photo failed to load')),{once:true});})));
    assert([...document.images].every(img=>img.naturalWidth>0),'All local photos, map art, and icons load');
    assert(document.documentElement.scrollWidth<=innerWidth,'Layout stays within the browser width');
    report(`${checks.length} browser checks passed`,checks,false);
  }catch(e){report('Browser check failed',[...checks,`FAILED: ${e.message}`],true);}
  finally{try{if(priorStorage===null)localStorage.removeItem('merry-memories-found-v1');else localStorage.setItem('merry-memories-found-v1',priorStorage);}catch{}}
  function report(title,lines,error){const dialog=document.createElement('dialog');const heading=document.createElement('h2');heading.textContent=title;dialog.append(heading);const list=document.createElement('ol');for(const line of lines){const li=document.createElement('li');li.textContent=line;li.style.cssText='font-size:12px;line-height:1.6;margin:6px 0';list.append(li);}dialog.append(list);const close=document.createElement('button');close.className='primary full';close.textContent='Close results';close.onclick=()=>dialog.close();dialog.append(close);document.body.append(dialog);dialog.showModal();document.title=(error?'FAIL':'PASS')+' — Merry Memories browser checks';}
})();
