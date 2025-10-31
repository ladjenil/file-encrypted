/* utils-crypto.js
   - encryptData(plainArrayBuffer, password, meta) -> returns ArrayBuffer package
   - decryptData(packageArrayBuffer, password) -> returns {plain: ArrayBuffer, meta: object}
   Package format:
   [magic 'EFM2' (4 bytes)] [salt 16][iv 12] [metaLen 2 bytes big-endian][metaJSON bytes][cipher...]
   meta is JSON (we store originalName there when saving)
*/

const _encoder = new TextEncoder();
const _decoder = new TextDecoder();

async function _deriveKey(password, salt, iterations = 200000) {
  const baseKey = await crypto.subtle.importKey('raw', _encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt','decrypt']);
}

function _rand(len){ const b = new Uint8Array(len); crypto.getRandomValues(b); return b; }

function _u16BE(n){ const a = new Uint8Array(2); a[0] = (n>>8)&0xff; a[1]=n&0xff; return a; }
function _readU16BE(buf, off){ return (buf[off]<<8) | buf[off+1]; }

async function encryptData(plainBuffer, password, meta={}) {
  const salt = _rand(16);
  const iv = _rand(12);
  const key = await _deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBuffer);
  const metaJSON = _encoder.encode(JSON.stringify(meta || {}));
  const metaLen = _u16BE(metaJSON.length);

  const magic = _encoder.encode('EFM2');
  const out = new Uint8Array(4 + 16 + 12 + 2 + metaJSON.length + cipher.byteLength);
  let o=0;
  out.set(magic, o); o+=4;
  out.set(salt, o); o+=16;
  out.set(iv, o); o+=12;
  out.set(metaLen, o); o+=2;
  out.set(metaJSON, o); o+=metaJSON.length;
  out.set(new Uint8Array(cipher), o);
  return out.buffer;
}

async function decryptData(pkgBuffer, password) {
  const arr = new Uint8Array(pkgBuffer);
  let o=0;
  const magic = _decoder.decode(arr.slice(0,4)); o+=4;
  if(magic !== 'EFM2') throw new Error('Invalid format');
  const salt = arr.slice(o, o+16); o+=16;
  const iv = arr.slice(o, o+12); o+=12;
  const metaLen = _readU16BE(arr, o); o+=2;
  const metaJSON = _decoder.decode(arr.slice(o, o+metaLen)); o+=metaLen;
  const cipher = arr.slice(o);
  const key = await _deriveKey(password, salt);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  let meta = {};
  try{ meta = JSON.parse(metaJSON||'{}'); }catch(e){ meta = {} }
  return { plain, meta };
}

/* helpers for storage & download */
function arrayBufferToBase64(buffer){
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for(let i=0;i<bytes.length;i+=chunk){
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i+chunk));
  }
  return btoa(binary);
}
function base64ToArrayBuffer(base64){
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for(let i=0;i<len;i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function downloadBuffer(buffer, filename){
  const blob = new Blob([buffer]);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  // append-click-remove to support file://
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

window.encryptData = encryptData;
window.decryptData = decryptData;
window.arrayBufferToBase64 = arrayBufferToBase64;
window.base64ToArrayBuffer = base64ToArrayBuffer;
window.downloadBuffer = downloadBuffer;
