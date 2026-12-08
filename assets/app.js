(function(){
'use strict';
var $=function(s){return document.querySelector(s)}, $$=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};

/* ================= Storage / FS ================= */
var FS_KEY='welbeck-vscode-fs-v2', SET_KEY='welbeck-vscode-settings-v2', SNAP_KEY='welbeck-vscode-snapshot-v2', COMMIT_KEY='welbeck-vscode-commits-v2';
var SEED={
'index.html':'<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>My Page</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello, Welbeck! 👋</h1>\n  <p>Edit index.html, style.css and script.js.</p>\n  <p>Press the green Run button (top right) to preview me live.</p>\n  <button id="btn">Click me</button>\n  <p id="msg"></p>\n  <script src="script.js"><\/script>\n</body>\n</html>\n',
'style.css':'/* style.css — make it yours */\nbody {\n  font-family: Arial, sans-serif;\n  background: #0a2a5e;\n  color: white;\n  text-align: center;\n  padding: 40px 20px;\n}\n\nh1 {\n  color: #f5b301;\n}\n\nbutton {\n  background: #f5b301;\n  border: none;\n  padding: 12px 26px;\n  border-radius: 999px;\n  font-size: 16px;\n  font-weight: bold;\n  cursor: pointer;\n}\n',
'script.js':'// script.js — try changing the message, then Run again\nconsole.log("Hello from script.js!");\n\ndocument.getElementById("btn").addEventListener("click", function () {\n  document.getElementById("msg").textContent = "You clicked the button! 🎉 It works.";\n});\n',
'README.md':'# My Workspace\n\nWelcome to your browser VS Code, Welbeck.\n\n## How to use\n- Tap a file on the left to open it\n- Press **Run** (top right) to preview HTML live\n- Everything auto-saves in this browser\n- Use Settings (gear, bottom-left) to download files or export a backup\n\n## Files\n- `index.html` — your web page\n- `style.css` — page styles\n- `script.js` — page JavaScript\n\n> Tip: create homework files like `homework 4.html` with the New File button, code them here, then Download and upload to Google Drive.\n'
};
function loadFS(){ try{var raw=localStorage.getItem(FS_KEY); if(raw){var p=JSON.parse(raw); if(p && Object.keys(p).length) return p;}}catch(e){} return JSON.parse(JSON.stringify(SEED)); }
function loadSettings(){ try{return JSON.parse(localStorage.getItem(SET_KEY))||{};}catch(e){return {};} }
var fs=loadFS();
var settings=Object.assign({theme:'dark',fontSize:14,wrap:true,minimap:true},loadSettings());
var folders={}; Object.keys(fs).forEach(function(p){var parts=p.split('/'); for(var i=1;i<parts.length;i++) folders[parts.slice(0,i).join('/')] = true;});
var openTabs=[], activeFile=null, commits=parseInt(localStorage.getItem(COMMIT_KEY)||'0',10);
var snapshot={}; try{snapshot=JSON.parse(localStorage.getItem(SNAP_KEY)||'{}');}catch(e){}
var saveTimer=null;

function saveFS(){ localStorage.setItem(FS_KEY,JSON.stringify(fs)); localStorage.setItem(SET_KEY,JSON.stringify(settings)); markSaved(); updateBadges(); renderSCM(); }
function markDirty(){ $('#saveStateBtn').textContent='● Unsaved…'; clearTimeout(saveTimer); saveTimer=setTimeout(saveFS,450); }
function markSaved(){ $('#saveStateBtn').textContent='● Saved'; }
function toast(msg,ms){ var t=$('#toast'); t.textContent=msg; t.style.display='block'; clearTimeout(t._h); t._h=setTimeout(function(){t.style.display='none';},ms||3400); }
function log(kind,msg){ var o=$('#outputPane'); var d=document.createElement('div'); d.className='log-'+kind; d.textContent='['+new Date().toLocaleTimeString()+'] '+msg; o.appendChild(d); o.scrollTop=o.scrollHeight; }
function extOf(p){ var m=p.toLowerCase().match(/\.([a-z0-9]+)$/); return m?m[1]:''; }
function langOf(p){ var e=extOf(p); return {html:'html',htm:'html',css:'css',js:'javascript',mjs:'javascript',json:'json',md:'markdown',py:'python',txt:'plaintext',xml:'xml',java:'java',cpp:'cpp',c:'cpp',php:'php',sql:'sql'}[e]||'plaintext'; }
function iconOf(p){
  var e=extOf(p);
  var map={html:['</>','#e34c26'],htm:['</>','#e34c26'],css:['#','#42a5f5'],js:['JS','#f5d76e'],json:['{}','#f5b301'],md:['M↓','#42a5f5'],py:['Py','#4b8bbe'],txt:['≡','#aaa'],png:['🖼','#a074c4'],jpg:['🖼','#a074c4'],jpeg:['🖼','#a074c4'],gif:['🖼','#a074c4'],webp:['🖼','#a074c4'],svg:['🖼','#ffb13b'],ico:['🖼','#a074c4'],avif:['🖼','#a074c4']};
  var d=map[e]||['◆','#8b8b8b']; return {t:d[0],c:d[1]};
}
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}

/* ================= Modal ================= */
var modalCb=null, modalMode='input';
function showModal(o){ modalMode=o.mode||'input'; $('#modalTitle').textContent=o.title||''; $('#modalText').textContent=o.text||''; var inp=$('#modalInput'); inp.style.display=modalMode==='input'?'block':'none'; inp.value=o.value||''; inp.placeholder=o.placeholder||''; var ok=$('#modalOk'); ok.textContent=o.okText||'OK'; ok.className=o.danger?'danger':'primary'; modalCb=o.onOk||null; $('#modalOverlay').classList.add('show'); if(modalMode==='input') setTimeout(function(){inp.focus();inp.select();},50); }
function hideModal(){ $('#modalOverlay').classList.remove('show'); modalCb=null; }
$('#modalCancel').onclick=hideModal;
$('#modalOk').onclick=function(){ var v=$('#modalInput').value.trim(); var cb=modalCb; hideModal(); if(cb) cb(v); };
if($('#modalInput')) $('#modalInput').addEventListener('keydown',function(e){ if(e.key==='Enter') $('#modalOk').click(); if(e.key==='Escape') hideModal(); });

