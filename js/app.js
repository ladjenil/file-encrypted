/* app.js
   Combined UI & logic:
   - Tabs (encrypt/decrypt/manager)
   - Drag & drop
   - Password strength meter
   - Save encrypted to localStorage vault
   - List vault items, decrypt/preview/delete/export
   - Offline-friendly downloads
*/

(() => {
  // UI references
  const tabs = document.querySelectorAll('.tab');
  const views = { encrypt: document.getElementById('encrypt'), decrypt: document.getElementById('decrypt'), manager: document.getElementById('manager') };
  const encFile = document.getElementById('encFile'), decFile = document.getElementById('decFile');
  const encPassword = document.getElementById('encPassword'), decPassword = document.getElementById('decPassword');
  const doEncrypt = document.getElementById('doEncrypt'), doDecrypt = document.getElementById('doDecrypt'), previewBtn = document.getElementById('previewBtn');
  const encStatus = document.getElementById('encStatus'), decStatus = document.getElementById('decStatus');
  const dropZone = document.getElementById('dropZone');
  const saveLocal = document.getElementById('saveLocal');
  const fileListEl = document.getElementById('fileList');
  const pwMeter = document.getElementById('pwMeter'), pwText = document.getElementById('pwText');
  const previewArea = document.getElementById('previewArea'), previewContent = document.getElementById('previewContent'), previewInfo = document.getElementById('previewInfo'), downloadPreview = document.getElementById('downloadPreview'), closePreview = document.getElementById('closePreview');
  const themeToggle = document.getElementById('themeToggle');

  // Local vault key
  const VAULT_KEY = 'securevault_files_v1';

  // --- Tabs
  tabs.forEach(t => t.addEventListener('click', () => {
    tabs.forEach(x=>x.classList.remove('active'));
    t.classList.add('active');
    const tabName = t.dataset.tab;
    Object.values(views).forEach(v => v.classList.add('hidden'));
    views[tabName].classList.remove('hidden');
    encStatus.textContent = ''; decStatus.textContent = '';
    renderVaultList();
  }));

  // --- Theme toggle
  function setTheme(dark){
    document.body.classList.toggle('dark', !!dark);
    localStorage.setItem('securevault_theme', !!dark ? 'dark' : 'light');
  }
  themeToggle.addEventListener('change', (e)=> setTheme(e.target.checked));
  // init theme
  setTheme(localStorage.getItem('securevault_theme') === 'dark');
  themeToggle.checked = document.body.classList.contains('dark');

  // --- Password strength (simple heuristic)
  function calcStrength(pw){
    let score = 0;
    if(!pw) return {score:0,label:'—'};
    if(pw.length >= 6) score++;
    if(pw.length >= 10) score++;
    if(/[0-9]/.test(pw)) score++;
    if(/[A-Z]/.test(pw)) score++;
    if(/[^A-Za-z0-9]/.test(pw)) score++;
    const label = score <= 1 ? 'Weak' : score <= 3 ? 'Medium' : 'Strong';
    return {score, label};
  }
  encPassword.addEventListener('input', ()=> {
    const s = calcStrength(encPassword.value);
    pwMeter.style.width = (s.score/5*100) + '%';
    pwText.textContent = s.label;
  });

  // --- Drag & drop on main dropZone (for encrypt)
  function prevent(e){ e.preventDefault(); e.stopPropagation(); }
  ['dragenter','dragover','dragleave','drop'].forEach(evt=>{
    dropZone.addEventListener(evt, prevent);
  });
  dropZone.addEventListener('drop', (e)=>{
    const f = e.dataTransfer.files[0];
    if(f) {
      encFile.files = e.dataTransfer.files;
      encStatus.textContent = `Picked: ${f.name}`;
    }
  });

  // allow picking for decrypt too (simple)
  const decDrop = decFile.parentElement.parentElement;
  // add drag for decrypt area: (we used second dropzone element in layout)
  Array.from(document.querySelectorAll('.dropzone')).forEach(zone=>{
    zone.addEventListener('dragover', ()=> zone.classList.add('dragover'));
    zone.addEventListener('dragleave', ()=> zone.classList.remove('dragover'));
    zone.addEventListener('drop', (e)=> {
      zone.classList.remove('dragover');
      const f = e.dataTransfer.files[0];
      // if decrypt view visible and file looks .enc choose decFile
      if(f && f.name.toLowerCase().endsWith('.enc')) {
        decFile.files = e.dataTransfer.files;
        decStatus.textContent = `Picked: ${f.name}`;
        // switch to decrypt tab
        document.querySelector('.tab[data-tab="decrypt"]').click();
      }
    });
  });

  // --- Vault storage helpers (using localStorage)
  function loadVault(){ try{ return JSON.parse(localStorage.getItem(VAULT_KEY) || '[]'); }catch(e){ return []; } }
  function saveVault(arr){ localStorage.setItem(VAULT_KEY, JSON.stringify(arr)); }
  function addToVault(name, base64Data, meta={}){
    const arr = loadVault();
    arr.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2,8), name, data: base64Data, meta, saved: new Date().toISOString() });
    saveVault(arr); renderVaultList();
  }
  function deleteFromVault(id){ let arr = loadVault(); arr = arr.filter(i=>i.id!==id); saveVault(arr); renderVaultList(); }

  // --- Render vault list
  function renderVaultList(){
    const arr = loadVault();
    fileListEl.innerHTML = '';
    if(!arr.length){ fileListEl.innerHTML = '<div class="muted small">No files saved locally.</div>'; return; }
    arr.forEach(item=>{
      const el = document.createElement('div'); el.className = 'file-item';
      el.innerHTML = `<div class="meta"><div class="name">${escapeHtml(item.name)}</div><div class="time muted small">${new Date(item.saved).toLocaleString()}</div></div>
        <div class="controls">
          <button class="btn ghost" data-action="preview" data-id="${item.id}">Preview</button>
          <button class="btn primary" data-action="download" data-id="${item.id}">Download</button>
          <button class="btn ghost" data-action="delete" data-id="${item.id}">Delete</button>
        </div>`;
      fileListEl.appendChild(el);
    });
  }

  // --- Escape HTML
  function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c])); }

  // --- Encrypt action
  doEncrypt.addEventListener('click', async ()=>{
    encStatus.textContent = '';
    const file = encFile.files[0];
    const pw = encPassword.value;
    if(!file){ encStatus.textContent = 'Select a file first.'; return; }
    if(!pw || pw.length < 6){ encStatus.textContent = 'Password must be at least 6 characters.'; return; }

    encStatus.textContent = 'Reading file...';
    const buf = await file.arrayBuffer();
    encStatus.textContent = 'Encrypting...';
    try{
      // meta includes original name so decrypt can restore original filename
      const meta = { originalName: file.name, mimetype: file.type || '' };
      const pkg = await encryptData(buf, pw, meta);
      const fname = file.name + '.enc';
      downloadBuffer(pkg, fname);
      encStatus.textContent = `Encrypted → downloaded as ${fname}`;
    }catch(e){
      console.error(e);
      encStatus.textContent = 'Encryption failed: ' + (e.message||e);
    }
  });

  // --- Save to local vault
  saveLocal.addEventListener('click', async ()=>{
    encStatus.textContent = '';
    const file = encFile.files[0]; const pw = encPassword.value;
    if(!file){ encStatus.textContent = 'Select a file first.'; return; }
    if(!pw || pw.length < 6){ encStatus.textContent = 'Password must be at least 6 characters.'; return; }
    encStatus.textContent = 'Encrypting and saving...';
    const buf = await file.arrayBuffer();
    try{
      const meta = { originalName: file.name, mimetype: file.type || '' };
      const pkg = await encryptData(buf, pw, meta);
      const base64 = arrayBufferToBase64(pkg);
      addToVault(file.name + '.enc', base64, meta);
      encStatus.textContent = 'Saved to local vault.';
    }catch(e){
      console.error(e);
      encStatus.textContent = 'Save failed: ' + (e.message||e);
    }
  });

  // --- Decrypt download
  doDecrypt.addEventListener('click', async ()=>{
    decStatus.textContent = '';
    const file = decFile.files[0]; const pw = decPassword.value;
    if(!file){ decStatus.textContent='Select an encrypted file.'; return; }
    if(!pw){ decStatus.textContent='Enter password.'; return; }
    decStatus.textContent = 'Reading file...';
    const buf = await file.arrayBuffer();
    decStatus.textContent = 'Decrypting...';
    try{
      const { plain, meta } = await decryptData(buf, pw);
      const originalName = meta && meta.originalName ? meta.originalName : (file.name.endsWith('.enc') ? file.name.slice(0,-4) : file.name || 'decrypted.bin');
      downloadBuffer(plain, originalName);
      decStatus.textContent = `Decrypted → downloaded as ${originalName}`;
    }catch(e){
      console.error(e);
      decStatus.textContent = 'Decryption failed: wrong password or corrupt file.';
    }
  });

  // --- Decrypt & Preview
  previewBtn.addEventListener('click', async ()=>{
    decStatus.textContent = '';
    const file = decFile.files[0]; const pw = decPassword.value;
    if(!file){ decStatus.textContent='Select an encrypted file.'; return; }
    if(!pw){ decStatus.textContent='Enter password.'; return; }
    decStatus.textContent = 'Reading...';
    const buf = await file.arrayBuffer();
    decStatus.textContent = 'Decrypting...';
    try{
      const { plain, meta } = await decryptData(buf, pw);
      // preview: try text decode else image detection
      const u8 = new Uint8Array(plain);
      let previewURL = null;
      // detect PNG/JPEG/GIF by header bytes
      const isPNG = u8[0]==0x89 && u8[1]==0x50 && u8[2]==0x4e && u8[3]==0x47;
      const isJPG = u8[0]==0xff && u8[1]==0xd8 && u8[2]==0xff;
      const isGIF = u8[0]==0x47 && u8[1]==0x49 && u8[2]==0x46;
      const isText = (() => {
        try{ new TextDecoder().decode(plain); return true; }catch(e){ return false; }
      })();

      previewContent.innerHTML = '';
      if(isPNG || isJPG || isGIF){
        previewURL = URL.createObjectURL(new Blob([plain], { type: meta.mimetype || 'application/octet-stream' }));
        const img = document.createElement('img'); img.src = previewURL; img.style.maxWidth='100%'; previewContent.appendChild(img);
        previewInfo.textContent = `Image preview — ${meta.originalName || 'unknown'}`;
      } else if(isText){
        const text = new TextDecoder().decode(plain);
        const pre = document.createElement('pre'); pre.textContent = text; pre.style.whiteSpace='pre-wrap';
        previewContent.appendChild(pre);
        previewInfo.textContent = `Text preview — ${meta.originalName || 'text file'}`;
      } else {
        previewInfo.textContent = `Binary file — size ${plain.byteLength} bytes`;
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([plain])); a.textContent = 'Open file in new tab'; a.target='_blank';
        previewContent.appendChild(a);
      }

      // attach download link
      const originalName = meta && meta.originalName ? meta.originalName : (file.name.endsWith('.enc') ? file.name.slice(0,-4) : 'decrypted.bin');
      downloadPreview.href = URL.createObjectURL(new Blob([plain]));
      downloadPreview.download = originalName;

      // show preview pane
      previewArea.classList.remove('hidden'); previewArea.scrollIntoView({behavior:'smooth'});
      decStatus.textContent = 'Preview ready';
    }catch(e){
      console.error(e);
      decStatus.textContent = 'Decryption failed: wrong password or corrupt file.';
    }
  });

  closePreview.addEventListener('click', ()=> {
    previewArea.classList.add('hidden');
    previewContent.innerHTML = '';
    previewInfo.textContent = '';
  });

  // --- Vault item actions (preview/download/delete)
  fileListEl.addEventListener('click', async (e)=>{
    const btn = e.target.closest('button');
    if(!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;
    const arr = loadVault();
    const item = arr.find(i=>i.id===id);
    if(!item) return;
    if(action === 'delete'){
      if(confirm('Delete this file from local vault?')) deleteFromVault(id);
    } else if(action === 'download'){
      // download stored base64
      const buf = base64ToArrayBuffer(item.data);
      downloadBuffer(buf, item.name);
    } else if(action === 'preview'){
      // decrypt with prompt for password
      const pw = prompt('Enter password to decrypt preview:');
      if(!pw) return;
      try{
        const buf = base64ToArrayBuffer(item.data);
        const { plain, meta } = await decryptData(buf, pw);
        // reuse preview logic
        const u8 = new Uint8Array(plain);
        previewContent.innerHTML = '';
        const isPNG = u8[0]==0x89 && u8[1]==0x50 && u8[2]==0x4e && u8[3]==0x47;
        const isJPG = u8[0]==0xff && u8[1]==0xd8 && u8[2]==0xff;
        const isGIF = u8[0]==0x47 && u8[1]==0x49 && u8[2]==0x46;
        const isText = (() => { try{ new TextDecoder().decode(plain); return true;}catch(e){return false;} })();
        if(isPNG||isJPG||isGIF){
          const url = URL.createObjectURL(new Blob([plain], {type:meta.mimetype||'application/octet-stream'}));
          const img = document.createElement('img'); img.src=url; img.style.maxWidth='100%'; previewContent.appendChild(img);
          previewInfo.textContent = `Image preview — ${meta.originalName||item.name}`;
          downloadPreview.href = url; downloadPreview.download = meta.originalName || item.name.replace(/\.enc$/i,'');
        } else if(isText){
          const text = new TextDecoder().decode(plain);
          const pre = document.createElement('pre'); pre.textContent = text; pre.style.whiteSpace='pre-wrap';
          previewContent.appendChild(pre);
          previewInfo.textContent = `Text preview — ${meta.originalName||item.name}`;
          downloadPreview.href = URL.createObjectURL(new Blob([plain], {type:'text/plain'}));
          downloadPreview.download = meta.originalName || item.name.replace(/\.enc$/i,'');
        } else {
          previewInfo.textContent = `Binary (${plain.byteLength} bytes)`;
          const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([plain])); a.textContent='Open'; a.target='_blank';
          previewContent.appendChild(a);
          downloadPreview.href = URL.createObjectURL(new Blob([plain])); downloadPreview.download = meta.originalName || item.name.replace(/\.enc$/i,'');
        }
        previewArea.classList.remove('hidden');
      }catch(err){
        alert('Wrong password or corrupted file.');
      }
    }
  });

  // initial render
  renderVaultList();

  // helper: when user opens page with an .enc input via file picker, show picked file name
  encFile.addEventListener('change', ()=> { if(encFile.files[0]) encStatus.textContent = `Picked: ${encFile.files[0].name}`; });
  decFile.addEventListener('change', ()=> { if(decFile.files[0]) decStatus.textContent = `Picked: ${decFile.files[0].name}`; });

})();
