const encoder=new TextEncoder();
const ITERATIONS=310000;
function base64(bytes){let text='';for(const byte of bytes)text+=String.fromCharCode(byte);return btoa(text);}
function decode(text){if(typeof text!=='string'||text.length>14000000||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text))throw new Error('Invalid encrypted library format.');return Uint8Array.from(atob(text),c=>c.charCodeAt(0));}
async function derive(password,salt,usage){
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,[usage]);
}
export async function encryptLibrary(data,password){
  if(password.length<10)throw new Error('Choose a password with at least 10 characters.');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await derive(password,salt,'encrypt');
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));
  return {format:'merry-memories',version:1,cipher:'AES-256-GCM',kdf:'PBKDF2-SHA-256',iterations:ITERATIONS,salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(ciphertext))};
}
export async function decryptLibrary(envelope,password){
  if(!envelope||envelope.format!=='merry-memories'||envelope.version!==1||envelope.cipher!=='AES-256-GCM'||envelope.kdf!=='PBKDF2-SHA-256'||envelope.iterations!==ITERATIONS)throw new Error('This is not a supported Merry Memories encrypted file.');
  const salt=decode(envelope.salt),iv=decode(envelope.iv),ciphertext=decode(envelope.ciphertext);
  if(salt.length!==16||iv.length!==12||ciphertext.length<16)throw new Error('The encrypted library is incomplete.');
  const key=await derive(password,salt,'decrypt');
  let plaintext;
  try{plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ciphertext);}catch{throw new Error('Could not open this library. Check the password and that the file is unchanged.');}
  try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));}catch{throw new Error('The decrypted file does not contain valid JSON.');}
}