/* ================= Tree ================= */
function buildTree(){
  var root={_files:[],_dirs:{}};
  Object.keys(fs).sort().forEach(function(path){
    var parts=path.split('/'); var node=root;
    for(var i=0;i<parts.length-1;i++){ if(!node._dirs[parts[i]]) node._dirs[parts[i]]={_files:[],_dirs:{}}; node=node._dirs[parts[i]]; }
    node._files.push(path);
  });
  Object.keys(folders).forEach(function(f){
    var parts=f.split('/'); var node=root;
    parts.forEach(function(part){ if(!node._dirs[part]) node._dirs[part]={_files:[],_dirs:{}}; node=node._dirs[part]; });
  });
  return root;
}
var collapsed={};
function renderTree(){
  var tree=$('#fileTree'); tree.innerHTML='';
  function renderNode(node,depth,pathPrefix){
    Object.keys(node._dirs).sort().forEach(function(name){
      var full=pathPrefix?pathPrefix+'/'+name:name; var isOpen=!collapsed[full];
      var row=document.createElement('div'); row.className='tree-row'; row.style.paddingLeft=(depth*14+8)+'px';
      row.innerHTML='<span class="chev'+(isOpen?' open':'')+'">›</span><span class="fic" style="background:#f5b30122;color:#f5b301">🗀</span><span class="fname">'+esc(name)+'</span><span class="factions"><button title="New file in folder">🗋</button><button title="Delete folder">🗑</button></span>';
      (function(full,name){
        row.querySelector('.factions').children[0].onclick=function(e){e.stopPropagation(); promptNewFile(full+'/');};
        row.querySelector('.factions').children[1].onclick=function(e){e.stopPropagation(); deleteFolder(full);};
        row.onclick=function(){ collapsed[full]=isOpen; renderTree(); };
      })(full,name);
      tree.appendChild(row);
      if(isOpen) renderNode(node._dirs[name],depth+1,full);
    });
    node._files.forEach(function(path){
      var name=path.split('/').pop(); var ic=iconOf(path);
      var row=document.createElement('div'); row.className='tree-row'+(path===activeFile?' selected':''); row.style.paddingLeft=(depth*14+24)+'px';
      row.innerHTML='<span class="fic" style="background:'+ic.c+'22;color:'+ic.c+'">'+esc(ic.t)+'</span><span class="fname">'+esc(name)+'</span><span class="factions"><button title="Rename">✎</button><button title="Delete">🗑</button></span>';
      (function(path){
        row.querySelector('.factions').children[0].onclick=function(e){e.stopPropagation(); renameFile(path);};
        row.querySelector('.factions').children[1].onclick=function(e){e.stopPropagation(); deleteFile(path);};
        row.onclick=function(){ if(/^data:image\//.test(fs[path]||'')) { showImagePreview(path); return; } openFile(path); };
      })(path);
      tree.appendChild(row);
    });
  }
  renderNode(buildTree(),0,'');
  updateBadges();
}
function updateBadges(){ var n=Object.keys(fs).length; $('#fileCountBadge').textContent=n; var changes=changedFiles().length; var b=$('#scmBadge'); b.style.display=changes?'flex':'none'; b.textContent=changes; $('#commitInfo').textContent=commits+' commit'+(commits===1?'':'s')+' on main'; }
function changedFiles(){ var out=[]; var keys={}; Object.keys(fs).forEach(function(k){keys[k]=1}); Object.keys(snapshot).forEach(function(k){keys[k]=1}); Object.keys(keys).forEach(function(k){ if(fs[k]!==snapshot[k]) out.push(k); }); return out; }
function renderSCM(){
  var list=$('#scmList'); var ch=changedFiles();
  if(!ch.length){ list.innerHTML='<p>No changes. You\'re all committed. 🎉</p>'; updateBadges(); return; }
  list.innerHTML='';
  ch.forEach(function(p){ var d=document.createElement('div'); d.className='scm-row'; var st=!snapshot.hasOwnProperty(p)?'U':(!fs.hasOwnProperty(p)?'D':'M'); d.innerHTML='<span>'+esc(p)+'</span><span class="st">'+st+'</span>'; d.onclick=function(){ if(fs[p]!=null) openFile(p); }; list.appendChild(d); });
  updateBadges();
}

/* ================= Editor (Monaco + fallback) ================= */
var editor=null, usingMonaco=false, models={};
function modelFor(path){
  if(models[path]) return models[path];
  var m=monaco.editor.createModel(fs[path]||'', langOf(path), monaco.Uri.file(path));
  m.onDidChangeContent(function(){ if(path===activeFile){ fs[path]=m.getValue(); markDirty(); updateOutline(); updateCounters(); if(isLiveHtml()) refreshPreview(); if(/[.](m?js|css|html?|json)$/i.test(path)) updateProblems(); }});
  models[path]=m; return m;
}
var gutterOn=false;
function ensureGutter(){
  if(gutterOn) return; gutterOn=true;
  var wrap=$('#editorWrap'), ta=$('#fallbackEditor');
  var g=document.createElement('div'); g.id='editorGutter'; wrap.appendChild(g);
  function paint(){
    var n=ta.value.split('\n').length, cur=ta.value.substring(0,ta.selectionStart).split('\n').length;
    var out=''; for(var i=1;i<=n;i++) out+='<div'+(i===cur?' class="cur"':'')+'>'+i+'</div>';
    g.innerHTML=out; g.style.transform='translateY(-'+ta.scrollTop+'px)';
    ta.style.paddingLeft=(34+String(n).length*7)+'px';
  }
  ta.addEventListener('scroll',function(){ g.style.transform='translateY(-'+ta.scrollTop+'px)'; });
  ['input','keyup','click','focus'].forEach(function(ev){ ta.addEventListener(ev,paint); });
  paint(); ta._paintGutter=paint;
}
function wireFallbackEditor(){
  var ta=$('#fallbackEditor'); if(!ta||ta._wired) return; ta._wired=true;
  ta.addEventListener('input',function(){ if(activeFile){ fs[activeFile]=ta.value; markDirty(); updateOutline(); updateCounters(); if(isLiveHtml()) refreshPreview(); if(/[.](m?js|css|html?|json)$/i.test(activeFile)) updateProblems(); }});
  ta.addEventListener('keyup',updatePosFallback); ta.addEventListener('click',updatePosFallback);
  ta.addEventListener('keydown',function(e){
    if(e.key==='Tab'){ e.preventDefault(); var s=this.selectionStart,en=this.selectionEnd; this.value=this.value.substring(0,s)+'  '+this.value.substring(en); this.selectionStart=this.selectionEnd=s+2; }
    if((e.ctrlKey||e.metaKey)&&e.key==='/'){ e.preventDefault(); toggleLineComment(this); }
  });
}
function initFallback(){
  usingMonaco=false; var ta=$('#fallbackEditor'); ta.hidden=false; ta.style.display='block'; $('#editor').style.display='none';
  ensureGutter(); wireFallbackEditor();
  log('warn','Monaco could not load — using the built-in fallback editor. Coding still works fully (line numbers, tabs, preview).');
}
function updatePosFallback(){ updateCounters(); var ta=$('#fallbackEditor'); var upto=ta.value.substring(0,ta.selectionStart); var ln=upto.split('\n').length; var col=upto.length-upto.lastIndexOf('\n'); $('#posBtn').textContent='Ln '+ln+', Col '+col; }
function monacoBases(){
  var bases=[];
  if(window.MONACO_BASE) bases.push(window.MONACO_BASE);            // vendored copy — works offline
  if(/^https?:/.test(location.protocol)) bases.push(location.origin+'/vendor/monaco/vs');
  bases.push('https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs'); // last-resort CDN
  return bases.filter(function(b,i){ return bases.indexOf(b)===i; });
}
function initEditor(){
  var tries=0;
  (function wait(){
    if(window.monaco && monaco.editor){ createMonaco(); return; }
    if(window.require){ loadMonaco(monacoBases(),0); return; }
    if(++tries>12){ initFallback(); return; }
    setTimeout(wait,150);
  })();
}
function loadMonaco(bases,i){
  if(i>=bases.length){ initFallback(); return; }
  try{ require.config({paths:{vs:bases[i]},'vs/nls':{availableLanguages:{}}}); }catch(e){}
  require(['vs/editor/editor.main'],function(){ createMonaco(); },function(){ loadMonaco(bases,i+1); });
}
function createMonaco(){
  usingMonaco=true;
  var theme=settings.theme==='light'?'vs':(settings.theme==='hc'?'hc-black':'vs-dark');
  editor=monaco.editor.create($('#editor'),{theme:theme,automaticLayout:true,fontSize:settings.fontSize,minimap:{enabled:settings.minimap},wordWrap:settings.wrap?'on':'off',scrollBeyondLastLine:false,tabSize:2,fontFamily:'Consolas,"Courier New",monospace',padding:{top:10}});
  editor.onDidChangeCursorPosition(function(e){ $('#posBtn').textContent='Ln '+e.position.lineNumber+', Col '+e.position.column; });
  editor.onDidChangeModelDecorations(function(){ updateProblems(); });
  editor.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyCode.KeyS,function(){ saveFS(); toast('Saved ✓'); });
  if(activeFile) editor.setModel(modelFor(activeFile));
  log('ok','Monaco editor ready — the real VS Code editor engine.');
}
function editorValue(){ if(!activeFile) return ''; return usingMonaco&&editor?editor.getValue():( $('#fallbackEditor').value ); }
function setEditorValue(path){
  if(usingMonaco&&editor){ editor.setModel(modelFor(path)); }
  else { var ta=$('#fallbackEditor'); ta.hidden=false; ta.style.display='block'; ta.value=fs[path]||''; ta.scrollTop=0; if(ta._paintGutter) ta._paintGutter(); }
}

/* ================= Tabs / open files ================= */
function openFile(path){
  if(fs[path]==null) return;
  if(openTabs.indexOf(path)===-1) openTabs.push(path);
  activeFile=path; setEditorValue(path); renderTabs(); renderTree(); updateBreadcrumb(); updateOutline();
  $('#welcome').classList.remove('show'); $('#langBtn').textContent='{ } '+(langOf(path)==='plaintext'?'Plain Text':langOf(path));
  if(usingMonaco&&editor) $('#posBtn').textContent='Ln 1, Col 1'; else updatePosFallback();
  updateCounters(); updateProblems();
}
function closeTab(path){
  var i=openTabs.indexOf(path); if(i>-1) openTabs.splice(i,1);
  if(activeFile===path){ activeFile=openTabs[Math.max(0,i-1)]||null; if(activeFile){ setEditorValue(activeFile); } }
  renderTabs(); renderTree(); updateBreadcrumb();
  if(!activeFile){ $('#welcome').classList.add('show'); if(usingMonaco&&editor) editor.setModel(null); else {$('#fallbackEditor').value=''; $('#fallbackEditor').style.display='none';} }
  else { $('#langBtn').textContent='{ } '+langOf(activeFile); }
}
function renderTabs(){
  var wrap=$('#tabs'); wrap.innerHTML='';
  openTabs.forEach(function(path){
    var name=path.split('/').pop(); var ic=iconOf(path);
    var t=document.createElement('div'); t.className='tab'+(path===activeFile?' active':'');
    t.innerHTML='<span class="fic" style="background:'+ic.c+'22;color:'+ic.c+'">'+esc(ic.t)+'</span><span>'+esc(name)+'</span><button class="close">×</button>';
    t.querySelector('.close').onclick=function(e){e.stopPropagation(); closeTab(path);};
    t.onclick=function(){ openFile(path); };
    wrap.appendChild(t);
  });
}
function updateBreadcrumb(){
  var b=$('#breadcrumb');
  if(!activeFile){ b.innerHTML='<span>Open a file from Explorer to start coding</span>'; return; }
  var parts=activeFile.split('/'); b.innerHTML=parts.map(function(p,i){return (i?'<span>›</span>':'')+'<b>'+esc(p)+'</b>';}).join('')+'<span style="margin-left:auto" class="small">'+esc(langOf(activeFile))+' · auto-saved locally</span>';
}
function updateOutline(){
  var el=$('#outlineText'); if(!activeFile){ el.textContent='Open a file to see its outline.'; return; }
  var code=fs[activeFile]||''; var found=[];
  var re;
  if(langOf(activeFile)==='html'){ re=/<\/?([a-zA-Z][a-zA-Z0-9]*)/g; }
  else if(langOf(activeFile)==='javascript'){ re=/(?:function\s+([A-Za-z_$][\w$]*)|const\s+([A-Za-z_$][\w$]*)\s*=)/g; }
  else if(langOf(activeFile)==='css'){ re=/([.#]?[A-Za-z][\w-]*)\s*\{/g; }
  if(!re){ el.textContent='Outline is available for HTML, CSS and JavaScript files.'; return; }
  var m; while((m=re.exec(code))&&found.length<18){ found.push(m[1]||m[2]); }
  el.innerHTML=found.length?found.map(function(f){return '<div>◇ '+esc(f)+'</div>';}).join(''):'No symbols found in this file yet.';
}

/* ================= File ops ================= */
function validateName(name){ if(!name) return 'Please enter a name.'; if(name.indexOf('..')===0) return 'Invalid name.'; return null; }
function promptNewFile(prefix){
  showModal({title:'New File',text:'Examples: homework 4.html · src/app.js · notes.txt',placeholder:'filename.html',onOk:function(v){
    var err=validateName(v); if(err){toast(err);return;}
    var path=(prefix||'')+v.replace(/^\/+/,'');
    if(fs[path]!=null){ toast('That file already exists.'); return; }
    fs[path]=''; var parts=path.split('/'); for(var i=1;i<parts.length;i++) folders[parts.slice(0,i).join('/')]=true;
    saveFS(); renderTree(); openFile(path); toast('Created '+path);
  }});
}
function promptNewFolder(){
  showModal({title:'New Folder',placeholder:'folder-name',onOk:function(v){
    var err=validateName(v); if(err){toast(err);return;}
    folders[v.replace(/^\/+|\/+$/g,'')]=true; saveFS(); renderTree(); toast('Folder created: '+v);
  }});
}
function renameFile(path){
  showModal({title:'Rename File',text:path,value:path,onOk:function(v){
    var err=validateName(v); if(err){toast(err);return;} if(v===path) return;
    if(fs[v]!=null){ toast('A file with that name exists.'); return; }
    fs[v]=fs[path]; delete fs[path]; if(models[path]){ models[path].dispose(); delete models[path]; }
    openTabs=openTabs.map(function(t){return t===path?v:t;}); if(activeFile===path) activeFile=v;
    var parts=v.split('/'); for(var i=1;i<parts.length;i++) folders[parts.slice(0,i).join('/')]=true;
    saveFS(); renderTree(); renderTabs(); if(activeFile) openFile(activeFile); toast('Renamed to '+v);
  }});
}
function deleteFile(path){
  showModal({mode:'confirm',title:'Delete File',text:'Delete "'+path+'"? This cannot be undone.',okText:'Delete',danger:true,onOk:function(){
    delete fs[path]; if(models[path]){models[path].dispose(); delete models[path];}
    closeTabSilent(path); saveFS(); renderTree(); toast('Deleted '+path);
  }});
}
function deleteFolder(full){
  showModal({mode:'confirm',title:'Delete Folder',text:'Delete folder "'+full+'" and everything inside it?',okText:'Delete',danger:true,onOk:function(){
    Object.keys(fs).forEach(function(p){ if(p===full||p.indexOf(full+'/')===0){ delete fs[p]; if(models[p]){models[p].dispose(); delete models[p];} closeTabSilent(p);} });
    Object.keys(folders).forEach(function(f){ if(f===full||f.indexOf(full+'/')===0) delete folders[f]; });
    saveFS(); renderTree(); toast('Folder deleted');
  }});
}
function closeTabSilent(path){ var i=openTabs.indexOf(path); if(i>-1) openTabs.splice(i,1); if(activeFile===path){ activeFile=openTabs[0]||null; if(activeFile) setEditorValue(activeFile); else $('#welcome').classList.add('show'); } renderTabs(); updateBreadcrumb(); }

/* ================= Preview / Run ================= */
function isHtml(p){ return /html?$/i.test(p||''); }
function isLiveHtml(){ return $('#previewPane').classList.contains('open') && $('#livePreview').checked && activeFile && isHtml(activeFile); }
/* Inline every workspace asset referenced by the page (style.css, src/app.js, …)
   so the preview works inside the sandboxed iframe — no server round-trips. */
function resolveAsset(ref, base){
  ref=String(ref||'').split(/[?#]/)[0].trim();
  if(!ref||/^([a-z]+:|\/\/|#)/i.test(ref)) return null;         // external / anchor
  var stack=(base||'').split('/').slice(0,-1);
  ref.replace(/^\.\//,'').split('/').forEach(function(seg){
    if(seg===''||seg==='.') return;
    if(seg==='..') stack.pop(); else stack.push(seg);
  });
  return stack.join('/');
}
function inlineAsset(seen, path){
  if(path==null||fs[path]==null||seen[path]) return null;
  seen[path]=1; return fs[path];
}
function buildPreviewHtml(html, entry){
  var out=String(html||''), seen={};
  // <link rel="stylesheet" href="…">
  out=out.replace(/<link\b[^>]*>/gi,function(tag){
    if(!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    var m=tag.match(/href\s*=\s*["']([^"']+)["']/i); if(!m) return tag;
    var css=inlineAsset(seen,resolveAsset(m[1],entry));
    return css==null?tag:'<style>\n'+css+'\n</style>';
  });
  // <script src="…"></script>
  out=out.replace(/<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)><\/script>/gi,function(tag,pre,src,post){
    var js=inlineAsset(seen,resolveAsset(src,entry));
    if(js==null) return tag;
    var type=/type\s*=\s*["']module["']/i.test(pre+post)?' type="module"':'';
    return '<script'+type+'>\n'+js.replace(/<\/script>/gi,'<\\/script>')+'\n<\/script>';
  });
  // <img src="…"> from the workspace (only inline text-ish/data assets, keep small)
  out=out.replace(/<img\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>/gi,function(tag,pre,src,post){
    var p=resolveAsset(src,entry); if(p==null||fs[p]==null||!/^data:/.test(fs[p])) return tag;
    return '<img'+pre+'src="'+fs[p]+'"'+post+'>';
  });
  return out;
}
function refreshPreview(){
  if(!activeFile||!isHtml(activeFile)) return;
  $('#previewName').textContent=activeFile;
  $('#previewFrame').srcdoc=buildPreviewHtml(fs[activeFile]||'',activeFile);
}
function openPreview(){
  var target=(activeFile&&isHtml(activeFile))?activeFile:(fs['index.html']!=null?'index.html':Object.keys(fs).filter(isHtml)[0]);
  if(!target){ toast('No HTML file found. Create one first — e.g. page.html'); return; }
  if(target!==activeFile) openFile(target);
  $('#previewPane').classList.add('open'); refreshPreview(); showPane('output'); log('info','Preview running: '+target);
}
function runCurrent(){
  if(!activeFile){ openPreview(); return; }
  if(isHtml(activeFile)){ openPreview(); toast('▶ Preview running'); }
  else if(langOf(activeFile)==='javascript'){ runJS(); }
  else if(langOf(activeFile)==='css'){ toast('CSS has nothing to run alone — open index.html and press Run ▶'); openPreview(); }
  else { toast('Nothing runnable for .'+extOf(activeFile)+' — try an .html or .js file'); }
}
function runJS(){
  if(!activeFile||langOf(activeFile)!=='javascript'){ toast('Open a .js file first'); return; }
  showPane('output'); log('info','Running '+activeFile+' …');
  var logs=[]; var sandboxConsole={log:function(){logs.push(['log',Array.prototype.map.call(arguments,String).join(' ')]);},warn:function(){logs.push(['warn',Array.prototype.map.call(arguments,String).join(' ')]);},error:function(){logs.push(['error',Array.prototype.map.call(arguments,String).join(' ')]);}};
  try{ new Function('console', fs[activeFile]||'')(sandboxConsole); }
  catch(e){ logs.push(['error',e.name+': '+e.message]); }
  if(!logs.length) log('warn','(no console output — add console.log("hi") to your JS)');
  logs.forEach(function(l){ log(l[0]==='log'?'ok':l[0], 'console.'+l[0]+': '+l[1]); });
  switchPanelTab('output');
}

/* ================= Panel ================= */
function showPane(name){
  $('#panel').classList.remove('hidden');
  if(name) switchPanelTab(name);
}
function switchPanelTab(name){
  $$('.panel-tabs [data-pane]').forEach(function(b){ b.classList.toggle('active',b.dataset.pane===name); });
  $('#problemsPane').classList.toggle('active',name==='problems');
  $('#outputPane').classList.toggle('active',name==='output');
  var tp=$('#terminalPane'); tp.classList.toggle('active',name==='terminal');
  if(name==='terminal') setTimeout(function(){$('#termIn').focus();},40);
}
$$('.panel-tabs [data-pane]').forEach(function(b){ b.onclick=function(){ switchPanelTab(b.dataset.pane); }; });
$('#closePanelBtn').onclick=function(){ $('#panel').classList.add('hidden'); };
$('#clearPanelBtn').onclick=function(){ $('#outputPane').innerHTML=''; $('#problemsPane').textContent='No problems have been detected in the workspace.'; $('#termOut').innerHTML=''; };
function updateProblems(){ clearTimeout(diagTimer); diagTimer=setTimeout(runDiagnostics,200); }

/* ================= Terminal ================= */
var termHist=[], termIdx=0;
function termPrint(html){ var o=$('#termOut'); var d=document.createElement('div'); d.innerHTML=html; o.appendChild(d); o.scrollTop=o.scrollHeight; }
function termWelcome(){
  termPrint('<span class="gold">Welcome to your browser terminal</span> — this workspace lives in your browser.');
  termPrint('<span class="dim">Type</span> <span class="blu">help</span> <span class="dim">to see commands. Try:</span> <span class="blu">ls</span>, <span class="blu">cat index.html</span>, <span class="blu">open script.js</span>, <span class="blu">run</span>');
}
function termCmd(raw){
  var cmd=raw.trim(); termPrint('<span class="grn">welbeck@browser:~/my-workspace$</span> '+esc(cmd));
  if(!cmd) return;
  termHist.push(cmd); termIdx=termHist.length;
  var parts=cmd.split(/\s+/); var c=parts[0].toLowerCase(); var arg=parts.slice(1).join(' ');
  if(c==='help') termPrint('Commands: <span class="blu">ls</span> · <span class="blu">cat &lt;file&gt;</span> · <span class="blu">open &lt;file&gt;</span> · <span class="blu">new &lt;file&gt;</span> · <span class="blu">rm &lt;file&gt;</span> · <span class="blu">mv old new</span> · <span class="blu">run</span> · <span class="blu">format</span> · <span class="blu">zip</span> · <span class="blu">share</span> · <span class="blu">find</span> · <span class="blu">clear</span> · <span class="blu">date</span> · <span class="blu">pwd</span> · <span class="blu">whoami</span> · <span class="blu">echo …</span>');
  else if(c==='ls') termPrint(Object.keys(fs).sort().map(esc).join(' &nbsp; ')||'(empty workspace)');
  else if(c==='pwd') termPrint('/home/welbeck/my-workspace (stored in this browser)');
  else if(c==='whoami') termPrint('welbeck — GCTU, Computer Science Cyber Security, Level 200 🚀');
  else if(c==='date') termPrint(esc(new Date().toString()));
  else if(c==='clear') $('#termOut').innerHTML='';
  else if(c==='echo') termPrint(esc(arg));
  else if(c==='cat'){ if(fs[arg]==null) termPrint('<span class="red">cat: '+esc(arg)+': No such file. Try ls</span>'); else termPrint(esc(fs[arg]).replace(/\n/g,'<br>')); }
  else if(c==='open'){ if(fs[arg]==null) termPrint('<span class="red">open: no such file</span>'); else { openFile(arg); termPrint('Opened '+esc(arg)); } }
  else if(c==='new'){ if(!arg) termPrint('<span class="red">Usage: new filename.html</span>'); else if(fs[arg]!=null) termPrint('<span class="red">File already exists</span>'); else { fs[arg]=''; saveFS(); renderTree(); openFile(arg); termPrint('Created '+esc(arg)); } }
  else if(c==='run'){ runCurrent(); termPrint('Running… check the preview / Output tab'); }
  else if(c==='format'){ formatDocument(); termPrint('Formatted '+(activeFile||'file')); }
  else if(c==='zip'){ exportZip(); termPrint('Packing every file into my-workspace.zip…'); }
  else if(c==='share'){ shareWorkspace(); termPrint('Building a share link…'); }
  else if(c==='find'){ openFind(); termPrint('Find bar opened'); }
  else if(c==='rm'){ if(fs[arg]==null) termPrint('<span class="red">rm: no such file</span>'); else { delete fs[arg]; if(activeFile===arg) closeTabSilent(arg); saveFS(); renderTree(); termPrint('Removed '+esc(arg)); } }
  else if(c==='mv'){ var parts2=arg.split(/\s+/); if(parts2.length<2||fs[parts2[0]]==null) termPrint('<span class="red">Usage: mv old.html new.html</span>'); else { fs[parts2[1]]=fs[parts2[0]]; delete fs[parts2[0]]; saveFS(); renderTree(); termPrint('Renamed '+esc(parts2[0])+' → '+esc(parts2[1])); } }
  else termPrint('<span class="red">command not found:</span> '+esc(c)+' — type <span class="blu">help</span>');
}
if($('#termIn')) $('#termIn').addEventListener('keydown',function(e){
  if(e.key==='Enter'){ termCmd(this.value); this.value=''; }
  else if(e.key==='ArrowUp'){ e.preventDefault(); if(termIdx>0){ termIdx--; this.value=termHist[termIdx]||''; } }
  else if(e.key==='ArrowDown'){ e.preventDefault(); if(termIdx<termHist.length){ termIdx++; this.value=termHist[termIdx]||''; } }
});

/* ================= Search ================= */
if($('#searchInput')) $('#searchInput').addEventListener('input',function(){
  var q=this.value.trim().toLowerCase(); var box=$('#searchResults');
  if(!q){ box.innerHTML='<p>Type to search every file in your workspace.</p>'; return; }
  var hits=[];
  Object.keys(fs).forEach(function(p){ (fs[p]||'').split('\n').forEach(function(line,i){ if(line.toLowerCase().indexOf(q)>-1) hits.push({p:p,ln:i+1,txt:line.trim().slice(0,90)}); }); });
  if(!hits.length){ box.innerHTML='<p>No results for "'+esc(q)+'"</p>'; return; }
  box.innerHTML='';
  hits.slice(0,60).forEach(function(h){ var d=document.createElement('div'); d.className='search-result'; d.innerHTML='<div class="rf">'+esc(h.p)+' : '+h.ln+'</div><div class="rl">'+esc(h.txt)+'</div>'; d.onclick=function(){ openFile(h.p); }; box.appendChild(d); });
});

/* ================= SCM ================= */
$('#commitBtn').onclick=function(){
  snapshot=JSON.parse(JSON.stringify(fs)); localStorage.setItem(SNAP_KEY,JSON.stringify(snapshot)); commits++; localStorage.setItem(COMMIT_KEY,String(commits));
  var msg=$('#commitMsg').value.trim(); $('#commitMsg').value=''; renderSCM(); log('ok','Committed'+(msg?': "'+msg+'"':'')+' (commit #'+commits+')'); toast('✓ Committed on main');
};
if($('#commitMsg')) $('#commitMsg').addEventListener('keydown',function(e){ if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)) $('#commitBtn').click(); });

/* ================= Extensions ================= */
var EXTS=[
 {n:'Prettier',d:'Code formatter for HTML, CSS & JS',i:'✦',c:'#56b3b4',id:'prettier'},
 {n:'Live Server',d:'Launch pages with live reload',i:'⚡',c:'#e34c26',id:'liveserver'},
 {n:'Python',d:'Python language support',i:'Py',c:'#3776ab',id:'python'},
 {n:'ESLint',d:'Find and fix JavaScript problems',i:'ES',c:'#4b32c3',id:'eslint'},
 {n:'Material Icon Theme',d:'Beautiful file icons',i:'◆',c:'#90a4ae',id:'icons'},
 {n:'GitLens',d:'Supercharge Git inside VS Code',i:'⑂',c:'#6c3df5',id:'gitlens'}
];
var installed={}; try{installed=JSON.parse(localStorage.getItem('welbeck-vscode-exts')||'{}');}catch(e){}
function renderExts(){
  var box=$('#extList'); box.innerHTML='';
  EXTS.forEach(function(x){
    var d=document.createElement('div'); d.className='ext-row';
    d.innerHTML='<div class="ext-icon" style="background:'+x.c+'">'+x.i+'</div><div style="flex:1"><h4>'+x.n+'</h4><p>'+x.d+'</p><button class="ext-install'+(installed[x.id]?' installed':'')+'">'+(installed[x.id]?'Installed ✓':'Install')+'</button></div>';
    d.querySelector('button').onclick=function(){ installed[x.id]=!installed[x.id]; localStorage.setItem('welbeck-vscode-exts',JSON.stringify(installed)); renderExts(); toast(installed[x.id]?x.n+' installed ✓':x.n+' uninstalled'); if(x.id==='liveserver'&&installed[x.id]) $('#livePreview').checked=true; };
    box.appendChild(d);
  });
  var note=document.createElement('p'); note.style.marginTop='10px'; note.textContent='Demo extension gallery — installs are remembered on this device. Live Server = the Live preview checkbox.'; box.appendChild(note);
}

/* ================= Import / download / backup ================= */
function download(name,content,type){ var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([content],{type:type||'text/plain'})); a.download=name; document.body.appendChild(a); a.click(); setTimeout(function(){ try{ URL.revokeObjectURL(a.href); }catch(e){} a.remove(); },400); }
var IMAGE_RE=/^image\/(png|jpe?g|gif|webp|svg\+xml|avif|bmp|ico)$/i;
function importFiles(fileList){
  var files=Array.prototype.slice.call(fileList||[]);
  if(!files.length) return;
  var done=0;
  files.forEach(function(f){
    var reader=new FileReader();
    var isImg=IMAGE_RE.test(f.type);
    if(isImg && f.size>600*1024){ toast(f.name+' is too large for browser storage (max 600 KB)'); return; }
    if(!isImg && f.size>2*1024*1024){ toast(f.name+' is too large (max 2 MB)'); return; }
    reader.onload=function(){
      var path=(f.webkitRelativePath||f.name).replace(/^\/+/,'');
      fs[path]=String(reader.result);
      if(openTabs.indexOf(path)===-1) openTabs.push(path);
      saveFS(); renderTree(); openFile(path); runDiagnostics();
      if(++done===1) toast('Imported '+files.length+' file'+(files.length===1?'':'s')+' ✓');
    };
    reader.onerror=function(){ toast('Could not read '+f.name); };
    if(isImg) reader.readAsDataURL(f); else reader.readAsText(f);
  });
}
/* Drag files anywhere onto the editor to import them */
(function dragDrop(){
  var depth=0;
  function over(e){ e.preventDefault(); e.dataTransfer.dropEffect='copy'; if(!depth++) document.body.classList.add('dragging'); }
  window.addEventListener('dragenter',over);
  window.addEventListener('dragover',over);
  window.addEventListener('dragleave',function(e){ e.preventDefault(); if(!--depth) document.body.classList.remove('dragging'); });
  window.addEventListener('drop',function(e){
    e.preventDefault(); depth=0; document.body.classList.remove('dragging');
    if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
  });
})();
/* Show images stored in the workspace (they live as data: URLs) */
function showImagePreview(path){
  var data=fs[path]||'';
  if(!/^data:image\//.test(data)){ toast('That file is not a stored image — import it from your device'); return; }
  var prev=$('#modal').querySelector('.modal-img'); if(prev) prev.remove();
  var prevMode=modalMode;
  var w=document.createElement('div');
  showModal({mode:'confirm',title:path.split('/').pop(),text:'Image from your workspace ('+Math.round(data.length/1024)+' KB)',okText:'Close',onOk:function(){}});
  var img=document.createElement('img'); img.src=data; img.className='modal-img'; img.alt=path;
  var host=$('#modal'), btns=host.querySelector('.modal-btns'), cancel=$('#modalCancel');
  host.insertBefore(img,cancel);
}
if($('#filePicker')) $('#filePicker').addEventListener('change',function(){ importFiles(this.files); this.value=''; });
if($('#backupPicker')) $('#backupPicker').addEventListener('change',function(){
  var f=this.files[0]; if(!f) return;
  var r=new FileReader(); r.onload=function(){ try{ var data=JSON.parse(r.result); if(!data||typeof data!=='object') throw 0; fs=data; Object.keys(models).forEach(function(k){models[k].dispose();}); models={}; openTabs=[]; activeFile=null; $('#welcome').classList.add('show'); saveFS(); renderTree(); renderTabs(); updateBreadcrumb(); toast('Workspace backup restored ✓'); }catch(e){ toast('That backup file looks invalid.'); } }; r.readAsText(f); this.value='';
});

/* ================= Palette ================= */
var palMode='files', palItems=[], palSel=0;
var COMMANDS=[
 {t:'> New File…',hint:'Ctrl+N flow',fn:function(){promptNewFile('');}},
 {t:'> Upload File from Device…',fn:function(){$('#filePicker').click();}},
 {t:'> Run / Preview HTML',hint:'▶',fn:openPreview},
 {t:'> Run JavaScript in Console',fn:runJS},
 {t:'> Toggle Terminal',hint:'Ctrl+`',fn:function(){var p=$('#panel'); p.classList.toggle('hidden'); if(!p.classList.contains('hidden')) switchPanelTab('terminal');}},
 {t:'> Toggle Sidebar',hint:'Ctrl+B',fn:toggleSidebar},
 {t:'> Theme: Dark+ / Light+ / High Contrast',fn:cycleTheme},
 {t:'> Download Current File',fn:function(){ if(activeFile) download(activeFile.split('/').pop(),fs[activeFile]); else toast('Open a file first'); }},
 {t:'> Export Workspace Backup (JSON)',fn:function(){ download('my-workspace-backup.json',JSON.stringify(fs,null,2),'application/json'); }},
 {t:'> Go to File… (Quick Open)',hint:'Ctrl+P',fn:function(){openPalette('files');}},
 {t:'> Find in File',hint:'Ctrl+F',fn:openFind},
 {t:'> Find and Replace',hint:'Ctrl+H',fn:function(){openFind(); $('#findBar').classList.add('replace'); $('#replaceInput').focus();}},
 {t:'> Format Document',hint:'Shift+Alt+F',fn:formatDocument},
 {t:'> Paste Code into Workspace',fn:pasteIntoWorkspace},
 {t:'> Share Workspace as Link',fn:shareWorkspace},
 {t:'> Export Workspace as ZIP',fn:exportZip},
 {t:'> Download Page as Single HTML File',fn:exportSingleHtml},
 {t:'> Import Files from Device',fn:function(){ $('#filePicker').click(); }},
 {t:'> Check Problems (diagnostics)',fn:function(){ runDiagnostics(); showPane('problems'); }},
 {t:'> Go to Line…',hint:'Ctrl+G',fn:function(){ showModal({title:'Go to Line',placeholder:'42',onOk:function(v){ var n=parseInt(v,10); if(n>0) gotoLine(n); }}); }},
 {t:'> Open Google Drive (upload your ZIP)',fn:function(){ window.open('https://drive.google.com/drive/my-drive','_blank','noopener'); }},
 {t:'> Install as App',fn:function(){ $('#installBtn').click(); }}
];
function openPalette(mode){
  palMode=mode; $('#paletteOverlay').classList.add('show');
  var inp=$('#paletteInput'); inp.value=''; inp.placeholder=mode==='commands'?'Type a command… (try "run", "theme", "download")':'Type a file name…';
  renderPalette(''); setTimeout(function(){inp.focus();},30);
}
function renderPalette(q){
  q=(q||'').replace(/^>/,'').trim().toLowerCase();
  palItems=(palMode==='commands'?COMMANDS:COMMANDS.concat(Object.keys(fs).sort().map(function(p){return {t:p,f:p,fn:function(){openFile(p);}};})))
    .filter(function(it){ return !q||it.t.toLowerCase().indexOf(q)>-1; });
  if(palMode==='files') palItems=palItems.filter(function(it){return !!it.f;}).concat(q?COMMANDS.filter(function(it){return it.t.toLowerCase().indexOf(q)>-1;}):[]);
  palSel=0; var list=$('#paletteList'); list.innerHTML='';
  if(!palItems.length){ list.innerHTML='<div class="pal-item">No results</div>'; return; }
  palItems.forEach(function(it,i){ var d=document.createElement('div'); d.className='pal-item'+(i===palSel?' sel':''); d.innerHTML='<span>'+esc(it.t)+'</span>'+(it.hint?'<span class="hint">'+esc(it.hint)+'</span>':''); d.onclick=function(){ closePalette(); it.fn(); }; list.appendChild(d); });
}
function closePalette(){ $('#paletteOverlay').classList.remove('show'); }
if($('#paletteInput')) $('#paletteInput').addEventListener('input',function(){ renderPalette(this.value); });
if($('#paletteInput')) $('#paletteInput').addEventListener('keydown',function(e){
  if(e.key==='Escape') closePalette();
  if(e.key==='ArrowDown'){ e.preventDefault(); palSel=Math.min(palSel+1,palItems.length-1); renderPaletteKeep(); }
  if(e.key==='ArrowUp'){ e.preventDefault(); palSel=Math.max(palSel-1,0); renderPaletteKeep(); }
  if(e.key==='Enter'&&palItems[palSel]){ var fn=palItems[palSel].fn; closePalette(); fn(); }
});
function renderPaletteKeep(){ $$('#paletteList .pal-item').forEach(function(el,i){ el.classList.toggle('sel',i===palSel); }); }
if($('#paletteOverlay')) $('#paletteOverlay').addEventListener('click',function(e){ if(e.target===this) closePalette(); });
if($('#commandCenter')) $('#commandCenter').onclick=function(){ openPalette('files'); };

/* ================= Views / activity bar ================= */
function switchView(name){
  $$('#activitybar [data-view]').forEach(function(b){ b.classList.toggle('active',b.dataset.view===name); });
  $$('.side-view').forEach(function(v){ v.classList.remove('active'); });
  var v=$('#view-'+name); if(v) v.classList.add('active');
  $('#sidebar').classList.remove('hidden');
}
$$('#activitybar [data-view]').forEach(function(b){ b.onclick=function(){
  if(b.classList.contains('active')&&window.innerWidth>820){ $('#sidebar').classList.toggle('hidden'); return; }
  switchView(b.dataset.view);
};});
function toggleSidebar(){ $('#sidebar').classList.toggle('hidden'); }
$('#toggleSidebarBtn').onclick=toggleSidebar;
$('#togglePanelBtn').onclick=function(){ $('#panel').classList.toggle('hidden'); };
$('#uploadBtnAct').onclick=function(){ $('#filePicker').click(); };

/* Settings actions */
function applyTheme(){
  document.body.classList.toggle('light',settings.theme==='light'); document.body.classList.toggle('hc',settings.theme==='hc');
  $('#themeBtn').textContent='🎨 Theme: '+(settings.theme==='light'?'Light+':settings.theme==='hc'?'High Contrast':'Dark+');
  if(usingMonaco&&window.monaco) monaco.editor.setTheme(settings.theme==='light'?'vs':settings.theme==='hc'?'hc-black':'vs-dark');
  $('#fontBtn').textContent='A Editor Font Size: '+settings.fontSize;
  $('#wrapBtn').textContent='↩ Word Wrap: '+(settings.wrap?'On':'Off');
  $('#minimapBtn').textContent='🗺 Minimap: '+(settings.minimap?'On':'Off');
}
function cycleTheme(){ settings.theme=settings.theme==='dark'?'light':settings.theme==='light'?'hc':'dark'; saveFS(); applyTheme(); toast('Theme: '+settings.theme); if(editor) editor.updateOptions({}); }
$('#themeBtn').onclick=cycleTheme;
$('#fontBtn').onclick=function(){ settings.fontSize=settings.fontSize>=20?12:settings.fontSize+2; saveFS(); applyTheme(); if(editor) editor.updateOptions({fontSize:settings.fontSize}); $('#fallbackEditor').style.fontSize=settings.fontSize+'px'; };
$('#wrapBtn').onclick=function(){ settings.wrap=!settings.wrap; saveFS(); applyTheme(); if(editor) editor.updateOptions({wordWrap:settings.wrap?'on':'off'}); };
$('#minimapBtn').onclick=function(){ settings.minimap=!settings.minimap; saveFS(); applyTheme(); if(editor) editor.updateOptions({minimap:{enabled:settings.minimap}}); };
$('#downloadBtn').onclick=function(){ if(activeFile) download(activeFile.split('/').pop(),fs[activeFile]); else toast('Open a file first, then download it.'); };
$('#exportBtn').onclick=function(){ download('my-workspace-backup.json',JSON.stringify(fs,null,2),'application/json'); toast('Backup downloaded — keep it safe'); };
$('#importBackupBtn').onclick=function(){ $('#backupPicker').click(); };
$('#resetBtn').onclick=function(){ showModal({mode:'confirm',title:'Reset Workspace',text:'Delete ALL files and restore the starter files? Download anything important first.',okText:'Reset Everything',danger:true,onOk:function(){ fs=JSON.parse(JSON.stringify(SEED)); folders={}; openTabs=[]; activeFile=null; Object.keys(models).forEach(function(k){models[k].dispose();}); models={}; snapshot={}; commits=0; localStorage.setItem(COMMIT_KEY,'0'); saveFS(); renderTree(); renderTabs(); $('#welcome').classList.add('show'); updateBreadcrumb(); toast('Workspace reset to starter files'); }}); };

/* Menus (simple, functional) */
var MENUS={
 file:[['New File…',function(){promptNewFile('');}],['Upload File…',function(){$('#filePicker').click();}],['Download Current File',function(){ $('#downloadBtn').click(); }],['Export Workspace Backup',function(){ $('#exportBtn').click(); }],['Save',function(){ saveFS(); toast('Saved ✓'); }],['Paste Code into Workspace…',pasteIntoWorkspace],['Share Workspace as Link…',shareWorkspace],['Export Workspace as ZIP',exportZip],['Download Page as Single HTML…',exportSingleHtml],['Import Files from Device…',function(){$('#filePicker').click();}]],
 edit:[['Command Palette',function(){openPalette('commands');}],['Find in File',function(){openFind();}],['Find and Replace',function(){openFind(); $('#findBar').classList.add('replace'); $('#replaceInput').focus();}],['Find in Files',function(){switchView('search'); setTimeout(function(){$('#searchInput').focus();},40);}],['Format Document',function(){formatDocument();}],['Toggle Word Wrap',function(){$('#wrapBtn').click();}]],
 view:[['Explorer',function(){switchView('explorer');}],['Search',function(){switchView('search');}],['Extensions',function(){switchView('extensions');}],['Settings',function(){switchView('settings');}],['Toggle Terminal',function(){showPane('terminal');}],['Cycle Theme',cycleTheme]],
 run:[['Run / Preview HTML',openPreview],['Run JavaScript',runJS],['Close Preview',function(){$('#previewPane').classList.remove('open');}]],
 terminal:[['New Terminal (focus)',function(){showPane('terminal');}],['Clear Terminal',function(){$('#termOut').innerHTML=''; showPane('terminal');}]],
 help:[['Welcome',function(){ closeTabSilent(activeFile); openTabs=[]; activeFile=null; renderTabs(); $('#welcome').classList.add('show'); }],['Keyboard Shortcuts',function(){openPalette('commands');}],['About',function(){ showModal({mode:'confirm',title:'VS Code — Browser Edition',text:'A browser-based VS Code replica built for Welbeck (GCTU, CS Cyber Security, Level 200) so you can keep coding on Chromebook & phone while your Linux laptop is down. Files auto-save in this browser — export backups and download files for Google Drive submission.',okText:'Nice!',onOk:function(){}}); }]]
};
$$('.menus [data-menu]').forEach(function(btn){
  btn.onclick=function(){
    var items=MENUS[btn.dataset.menu]||[]; palMode='commands'; palItems=items.map(function(it){return {t:'> '+it[0],fn:it[1]};}); palSel=0;
    $('#paletteOverlay').classList.add('show'); var inp=$('#paletteInput'); inp.value=''; inp.placeholder=btn.textContent+' menu — pick an action'; renderPaletteKeepList(); setTimeout(function(){inp.focus();},30);
  };
});
window.__ide={
  format:formatDocument, share:shareWorkspace, zip:exportZip, paste:pasteIntoWorkspace,
  problems:function(){ runDiagnostics(); showPane('problems'); },
  findNext:findNext, replaceCurrent:replaceCurrent, replaceAll:replaceAll,
  openFile:function(p){ openFile(p); },
  diagnostics:function(){ runDiagnostics(); return diagResults; },
  diagFile:diagFile,
  palette:function(_mode,items){
    palMode='commands'; palItems=(items||[]).map(function(it){ return {t:'> '+it[0],fn:it[1]}; }); palSel=0;
    $('#paletteOverlay').classList.add('show'); var inp=$('#paletteInput'); inp.value=''; inp.placeholder='Workspace tools — pick an action';
    renderPaletteKeepList(); setTimeout(function(){ inp.focus(); },30);
  }
};
function renderPaletteKeepList(){ var list=$('#paletteList'); list.innerHTML=''; palItems.forEach(function(it,i){ var d=document.createElement('div'); d.className='pal-item'+(i===palSel?' sel':''); d.innerHTML='<span>'+esc(it.t)+'</span>'; d.onclick=function(){ closePalette(); it.fn(); }; list.appendChild(d); }); }

/* Welcome + toolbar wiring */
$('#wNew').onclick=function(){ promptNewFile(''); };
$('#wUpload').onclick=function(){ $('#filePicker').click(); };
$('#wOpenHtml').onclick=function(){ if(fs['index.html']!=null){ openFile('index.html'); openPreview(); } else toast('index.html was deleted — create it with New File'); };
$$('#welcome [data-open]').forEach(function(b){ b.onclick=function(){ openFile(b.dataset.open); }; });
$('#newFileBtn').onclick=function(){ promptNewFile(''); };
$('#newFolderBtn').onclick=promptNewFolder;
$('#importBtn').onclick=function(){ $('#filePicker').click(); };
$('#refreshBtn').onclick=function(){ renderTree(); toast('Explorer refreshed'); };
$('#runBtn').onclick=runCurrent;
$('#runPreviewBtn').onclick=openPreview;
$('#runJsBtn').onclick=runJS;
$('#openTerminalBtn').onclick=function(){ showPane('terminal'); };
$('#previewRefresh').onclick=refreshPreview;
$('#previewClose').onclick=function(){ $('#previewPane').classList.remove('open'); };
$('#branchBtn').onclick=function(){ switchView('scm'); };
$('#syncBtn').onclick=function(){ saveFS(); toast('All changes saved in this browser ✓'); };
$('#bellBtn').onclick=function(){ toast('🔔 Tip: download finished homeworks from Settings (gear) and upload them to Google Drive.'); };

/* Resizers */
(function(){
  var resizing=false;
  var sr=$('#sideResizer'); if(!sr) return;
  function move(x){ var w=Math.min(460,Math.max(170,x-48)); $('#sidebar').style.width=w+'px'; }
  sr.addEventListener('mousedown',function(e){ resizing=true; e.preventDefault(); });
  window.addEventListener('mousemove',function(e){ if(resizing) move(e.clientX); });
  window.addEventListener('mouseup',function(){ resizing=false; });
  sr.addEventListener('touchstart',function(){ resizing=true; },{passive:true});
  window.addEventListener('touchmove',function(e){ if(resizing&&e.touches[0]) move(e.touches[0].clientX); },{passive:true});
  window.addEventListener('touchend',function(){ resizing=false; });

  var pr=$('#panelResizer'), pres=false; if(!pr) return;
  function pmove(y){ var h=Math.min(window.innerHeight*0.6,Math.max(90,window.innerHeight-38-24-y)); $('#panel').style.height=h+'px'; $('#panel').classList.remove('hidden'); }
  pr.addEventListener('mousedown',function(e){ pres=true; e.preventDefault(); });
  window.addEventListener('mousemove',function(e){ if(pres) pmove(e.clientY); });
  window.addEventListener('mouseup',function(){ pres=false; });
  pr.addEventListener('touchstart',function(){ pres=true; },{passive:true});
  window.addEventListener('touchmove',function(e){ if(pres&&e.touches[0]) pmove(e.touches[0].clientY); },{passive:true});
  window.addEventListener('touchend',function(){ pres=false; });
})();

/* Keyboard shortcuts */
window.addEventListener('keydown',function(e){
  var mod=e.ctrlKey||e.metaKey;
  if(mod&&e.shiftKey&&(e.key==='P'||e.key==='p')){ e.preventDefault(); openPalette('commands'); }
  else if(mod&&!e.shiftKey&&(e.key==='p'||e.key==='P')){ e.preventDefault(); openPalette('files'); }
  else if(mod&&e.key==='`'){ e.preventDefault(); var p=$('#panel'); p.classList.toggle('hidden'); if(!p.classList.contains('hidden')) switchPanelTab('terminal'); }
  else if(mod&&(e.key==='b'||e.key==='B')){ e.preventDefault(); toggleSidebar(); }
  else if(mod&&(e.key==='s'||e.key==='S')){ e.preventDefault(); saveFS(); toast('Saved ✓'); }
  else if(e.altKey&&(e.key==='z'||e.key==='Z')){ $('#wrapBtn').click(); }
  else if(mod&&!e.shiftKey&&(e.key==='f'||e.key==='F')){ e.preventDefault(); openFind(); }
  else if(mod&&(e.key==='h'||e.key==='H')){ e.preventDefault(); openFind(); $('#findBar').classList.add('replace'); $('#replaceInput').focus(); }
  else if(mod&&(e.key==='g'||e.key==='G')){ e.preventDefault(); showModal({title:'Go to Line',placeholder:'42',onOk:function(v){ var n=parseInt(v,10); if(n>0) gotoLine(n); }}); }
  else if(e.altKey&&e.shiftKey&&(e.key==='F'||e.key==='f')){ e.preventDefault(); formatDocument(); }
  else if(e.key==='Escape'){ closePalette(); closeFind(); }
});

/* ================= Real diagnostics (Problems panel) ================= */
/* No server needed: JS is syntax-checked with Function(), JSON with JSON.parse(),
   HTML tags are balance-checked, CSS braces are counted. */
var diagTimer=null, diagResults={};
function stripJsNoise(code){
  return String(code)
    .replace(/\/\*[\s\S]*?\*\//g,'')
    .replace(/(^|[^:'"\\])\/\/[^\n]*/g,'$1')
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g,'``')
    .replace(/'(?:\\.|[^'\\\n])*'/g,"''")
    .replace(/"(?:\\.|[^"\\\n])*"/g,'""');
}
function lineOf(code,index){ return String(code).slice(0,index).split('\n').length; }
function diagFile(path){
  var code=fs[path]||'', lang=langOf(path), out=[];
  var v1=/\.(html?|htm)$/i.test(path), v2=/\.css$/i.test(path), v3=/\.m?js$/i.test(path), v4=/\.json$/i.test(path);
  if(v1){
    var stack=[], re=/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g, m;
    var voids={area:1,base:1,br:1,col:1,embed:1,hr:1,img:1,input:1,link:1,meta:1,param:1,source:1,track:1,wbr:1};
    while((m=re.exec(code))){
      var tag=m[2].toLowerCase();
      if(voids[tag]||m[4]==='/') continue;
      if(!m[1]) stack.push({tag:tag,i:m.index});
      else {
        var k=-1;
        for(var j=stack.length-1;j>=0;j--){ if(stack[j].tag===tag){ k=j; break; } }
        if(k>=0) stack.length=k; else out.push({line:lineOf(code,m.index),msg:'Unexpected closing </'+tag+'>',sev:'err'});
      }
    }
    stack.slice(-3).forEach(function(x){ out.push({line:lineOf(code,x.i),msg:'Unclosed <'+x.tag+'> tag',sev:'warn'}); });
  } else if(v3){
    var clean=stripJsNoise(code);
    try{ new Function(clean); }
    catch(e){
      var ln=1, mm=String(e.message||'').match(/line (\d+)/i); if(mm) ln=parseInt(mm[1],10);
      out.push({line:ln,msg:'SyntaxError: '+e.message,sev:'err'});
    }
    var depth=0; clean.split('\n').forEach(function(l){
      depth+=(l.match(/\{/g)||[]).length-(l.match(/\}/g)||[]).length;
    });
    if(depth!==0) out.push({line:code.split('\n').length,msg:'Unbalanced curly braces ('+(depth>0?'missing }':'extra }')+')',sev:'warn'});
  } else if(v2){
    var d=0, ml=/\/\*[\s\S]*?\*\//g; var stripped=String(code).replace(ml,'');
    stripped.split('\n').forEach(function(l,i){
      d+=(l.match(/\{/g)||[]).length-(l.match(/\}/g)||[]).length;
      if(d<0){ out.push({line:i+1,msg:'Unexpected "}"',sev:'err'}); d=0; }
    });
    if(d>0) out.push({line:stripped.split('\n').length,msg:'Missing '+d+' closing brace(s)',sev:'warn'});
  } else if(v4){
    try{ JSON.parse(code||'null'); }catch(e){ out.push({line:1,msg:'Invalid JSON: '+e.message,sev:'err'}); }
  }
  return out;
}
function runDiagnostics(){
  diagResults={};
  Object.keys(fs).forEach(function(p){ var r=diagFile(p); if(r.length) diagResults[p]=r; });
  if(usingMonaco&&window.monaco){
    Object.keys(diagResults).forEach(function(p){
      var m=models[p]; if(!m||!m.getLanguageId||m.getLanguageId()==='plaintext') return;
      if(/\.(m?js)$/i.test(p)) return; // Monaco ships the real JS/HTML/CSS/JSON service markers
    });
  }
  renderProblems();
}
function renderProblems(){
  var errs=0, warns=0, rows=[];
  Object.keys(diagResults).forEach(function(p){
    diagResults[p].forEach(function(d){
      if(d.sev==='err') errs++; else warns++;
      rows.push({p:p,line:d.line,msg:d.msg,sev:d.sev});
    });
  });
  rows.sort(function(a,b){ return a.p<b.p?-1:a.p>b.p?1:a.line-b.line; });
  var pane=$('#problemsPane');
  pane.innerHTML=rows.length?rows.map(function(r){
    return '<div class="prob-row" data-p="'+esc(r.p)+'" data-line="'+r.line+'"><span class="prob-sev '+r.sev+'">'+(r.sev==='err'?'✕':'⚠')+'</span>'+
      '<span class="prob-msg">'+esc(r.msg)+'</span><span class="prob-loc">'+esc(r.p)+':'+r.line+'</span></div>';
  }).join(''):'No problems have been detected in the workspace.';
  $$('#problemsPane .prob-row').forEach(function(el){
    el.onclick=function(){ openFile(el.dataset.p); showPane('problems'); gotoLine(parseInt(el.dataset.line,10)||1); };
  });
  $('#probCount').textContent=errs+warns;
  $('#errorsBtn').innerHTML='⊘ '+errs+' &nbsp; ⚠ '+warns;
  updateEditorMarkers();
}
var settingMarkers=false;
function updateEditorMarkers(){
  if(!(usingMonaco&&editor&&activeFile&&window.monaco)||settingMarkers) return;
  var model=editor.getModel(); if(!model) return;
  var list=(diagResults[activeFile]||[]).map(function(d){
    var line=Math.min(model.getLineCount(),Math.max(1,d.line||1));
    return {startLineNumber:line,endLineNumber:line,startColumn:1,endColumn:model.getLineMaxColumn(line),
      message:d.msg,severity:d.sev==='err'?monaco.MarkerSeverity.Error:monaco.MarkerSeverity.Warning};
  });
  settingMarkers=true;
  monaco.editor.setModelMarkers(model,'workspace-diagnostics',list);
  setTimeout(function(){ settingMarkers=false; },0);
}
function gotoLine(line){
  if(usingMonaco&&editor){ editor.revealLineInCenter(line); editor.setPosition({lineNumber:line,column:1}); editor.focus(); return; }
  var ta=$('#fallbackEditor'); if(!ta) return;
  var parts=ta.value.split('\n'), idx=0; for(var i=0;i<Math.min(line-1,parts.length);i++) idx+=parts[i].length+1;
  ta.focus(); ta.setSelectionRange(idx,idx+parts[Math.min(line-1,parts.length-1)].length);
  var lh=parseFloat(getComputedStyle(ta).lineHeight)||22; ta.scrollTop=Math.max(0,(line-4)*lh);
  if(ta._paintGutter) ta._paintGutter(); updatePosFallback();
}

/* ================= Lines / chars counter ================= */
function updateCounters(){
  var v=editorValue(), lines=v?v.split('\n').length:0, words=(v.match(/\S+/g)||[]).length;
  var el=$('#metaBtn'); if(!el) return;
  el.textContent=activeFile?(lines+' lines · '+words+' words'):'no file open';
}

/* ================= Paste from clipboard into workspace ================= */
function pasteIntoWorkspace(){
  function finish(text){
    if(text==null) return;
    var m=String(text).match(/^\s*(?:file|path)?:?\s*([\w.\-\/ ]+\.(?:html?|css|js|mjs|json|md|txt|py|xml|sql|php|java|c|cpp))\s*\n/i);
    var name=m?m[1].trim():null;
    var body=m?String(text).slice(m[0].length):String(text);
    if(!name){ name='pasted-'+new Date().toISOString().slice(0,16).replace(/[:T]/g,'-')+'.txt'; }
    fs[name]=body; saveFS(); renderTree(); openFile(name); runDiagnostics();
    toast('Saved pasted text as '+name+' — rename it from the Explorer ✎');
  }
  if(navigator.clipboard&&navigator.clipboard.readText){
    navigator.clipboard.readText().then(finish,function(){ showModal({title:'Paste into workspace',text:'Allow clipboard access, or paste your code below:',placeholder:'paste here…',onOk:finish}); });
  } else showModal({title:'Paste into workspace',text:'Paste your code below:',placeholder:'paste here…',onOk:finish});
}

/* ================= Share workspace as a link (URL hash, no server) ================= */
function encodeWorkspace(){
  try{
    var payload={v:2,fs:fs,folders:folders};
    var json=JSON.stringify(payload);
    var enc=new TextEncoder().encode(json);
    var bin=''; enc.forEach(function(b){ bin+=String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }catch(e){ return null; }
}
function decodeWorkspace(str){
  try{
    var bin=atob(String(str).replace(/-/g,'+').replace(/_/g,'/'));
    var arr=new Uint8Array(bin.length); for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    var data=JSON.parse(new TextDecoder().decode(arr));
    if(!data||typeof data.fs!=='object') return null;
    return data;
  }catch(e){ return null; }
}
function shareWorkspace(){
  var hash=encodeWorkspace();
  if(!hash){ toast('Could not build the share link'); return; }
  var url=location.origin+location.pathname+'#ws='+hash;
  if(url.length>12000){ toast('Workspace is too big for a link ('+Math.round(url.length/1024)+' KB) — use Export Backup instead'); return; }
  function done(){ toast('Share link copied — open it anywhere to load this workspace 📎'); showModal({mode:'confirm',title:'Share link ready',text:'Anyone with this link gets a copy of these files: '+Object.keys(fs).length+' file(s). It is '+Math.round(url.length/1024)+' KB, kept entirely in the URL.',okText:'Close',onOk:function(){}}); }
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(url).then(done,function(){ showModal({title:'Share link',text:url,okText:'Close',onOk:function(){}}); }); }
  else showModal({title:'Share link',text:url,okText:'Close',onOk:function(){}});
}
function loadSharedWorkspace(){
  var m=location.hash.match(/ws=([^&]+)/); if(!m) return;
  var data=decodeWorkspace(m[1]); if(!data){ toast('That share link looks incomplete'); return; }
  showModal({mode:'confirm',title:'Open shared workspace?',text:'This link contains '+Object.keys(data.fs).length+' file(s). Loading it replaces the files currently in this browser.',okText:'Load files',onOk:function(){
    fs=data.fs; folders=data.folders||{}; Object.keys(models).forEach(function(k){models[k].dispose();}); models={}; openTabs=[]; activeFile=null;
    saveFS(); renderTree(); renderTabs(); updateBreadcrumb(); $('#welcome').classList.add('show'); runDiagnostics();
    toast('Shared workspace loaded ✓'); history.replaceState(null,'',location.pathname);
  }});
}

/* ================= Export as a real ZIP (stored, no library) ================= */
var CRC_TABLE=(function(){ var t=new Uint32Array(256); for(var n=0;n<256;n++){ var c=n; for(var k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
function crc32(bytes){ var c=0xFFFFFFFF; for(var i=0;i<bytes.length;i++) c=CRC_TABLE[(c^bytes[i])&0xFF]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function zipStore(entries){
  var enc=new TextEncoder(), chunks=[], central=[], offset=0;
  var u16=function(v){ return [v&255,(v>>8)&255]; };
  var u32=function(v){ return [v&255,(v>>8)&255,(v>>16)&255,(v>>24)&255]; };
  function pushBytes(arr){ chunks.push(arr instanceof Uint8Array?arr:new Uint8Array(arr)); }
  Object.keys(entries).forEach(function(name){
    var data=enc.encode(entries[name]==null?'':String(entries[name]));
    var nameBytes=enc.encode(name);
    var crc=crc32(data);
    var localHeader=[].concat(u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(nameBytes.length),u16(0));
    pushBytes(localHeader); pushBytes(nameBytes); pushBytes(data);
    var cdHeader=[].concat(u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(nameBytes.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset));
    central.push({header:cdHeader,name:nameBytes});
    offset += localHeader.length + nameBytes.length + data.length;
  });
  var cdStart=offset, cdSize=0;
  central.forEach(function(c){ pushBytes(c.header); pushBytes(c.name); cdSize += c.header.length + c.name.length; });
  pushBytes([].concat(u32(0x06054b50),u16(0),u16(0),u16(central.length),u16(central.length),u32(cdSize),u32(cdStart),u16(0)));
  var total=chunks.reduce(function(a,c){ return a+c.length; },0);
  var out=new Uint8Array(total), pos=0;
  chunks.forEach(function(c){ out.set(c,pos); pos+=c.length; });
  return out;
}
function exportSingleHtml(){
  var entry=(activeFile&&isHtml(activeFile))?activeFile:(fs['index.html']!=null?'index.html':Object.keys(fs).filter(isHtml)[0]);
  if(!entry){ toast('No HTML file to bundle yet'); return; }
  var html=buildPreviewHtml(fs[entry]||'',entry);
  if(!/^<!DOCTYPE/i.test(html)) html='<!DOCTYPE html>\n'+html;
  download(entry.replace(/\.html?$/i,'')+'-standalone.html',html,'text/html');
  toast('Single-file page downloaded — open it anywhere, no server needed ✓');
}
function exportZip(){
  try{
    var bytes=zipStore(Object.assign({},fs));
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'})); a.download='my-workspace.zip';
    document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); },500);
    toast('ZIP downloaded — upload it straight to Google Drive ✓');
  }catch(e){ toast('ZIP export failed: '+e.message); }
}

/* ================= Find / replace in the current file ================= */
var findState={q:'',n:0};
if($('#findInput')) $('#findInput').addEventListener('input',function(){ findState.n=0; findCount(); });
function openFind(){
  var box=$('#findBar'); if(!box) return;
  box.classList.add('show'); var inp=$('#findInput'); inp.value=findState.q||''; inp.focus(); inp.select();
  findCount();
}
function closeFind(){ var b=$('#findBar'); if(b) b.classList.remove('show'); if(usingMonaco&&editor) editor.focus(); }
function findMatches(){
  var q=$('#findInput').value; findState.q=q; if(!q) return [];
  var text=editorValue(), hits=[], low=text.toLowerCase(), needle=q.toLowerCase(), i=0;
  while((i=low.indexOf(needle,i))>-1){ hits.push(i); i+=needle.length||1; if(hits.length>2000) break; }
  return hits;
}
function findCount(){
  var hits=findMatches(); $('#findCount').textContent=findState.q?(hits.length?((Math.min(findState.n+1,hits.length)))+' of '+hits.length:'No results'):'';
  return hits;
}
function findNext(dir){
  var hits=findMatches(); if(!hits.length) return;
  findState.n=(findState.n+(dir||1)+hits.length)%hits.length; findCount();
  var at=hits[findState.n];
  if(usingMonaco&&editor){
    var model=editor.getModel(), pos=model.getPositionAt(at);
    editor.setSelection({startLineNumber:pos.lineNumber,startColumn:pos.column,endLineNumber:pos.lineNumber,endColumn:pos.column+findState.q.length});
    editor.revealPositionInCenter(pos); editor.focus();
  } else {
    var ta=$('#fallbackEditor'); ta.focus(); ta.setSelectionRange(at,at+findState.q.length);
    var lh=parseFloat(getComputedStyle(ta).lineHeight)||22; ta.scrollTop=Math.max(0,(ta.value.slice(0,at).split('\n').length-4)*lh);
  }
}
function replaceCurrent(){
  var q=findState.q, rep=$('#replaceInput').value; if(!q) return;
  var hits=findMatches(); if(!hits.length){ findCount(); return; }
  var at=hits[Math.max(0,Math.min(findState.n,hits.length-1))];
  var text=editorValue(), out=text.slice(0,at)+rep+text.slice(at+q.length);
  if(usingMonaco&&editor){ var model=editor.getModel(); var pos=model.getPositionAt(at);
    editor.executeEdits('find-replace',[{range:{startLineNumber:pos.lineNumber,startColumn:pos.column,endLineNumber:pos.lineNumber,endColumn:pos.column+q.length},text:rep}]); }
  else { var ta=$('#fallbackEditor'); ta.value=out; fs[activeFile]=out; markDirty(); if(ta._paintGutter) ta._paintGutter(); }
  findCount();
}
function replaceAll(){
  var q=findState.q, rep=$('#replaceInput').value; if(!q) return;
  var text=editorValue(), low=text.toLowerCase(), needle=q.toLowerCase(), out='', i=0, n=0, j;
  while((j=low.indexOf(needle,i))>-1){ out+=text.slice(i,j)+rep; i=j+q.length; n++; }
  out+=text.slice(i);
  if(!n){ findCount(); return; }
  if(usingMonaco&&editor){ var model=editor.getModel(); model.setValue(out); }
  else { var ta=$('#fallbackEditor'); ta.value=out; fs[activeFile]=out; markDirty(); if(ta._paintGutter) ta._paintGutter(); }
  toast('Replaced '+n+' occurrence'+(n===1?'':'s'));
  findCount();
}

/* ================= Format (JS, CSS, HTML, JSON) ================= */
function formatDocument(){
  if(!activeFile){ toast('Open a file to format'); return; }
  if(usingMonaco&&editor&&monaco.editor&&monaco.editor.getModelMarkers){
    try{
      var act=editor.getAction&&editor.getAction('editor.action.formatDocument');
      if(act){ act.run().then(function(){ toast('Formatted ✓'); runDiagnostics(); updateCounters(); },function(){ customFormat(); }); return; }
    }catch(e){}
  }
  customFormat();
}
function customFormat(){
  var code=editorValue(), lang=langOf(activeFile), out=code;
  if(lang==='json'){ try{ out=JSON.stringify(JSON.parse(code),null,2); }catch(e){ toast('JSON has an error — fix it first'); return; } }
  else if(lang==='html'){ out=formatHtml(code); }
  else if(lang==='css'){ out=formatCss(code); }
  else if(lang==='javascript'){ out=formatJs(code); }
  else { toast('No formatter for .'+extOf(activeFile)+' yet (HTML, CSS, JS, JSON)'); return; }
  if(out===code){ toast('Already formatted ✓'); return; }
  applyEditorText(out); toast('Formatted ✓');
}
function applyEditorText(out){
  if(usingMonaco&&editor){ editor.setValue(out); }
  else { var ta=$('#fallbackEditor'); ta.value=out; fs[activeFile]=out; markDirty(); if(ta._paintGutter) ta._paintGutter(); }
  runDiagnostics(); updateCounters();
}
function formatJs(code){
  code=String(code||'');
  var out='', depth=0, paren=0, inStr=null, esc3=false, inLine=false, inBlock=false, pendingIndent=true;
  function pushIndent(){ if(pendingIndent){ out+=indent(depth); pendingIndent=false; } }
  function trimEnd(){ out=out.replace(/[ \t]+$/,''); }
  function objectInline(from){
    // true when the block starting at `from` looks like a short inline object literal
    var d=0, i=from, body='';
    for(;i<code.length;i++){
      var c=code[i];
      if(c==='{') d++;
      else if(c==='}'){ d--; if(d===0){ body=code.slice(from+1,i); return body.indexOf(';')===-1 && body.indexOf('\n')===-1 && body.length<=64; } }
    }
    return false;
  }
  for(var i=0;i<code.length;i++){
    var ch=code[i], nx=code[i+1];
    if(inLine){ out+=ch; if(ch==='\n'){ inLine=false; pendingIndent=true; } continue; }
    if(inBlock){ out+=ch; if(ch==='*'&&nx==='/'){ out+=nx; i++; inBlock=false; } continue; }
    if(inStr){ out+=ch; if(esc3){ esc3=false; } else if(ch==='\\'){ esc3=true; } else if(ch===inStr){ inStr=null; } continue; }
    if(ch==='\n'||ch==='\r'){ continue; }
    if(ch===' '||ch==='\t'){ if(out && !/\s$/.test(out)) out+=' '; continue; }
    if(ch==='/'&&nx==='/'){ pushIndent(); trimEnd(); inLine=true; out+=ch; continue; }
    if(ch==='/'&&nx==='*'){ pushIndent(); trimEnd(); inBlock=true; out+=ch; continue; }
    if(ch==='"'||ch==="'"||ch==='`'){ pushIndent(); inStr=ch; out+=ch; continue; }
    if(ch==='('||ch==='['){ pushIndent(); paren++; out+=ch; continue; }
    if(ch===')'||ch===']'){ paren=Math.max(0,paren-1); out+=ch; continue; }
    if(ch==='{'){ pushIndent(); trimEnd();
      if(!/[(\[{,:]$/.test(out.slice(-1))) out+=' ';
      if(objectInline(i)){
        var d2=0, close=i;
        for(var k=i;k<code.length;k++){ if(code[k]==='{') d2++; else if(code[k]==='}'){ d2--; if(d2===0){ close=k; break; } } }
        var raw=code.slice(i+1,close).replace(/\s+/g,' ').trim();
        out+=('{'+raw+'}'); i=close; continue;
      }
      depth++; out+='{\n'; pendingIndent=true; continue; }
    if(ch==='}'){ depth=Math.max(0,depth-1); trimEnd(); out=out.replace(/\n+$/,''); out+='\n'+indent(depth)+'}';
      var rest=code.slice(i+1).replace(/^\s+/,'');
      if(/^(else|catch|finally|while)\b/.test(rest)){ out+=' '; pendingIndent=false; }
      else if(/^[;),]/.test(rest)){ pendingIndent=false; }
      else { out+='\n'; pendingIndent=true; }
      continue; }
    if(ch===';'){ out+=';'; if(paren===0){ out+='\n'; pendingIndent=true; } continue; }
    if(ch===','){ out+=','; pendingIndent=false; if(out.slice(-2)!==', ') out+=' '; continue; }
    pushIndent(); out+=ch;
  }
  return out.replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').replace(/\n\s*\n/g,'\n').trim()+'\n';
}
function formatCss(code){
  var out='', depth=0, inStr=null, inComment=false;
  for(var i=0;i<code.length;i++){
    var ch=code[i], nx=code[i+1];
    if(inComment){ out+=ch; if(ch==='*'&&nx==='/'){ out+=nx; i++; inComment=false; } continue; }
    if(inStr){ out+=ch; if(ch==='\\'){ out+=code[++i]||''; } else if(ch===inStr) inStr=null; continue; }
    if(ch==='/'&&nx==='*'){ inComment=true; out+=ch; continue; }
    if(ch==='"'||ch==="'"){ inStr=ch; out+=ch; continue; }
    if(ch==='{'){ depth++; out=out.replace(/\s+$/,'')+' {\n'+indent(depth); continue; }
    if(ch==='}'){ depth=Math.max(0,depth-1); out=out.replace(/\s+$/,'')+'\n'+indent(depth)+'}\n'+(depth?'':'\n'); continue; }
    if(ch===';'){ out+=';\n'+indent(depth); continue; }
    if(ch==='\n'){ continue; }
    out+=ch;
  }
  return out.replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').trim()+'\n';
}
function formatHtml(code){
  code=String(code).replace(/>\s+</g,'><').trim();
  var voids={area:1,base:1,br:1,col:1,embed:1,hr:1,img:1,input:1,link:1,meta:1,param:1,source:1,track:1,wbr:1};
  var lvl=0, out='';
  code.replace(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g,function(){ return arguments[0]; });
  var tokens=code.match(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>|[^<]+/g)||[];
  tokens.forEach(function(t){
    var m=t.match(/^<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>$/);
    if(!m){ var txt=t.trim(); if(txt) out+=indent(lvl)+txt+'\n'; return; }
    var close=m[1], tag=m[2].toLowerCase();
    if(close){ lvl=Math.max(0,lvl-1); out+=indent(lvl)+t+'\n'; return; }
    out+=indent(lvl)+t+'\n';
    if(!voids[tag]&&m[4]!=='/'&&!(tag==='script'||tag==='style'||tag==='pre'||tag==='textarea')) lvl++;
  });
  return out.replace(/[ \t]+$/gm,'').trim()+'\n';
}
function indent(n){ return new Array(Math.max(0,n)+1).join('  '); }
function toggleLineComment(ta){
  ta=ta||$('#fallbackEditor');
  var v=ta.value, s=v.lastIndexOf('\n',ta.selectionStart-1)+1, e=v.indexOf('\n',ta.selectionEnd); if(e<0) e=v.length;
  var block=v.slice(s,e), lang=activeFile?langOf(activeFile):'javascript';
  var prefix=lang==='css'?'/* ':null, suffix=lang==='css'?' */':'';
  var lines=block.split('\n');
  var commented=lines.every(function(l){ return !l.trim()||l.trim().indexOf(prefix||'//')===0; });
  var newBlock=lines.map(function(l){
    if(!l.trim()) return l;
    if(commented) return l.replace(prefix||'//','').replace(suffix,'');
    return prefix?prefix+l+suffix:'//'+l;
  }).join('\n');
  ta.value=v.slice(0,s)+newBlock+v.slice(e); ta.selectionStart=s; ta.selectionEnd=s+newBlock.length;
  if(activeFile){ fs[activeFile]=ta.value; markDirty(); }
  if(ta._paintGutter) ta._paintGutter();
}

/* ================= Autosave safety + draft recovery ================= */
var draftTimer=null, lastDraft='';
function saveDraft(){
  if(!activeFile) return;
  var v=editorValue(); if(v===lastDraft) return;
  lastDraft=v;
  try{ localStorage.setItem('welbeck-vscode-draft',JSON.stringify({path:activeFile,text:v,at:Date.now()})); }catch(e){}
}
function checkDirtyBeforeUnload(e){ if(draftTimer){ saveDraft(); } }
setInterval(function(){ if(usingMonaco&&editor&&activeFile){ saveDraft(); } },4000);
window.addEventListener('beforeunload',checkDirtyBeforeUnload);
window.addEventListener('pagehide',checkDirtyBeforeUnload);
function offerDraftRecovery(){
  var raw=null; try{ raw=JSON.parse(localStorage.getItem('welbeck-vscode-draft')||'null'); }catch(e){}
  if(!raw||raw.text==null||fs[raw.path]===raw.text) return;
  if(!raw.path) return;
  toast('Unsaved draft from your last session found for '+raw.path+' — open it to review',7000);
  lastDraft=raw.text;
}

/* ================= Connection + install status ================= */
function updateNet(){
  var on=navigator.onLine!==false, el=$('#netBtn');
  el.textContent=on?'◐ Online':'◐ Offline — autosave works';
  el.classList.toggle('offline',!on);
  document.body.classList.toggle('offline',!on);
}
window.addEventListener('online',function(){ updateNet(); toast('Back online — everything is saved locally'); });
window.addEventListener('offline',function(){ updateNet(); toast('You are offline — keep coding, files save in this browser'); });

var installEvent=null;
window.addEventListener('beforeinstallprompt',function(e){ e.preventDefault(); installEvent=e; $('#installBtn').style.display='inline-flex'; });
if($('#installBtn')) $('#installBtn').onclick=function(){
  if(!installEvent){ toast('Use your browser menu → “Install app” / “Add to Home screen”'); return; }
  installEvent.prompt(); installEvent.userChoice.then(function(){ installEvent=null; $('#installBtn').style.display='none'; });
};
window.addEventListener('appinstalled',function(){ $('#installBtn').style.display='none'; toast('Installed 🎉 — open it from your home screen and work offline'); });
if(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches){ document.body.classList.add('standalone'); }
function registerServiceWorker(){
  if(!('serviceWorker' in navigator) || !/^https?:/.test(location.protocol)) return;
  navigator.serviceWorker.register('sw.js').then(function(reg){
    reg.addEventListener('updatefound',function(){
      var w=reg.installing; if(!w) return;
      w.addEventListener('statechange',function(){
        if(w.state==='installed'&&navigator.serviceWorker.controller) toast('A new version is ready — reload to update ⟳',6000);
      });
    });
  }).catch(function(){});
}
if(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches){ updateNet(); }

/* ================= Boot ================= */
applyTheme();
renderTree(); renderTabs(); renderExts(); renderSCM(); termWelcome();
log('info','VS Code — Browser Edition ready. Workspace stored locally in this browser.');
log('info','Open index.html and press ▶ Run to see the live preview.');
initEditor();
updateBadges();
updateNet();
runDiagnostics();
updateCounters();
registerServiceWorker();
offerDraftRecovery();
loadSharedWorkspace();
(function deepLink(){
  try{
    var q=new URLSearchParams(location.search);
    var open=q.get('open');
    if(open && fs[open]!=null){ openFile(open); if(isHtml(open)) openPreview(); }
    if(q.get('new')) setTimeout(function(){ promptNewFile(''); },250);
  }catch(e){}
})();
setTimeout(function(){ if(activeFile) runDiagnostics(); },800);
})();
