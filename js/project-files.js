/* One file collection per project, independent of Part A and isolation days. */
window.TS8ProjectFiles = function (api) {
  'use strict';
  const {$,esc,uid,toast,save,render,shortUrl,projectById,endpoint}=api;
  const types={
    drawing:{title:'CDO 圖紙',tag:'PDF',pick:'上傳 PDF',accept:'application/pdf,.pdf',hint:'PDF'},
    photo:{title:'現場相片',tag:'PHOTO',pick:'上傳相片',accept:'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',hint:'JPG、PNG、WebP'}
  };
  const maxSize=9000000;
  const driveUrl=id=>'https://drive.google.com/file/d/'+id+'/view';
  function fileId(raw){
    try{
      const u=new URL(raw);
      if(u.origin!=='https://drive.google.com'||u.username||u.password) return '';
      const m=u.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/|$)/);
      const id=m?m[1]:u.pathname==='/open'?u.searchParams.get('id'):'';
      return id && /^[\w-]{10,160}$/.test(id)?id:'';
    }catch(_){return ''}
  }
  const files=p=>Array.isArray(p.projectFiles)?p.projectFiles:[];
  const size=n=>n<1000000?Math.ceil(n/1000)+' KB':(n/1000000).toFixed(1)+' MB';
  const btn=(act,text,kind,id='',primary=false)=>
    `<button type="button" class="btn btn-${primary?'primary':'ghost'} btn-sm" data-act="pf-${act}" data-kind="${kind}" data-fid="${esc(id)}">${text}</button>`;
  function tab(p,on){
    const n=files(p).length;
    return `<button type="button" class="pa-tab pf-tab ${on?'active':''}" aria-pressed="${on}" data-act="project-files">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M3 10h18"/></svg>
      圖紙及相片${n?`<small>${n}</small>`:''}</button>`;
  }
  function uploadTile(p,kind){
    const t=types[kind],n=files(p).filter(f=>f.kind===kind).length;
    return `<div class="tile empty-slot" data-pf-drop="${kind}" data-project="${esc(p.id)}">
      <div class="tile-eyebrow">${t.tag}</div>
      <div class="tile-title">${t.title}</div>
      <div class="tile-status ${n?'has':'miss'}">${n?'已有 '+n+' 份':'尚未上傳'}</div>
      <div class="tile-url">拖放或選擇多個檔案 · ${t.hint}</div>
      <div class="tile-actions">${btn('pick',t.pick,kind,'',true)}${btn('link','貼上連結',kind)}</div>
    </div>`;
  }
  function fileTile(f,kind){
    const url=fileId(f.url)?f.url:'';
    const note=[f.date,f.size?size(f.size):''].filter(Boolean).join(' · ');
    return `<div class="tile">
      <div class="tile-eyebrow">${types[kind].tag}</div>
      <div class="tile-title">${esc(f.label||f.name||types[kind].title)}</div>
      <div class="tile-status ${url?'has':'miss'}">${url?'已有':'請更新連結'} <span class="hint">${esc(note)}</span></div>
      <div class="tile-url">${esc(shortUrl(url))}${f.name&&f.name!==f.label?'<br>'+esc(f.name):''}${f.notes?'<br>'+esc(f.notes):''}</div>
      <div class="tile-actions">
        ${url?`<a class="btn btn-primary btn-sm" href="${esc(url)}" target="_blank" rel="noopener noreferrer">開啟</a>`:''}
        ${btn('replace','取代',kind,f.id)}${btn('edit','編輯',kind,f.id)}${btn('delete','刪除',kind,f.id)}
      </div></div>`;
  }
  function panel(p){
    const groups=Object.keys(types);
    return `<div class="section-title">項目文件 · Google Drive</div>
      <div class="tile-grid pf-grid">${groups.map(k=>uploadTile(p,k)).join('')}</div>
      <div class="hint pf-mode" id="pfMode" role="status">正在確認 Google Drive 上傳設定…</div>
      ${groups.map(k=>{
        const list=files(p).filter(f=>f.kind===k);
        return list.length?`<div class="section-title">${types[k].title} · ${list.length}</div>
          <div class="tile-grid pf-grid">${list.map(f=>fileTile(f,k)).join('')}</div>`:'';
      }).join('')}`;
  }

  // Detect the deployed service before offering an upload. Never retry a failed
  // private upload through the older link-shared service.
  let servicePromise;
  async function showMode(){
    const hint=$('pfMode');
    try{
      await service();
      hint.textContent='原檔存入此項目的 Drive 資料夾 · 每份上限 9 MB';
    }catch(_){hint.textContent='未能確認上傳設定，選擇檔案時會再試。仍可貼上現有 Drive 連結。'}
  }
  async function service(){
    if(!endpoint) throw Error('上傳服務尚未設定');
    if(!servicePromise) servicePromise=(async()=>{
      const r=await fetch(endpoint+'?op=projectFilesInfo',{cache:'no-store',signal:AbortSignal.timeout(18000)});
      if(!r.ok) throw Error('未能連接上傳服務');
      const info=await r.json();
      if(info.ok && info.projectFilesVersion===1) return 'native';
      throw Error('未能確認上傳服務的版本');
    })();
    try{return await servicePromise}catch(e){servicePromise=null;throw e}
  }
  async function identify(file,kind){
    if(!file.size) throw Error('檔案是空白的');
    if(file.size>maxSize) throw Error('檔案超過 9 MB，請用「貼上連結」');
    const b=new Uint8Array(await file.slice(0,16).arrayBuffer());
    const s=String.fromCharCode(...b);
    if(kind==='drawing' && s.startsWith('%PDF-'))return 'application/pdf';
    if(kind==='photo'){
      if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
      if(s.startsWith('\x89PNG\r\n\x1a\n'))return 'image/png';
      if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP')return 'image/webp';
    }
    throw Error('請選擇有效的 '+types[kind].hint+' 檔案');
  }

  async function upload(file,kind,project,mode){
    const mime=await identify(file,kind);
    if(mode!=='native')throw Error('上傳服務尚未就緒');
    const payload={...api.clientMeta(),secret:api.secret,op:'projectFile',filename:file.name,mimeType:mime,
      base64:await api.fileToBase64(file),projectId:project.id,projectName:project.name,jobNo:project.jobNo||'',
      projectFolderId:project.driveFolderId||''};
    const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload),signal:AbortSignal.timeout(120000)});
    const result=await r.json();
    if(!r.ok||!result.ok||!result.projectFolderId||!result.id)throw Error(result.error||'Drive 未確認上傳');
    return {id:result.id,url:driveUrl(result.id),folder:result.projectFolderId,format:mime};
  }
  let current=null;
  const modal=$('modal');
  function close(){
    if(!current||current.busy)return;
    const from=current.from;
    current=null;modal.classList.remove('show');modal.innerHTML='';modal.onclick=null;
    if(from&&from.isConnected)from.focus();
  }
  function dialog(c,title,body,ok){
    current=c;
    modal.innerHTML=`<div class="modal pf-modal" role="dialog" aria-modal="true" aria-labelledby="pfTitle">
      <header><h3 id="pfTitle">${esc(title)}</h3><div class="hint">${esc(c.projectName)} · ${types[c.kind].title}</div></header>
      <div class="body">${body}<div id="pfStatus" role="status" aria-live="polite" class="hint"></div></div>
      <div class="foot"><button class="btn btn-ghost" id="pfCancel">取消</button>
      <button class="btn btn-primary" id="pfSave">${ok}</button></div></div>`;
    modal.classList.add('show');
    modal.onclick=e=>{if(e.target===modal)close()};
    $('pfCancel').onclick=close;
  }
  function getTarget(c){
    const p=projectById(c.pid);
    if(!p)throw Error('項目已移除，未能加入檔案');
    if(c.old){
      const f=files(p).find(x=>x.id===c.old.id);
      if(!f||JSON.stringify(f)!==c.snapshot)throw Error('檔案記錄已更改，請重新開啟');
    }
    return p;
  }
  function storeFile(c,record,folder){
    const p=getTarget(c);
    const next=files(p).slice();
    if(c.old)next[next.findIndex(x=>x.id===c.old.id)]=record;
    else next.unshift(record);
    p.projectFiles=next;
    if(folder)p.driveFolderId=folder;
    save();render();
  }
  function editLink(c){
    const f=c.old||{};
    dialog(c,c.old?'編輯檔案':'貼上 Google Drive 連結',`
      <div class="field"><label for="pfUrl">Google Drive 檔案連結</label><input id="pfUrl" type="url" value="${esc(f.url||'')}" placeholder="https://drive.google.com/file/d/…/view"></div>
      <div class="field"><label for="pfLabel">顯示名稱</label><input id="pfLabel" maxlength="200" value="${esc(f.label||'')}"></div>
      <div class="field"><label for="pfNotes">備註</label><textarea id="pfNotes" maxlength="500">${esc(f.notes||'')}</textarea></div>
      <div class="hint">只連結現有檔案，沿用原本的 Drive 權限。</div>`,'儲存');
    $('pfUrl').focus();
    $('pfSave').onclick=()=>{
      const url=$('pfUrl').value.trim(),id=fileId(url);
      if(!id || url.length>2000){$('pfStatus').textContent='請貼上 Google Drive 個別檔案的連結。';return}
      try{
        if(files(getTarget(c)).some(x=>x.id!==f.id&&fileId(x.url)===id))throw Error('這份檔案已在此項目內');
        const same=fileId(f.url)===id;
        storeFile(c,{...(same?f:{}),id:f.id||uid('pf'),kind:c.kind,url,driveFileId:id,
          label:$('pfLabel').value.trim()||(same&&f.name)||types[c.kind].title,
          notes:$('pfNotes').value.trim(),date:same?f.date:hkDate()});
        close();toast('已儲存檔案連結');
      }catch(e){$('pfStatus').textContent=e.message}
    };
  }
  function hkDate(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Hong_Kong'}).format(new Date())}
  async function review(c,selection){
    const queue=Array.from(selection);
    if(!queue.length||current)return;
    if(c.old&&queue.length!==1){toast('取代時請只選擇一個檔案',true);return}
    dialog(c,c.old?'取代檔案':'上傳至 Google Drive',`
      <div class="hint">${c.old?'取代「'+esc(c.old.label)+'」的連結。Drive 舊檔會保留。':'共 '+queue.length+' 個檔案，每個檔案會獨立儲存。'}</div>
      <ul class="pf-list" id="pfList">${queue.map((f,i)=>`<li>${esc(f.name)}<small id="pfRow${i}">${size(f.size)}</small></li>`).join('')}</ul>
      <div id="pfInfo" class="hint">正在確認上傳格式及權限…</div>`,'確認上傳');
    const submit=$('pfSave'),cancel=$('pfCancel');
    submit.disabled=true;cancel.focus();
    let mode;
    try{mode=await service()}catch(e){
      if(current===c){
        $('pfInfo').textContent='未能確認 Google Drive 服務。請稍後再試，或使用「貼上連結」。';
        cancel.textContent='關閉';
      }
      return;
    }
    if(current!==c)return;
    $('pfInfo').textContent='檔案會以原格式存入項目資料夾，沿用 Drive 資料夾權限。每個上限 9 MB。';
    submit.disabled=false;
    const finished=new Set();
    submit.onclick=async()=>{
      if(c.busy)return;
      c.busy=true;submit.disabled=cancel.disabled=true;
      try{
        for(let i=0;i<queue.length;i++){
          if(finished.has(i))continue;
          const row=$('pfRow'+i),file=queue[i];
          $('pfStatus').textContent='正在上傳 '+(i+1)+' / '+queue.length;
          row.textContent='上傳中…';row.className='';
          let result;
          try{
            const project=getTarget(c);
            result=await upload(file,c.kind,project,mode);
            if(!fileId(result.url))throw Error('Drive 未傳回有效連結');
            const old=c.old;
            storeFile(c,{id:old?old.id:uid('pf'),kind:c.kind,label:old&&old.label!==old.name?old.label:file.name,
              name:file.name,notes:old?old.notes||'':'',size:file.size,date:hkDate(),format:result.format,
              driveFileId:result.id,url:result.url},result.folder);
            finished.add(i);row.textContent='已上傳';row.className='complete';
          }catch(e){
            row.textContent=e.message||'上傳失敗';row.className='failed';
            if(result&&fileId(result.url)){
              const a=document.createElement('a');a.href=result.url;a.target='_blank';a.rel='noopener noreferrer';
              a.textContent=' 開啟已上傳的檔案';row.append(a);finished.add(i);c.detached=true;
            }
          }
        }
      }finally{c.busy=false;cancel.disabled=false}
      if(finished.size===queue.length&&!c.detached){close();toast('已上傳 '+queue.length+' 個檔案');return}
      cancel.textContent='關閉';
      const failed=queue.length-finished.size;
      $('pfStatus').textContent=(failed?failed+' 個未完成，請查看上方提示。':'')+(c.detached?'有檔案已存入 Drive 但沒有連結，請先複製連結。':'');
      submit.textContent='重試未完成項目';submit.disabled=!failed;
    };
  }
  // Keep the real input mounted while a mobile file picker or camera is open.
  // A Firestore redraw can replace the project tiles without losing the selection.
  const picker=document.createElement('input');
  picker.type='file';
  picker.hidden=true;
  picker.id='projectFilePicker';
  document.body.appendChild(picker);
  function action(button,p){
    if(!p||current)return;
    const {act,kind,fid}=button.dataset;
    if(!Object.hasOwn(types,kind))return;
    const old=fid?files(p).find(x=>x.id===fid&&x.kind===kind):null;
    if(fid&&!old){toast('找不到檔案，請重新整理',true);return}
    const c={pid:p.id,projectName:p.name,kind,old,snapshot:JSON.stringify(old),from:button};
    if(act==='pf-delete'){
      if(old&&confirm('從「'+p.name+'」刪除「'+old.label+'」的連結？Google Drive 原檔會保留。')){
        p.projectFiles=files(p).filter(x=>x.id!==fid);save();render();toast('已移除連結');
      }
      return;
    }
    if(act==='pf-edit'||act==='pf-link'){editLink(c);return}
    picker.value='';
    picker.accept=types[kind].accept;picker.multiple=!old;
    picker.onchange=()=>{
      const selected=Array.from(picker.files);
      picker.value='';
      review(c,selected);
    };
    picker.click();
  }
  for(const event of ['dragover','dragleave','drop']){
    $('content').addEventListener(event,e=>{
      const tile=e.target.closest('[data-pf-drop]');
      if(!tile)return;
      e.preventDefault();
      tile.classList.toggle('dragover',event==='dragover');
      if(event!=='drop'||current)return;
      const p=projectById(tile.dataset.project);
      if(p)review({pid:p.id,projectName:p.name,kind:tile.dataset.pfDrop,from:tile.querySelector('button')},e.dataTransfer.files);
    });
  }
  return {tab,panel,action,showMode,close,isOpen:()=>!!current};
};
