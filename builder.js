import {packVault} from './vault.js';

const form = document.querySelector('#pack-form');
const output = document.querySelector('#output');
const message = document.querySelector('#message');
let links = [];
form.onsubmit = async event => {
  event.preventDefault();
  const submit = form.querySelector('button');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const password = form.elements.secret.value;
    if (password !== form.elements.repeat.value) throw new Error('The passwords do not match.');
    const files = new Map(Array.from(form.elements.source.files,file=>[file.webkitRelativePath.split('/').slice(1).join('/'),file]));
    const source = files.get('catalog.json');
    if (!source) throw new Error('Choose a folder with catalog.json at its top level.');
    const catalog = JSON.parse(await source.text());
    message.textContent = 'Encrypting photos on this device…';
    const packed = await packVault({...catalog,found:catalog.found??[]},path=>{
      const file = files.get(path);
      if (!file) throw new Error('Missing photo: ' + path);
      return file;
    },password);
    const entries = new Map([['index.encrypted.json',new Blob([JSON.stringify(packed.envelope)],{type:'application/json'})]]);
    for (const [name,bytes] of packed.files) entries.set(name,new Blob([bytes]));
    for (const url of links) URL.revokeObjectURL(url);
    links = [];
    output.replaceChildren();
    if (window.showDirectoryPicker) {
      const save = document.createElement('button');
      save.className = 'primary';
      save.textContent = 'Save all to an empty folder';
      save.onclick = async () => {
        try {
          const dir = await window.showDirectoryPicker({mode:'readwrite'});
          for await (const name of dir.keys()) throw new Error('Choose an empty output folder.');
          // Write the index last so a partial save cannot appear complete.
          for (const [name,blob] of [...entries].reverse()) {
            const handle = await dir.getFileHandle(name,{create:true});
            const stream = await handle.createWritable();
            await stream.write(blob); await stream.close();
          }
          message.textContent = 'Library saved. Open it from Your local library in the atlas.';
        } catch (error) {if(error.name!=='AbortError')message.textContent=error.message;}
      };
      output.append(save);
    }
    const list = document.createElement('ul');
    for (const [name,blob] of entries) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob); links.push(link.href);
      link.download = name; link.textContent = name;
      const item = document.createElement('li'); item.append(link); list.append(item);
    }
    output.append(list);
    form.reset();
    message.textContent = 'Encrypted. Save the index and every image file together.';
  } catch (error) {message.textContent = error.message;}
  finally {submit.disabled=false;}
};
