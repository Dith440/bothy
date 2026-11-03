/* CYBERDECK_RELEASE4A_FIELD_NOTES_V3
 * Browser-local notes with schema migration, validated import preview,
 * soft-delete recovery, export reminders, and optional AES-GCM backup.
 * No network requests and no backend service.
 */
(function(){
  'use strict';

  const FORMAT='CYBERDECK_NOTES_V3';
  const ENCRYPTED_FORMAT='CYBERDECK_NOTES_ENCRYPTED_V1';
  const STORAGE_KEY='cyberdeck.notes.v3';
  const LEGACY_KEY='cyberdeck.notes.v2';
  const QUARANTINE_PREFIX='cyberdeck.notes.v3.quarantine.';
  const UNDO_KEY='cyberdeck.notes.v3.undo-import';
  const SCHEMA_VERSION=3;
  const MAX_NOTES=500;
  const MAX_TRASH=100;
  const MAX_FILE_BYTES=16*1024*1024;
  const TRASH_RETENTION_MS=30*24*60*60*1000;
  const REMINDER_AFTER_MS=30*24*60*60*1000;
  const REMINDER_SNOOZE_MS=7*24*60*60*1000;
  const PBKDF2_ITERATIONS=250000;
  const $=id=>document.getElementById(id);

  const I18N={
    en:{
      kicker:'FIELD NOTES',title:'Notes',import:'Import',emptyTitle:'Select or create a note',
      emptyText:'Notes stay in this Chromium browser profile. Export a backup before replacing or clearing the profile.',
      create:'Create first note',timestamp:'Timestamp',textExport:'Text export',backup:'Backup',encryptedBackup:'Encrypted backup',
      trash:'Trash',noteTitle:'Title',tags:'Tags',location:'Location / reference',pinned:'Pinned',body:'Note',delete:'Move to trash',
      save:'Save note',newTitle:'Untitled note',ready:'Ready',saved:'Saved locally',autosaved:'Autosaved locally',changed:'Unsaved changes',
      deleted:'Moved to trash',restored:'Note restored',permanentDelete:'Deleted permanently',imported:'Import applied',invalid:'Invalid notes file',
      storageError:'Browser storage is full or unavailable. Export your notes before closing this page.',limit:'The 500-note limit has been reached.',
      countOne:'1 note',countMany:'{n} notes',confirmDelete:'Move this note to Trash?',search:'Search notes…',
      tagsPlaceholder:'medical, route, supply',locationPlaceholder:'47.3769, 8.5417 or checkpoint name',
      bodyPlaceholder:'Write observations, checklists, coordinates, decisions or reminders…',local:'This browser profile only',
      newNote:'New note',pinnedOnly:'Pinned only',noMatches:'No matches',noNotes:'No notes yet',changeSearch:'Change the search or filter.',
      createWithPlus:'Create one with +.',backupDue:'Backup due',backupDueText:'These notes only exist in this browser profile. Export a backup now.',
      dismiss:'Remind me later',plainBackup:'JSON backup',scope:'Browser-only storage',scopeDetail:'No notes are sent to a server.',
      importTitle:'Import notes',importIntro:'Review the file before anything is written.',merge:'Merge safely',replace:'Replace current notes',cancel:'Cancel',
      previewNotes:'Incoming notes',previewTrash:'Incoming trash',previewNew:'New',previewUpdated:'Newer versions',previewConflicts:'Conflicts copied',
      previewDuplicates:'Duplicates skipped',previewInvalid:'Rejected records',fileTooLarge:'The notes file is larger than 16 MB.',
      passwordTitle:'Encrypted backup',password:'Passphrase',passwordRepeat:'Repeat passphrase',passwordCurrent:'Backup passphrase',
      passwordHint:'Use a long passphrase. It is never stored and cannot be recovered.',encrypt:'Create encrypted backup',decrypt:'Unlock backup',
      passwordMismatch:'The passphrases do not match.',passwordShort:'Use at least 8 characters.',decryptFailed:'The backup could not be unlocked.',
      trashTitle:'Trash',trashEmpty:'Trash is empty.',restore:'Restore',deleteForever:'Delete forever',emptyTrash:'Empty trash',
      confirmPermanent:'Permanently delete this note?',confirmEmptyTrash:'Permanently delete every note in Trash?',
      undo:'Undo',undoImport:'Undo last import',undoAvailable:'A pre-import snapshot is available for 24 hours.',
      importedConflict:'imported conflict',migration:'Migrated from Notes v2',storageRecovered:'Invalid stored data was quarantined and a safe state was loaded.',
      lastBackupNever:'No backup recorded',lastBackup:'Last backup {date}',importModeMerge:'Merge keeps current notes and copies conflicts.',
      importModeReplace:'Replace stores an undo snapshot for 24 hours before replacing the current set.'
    },
    de:{
      kicker:'FELDNOTIZEN',title:'Notizen',import:'Import',emptyTitle:'Notiz auswählen oder erstellen',
      emptyText:'Notizen bleiben in diesem Chromium-Browserprofil. Vor dem Ersetzen oder Löschen des Profils eine Sicherung exportieren.',
      create:'Erste Notiz erstellen',timestamp:'Zeitstempel',textExport:'Text-Export',backup:'Sicherung',encryptedBackup:'Verschlüsselte Sicherung',
      trash:'Papierkorb',noteTitle:'Titel',tags:'Tags',location:'Ort / Referenz',pinned:'Angeheftet',body:'Notiz',delete:'In Papierkorb',
      save:'Notiz speichern',newTitle:'Neue Notiz',ready:'Bereit',saved:'Lokal gespeichert',autosaved:'Automatisch gespeichert',changed:'Ungespeicherte Änderungen',
      deleted:'In Papierkorb verschoben',restored:'Notiz wiederhergestellt',permanentDelete:'Endgültig gelöscht',imported:'Import übernommen',invalid:'Ungültige Notizdatei',
      storageError:'Der Browser-Speicher ist voll oder nicht verfügbar. Notizen vor dem Schließen exportieren.',limit:'Das Limit von 500 Notizen ist erreicht.',
      countOne:'1 Notiz',countMany:'{n} Notizen',confirmDelete:'Diese Notiz in den Papierkorb verschieben?',search:'Notizen durchsuchen…',
      tagsPlaceholder:'medizin, route, vorrat',locationPlaceholder:'47.3769, 8.5417 oder Kontrollpunkt',
      bodyPlaceholder:'Beobachtungen, Checklisten, Koordinaten, Entscheidungen oder Erinnerungen…',local:'Nur dieses Browserprofil',
      newNote:'Neue Notiz',pinnedOnly:'Nur angeheftete',noMatches:'Keine Treffer',noNotes:'Noch keine Notizen',changeSearch:'Suche oder Filter ändern.',
      createWithPlus:'Mit + eine Notiz erstellen.',backupDue:'Sicherung fällig',backupDueText:'Diese Notizen existieren nur in diesem Browserprofil. Jetzt eine Sicherung exportieren.',
      dismiss:'Später erinnern',plainBackup:'JSON-Sicherung',scope:'Nur Browser-Speicher',scopeDetail:'Keine Notizen werden an einen Server gesendet.',
      importTitle:'Notizen importieren',importIntro:'Datei prüfen, bevor etwas gespeichert wird.',merge:'Sicher zusammenführen',replace:'Aktuelle Notizen ersetzen',cancel:'Abbrechen',
      previewNotes:'Eingehende Notizen',previewTrash:'Eingehender Papierkorb',previewNew:'Neu',previewUpdated:'Neuere Versionen',previewConflicts:'Konflikte kopiert',
      previewDuplicates:'Duplikate übersprungen',previewInvalid:'Abgelehnte Einträge',fileTooLarge:'Die Notizdatei ist größer als 16 MB.',
      passwordTitle:'Verschlüsselte Sicherung',password:'Passphrase',passwordRepeat:'Passphrase wiederholen',passwordCurrent:'Sicherungs-Passphrase',
      passwordHint:'Eine lange Passphrase verwenden. Sie wird nie gespeichert und kann nicht wiederhergestellt werden.',encrypt:'Verschlüsselte Sicherung erstellen',decrypt:'Sicherung entsperren',
      passwordMismatch:'Die Passphrasen stimmen nicht überein.',passwordShort:'Mindestens 8 Zeichen verwenden.',decryptFailed:'Die Sicherung konnte nicht entsperrt werden.',
      trashTitle:'Papierkorb',trashEmpty:'Der Papierkorb ist leer.',restore:'Wiederherstellen',deleteForever:'Endgültig löschen',emptyTrash:'Papierkorb leeren',
      confirmPermanent:'Diese Notiz endgültig löschen?',confirmEmptyTrash:'Alle Notizen im Papierkorb endgültig löschen?',
      undo:'Rückgängig',undoImport:'Letzten Import rückgängig',undoAvailable:'Eine Vor-Import-Sicherung ist 24 Stunden verfügbar.',
      importedConflict:'Importkonflikt',migration:'Aus Notes v2 migriert',storageRecovered:'Ungültige gespeicherte Daten wurden isoliert und ein sicherer Zustand geladen.',
      lastBackupNever:'Keine Sicherung erfasst',lastBackup:'Letzte Sicherung {date}',importModeMerge:'Zusammenführen behält aktuelle Notizen und kopiert Konflikte.',
      importModeReplace:'Ersetzen speichert 24 Stunden lang eine Rückgängig-Kopie, bevor der aktuelle Bestand ersetzt wird.'
    }
  };

  let state=emptyState();
  let selectedId='';
  let dirty=false;
  let pinnedOnly=false;
  let autosaveTimer=0;
  let pendingImport=null;
  let passwordMode='encrypt';
  let lastDeleted=null;

  function nowIso(){return new Date().toISOString();}
  function lang(){let value='en';try{value=localStorage.getItem('cyberdeck.lang')||document.documentElement.lang||'en';}catch(_){ }return String(value).startsWith('de')?'de':'en';}
  function t(key){return I18N[lang()][key]||I18N.en[key]||key;}
  function uid(){return (window.crypto&&crypto.randomUUID)?crypto.randomUUID():'n-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
  function esc(value){return String(value??'').replace(/[&<>'"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));}
  function clampString(value,max){return String(value??'').replace(/\u0000/g,'').slice(0,max);}
  function validIso(value){if(typeof value!=='string'||value.length>40)return false;const ms=Date.parse(value);return Number.isFinite(ms);}
  function safeIso(value,fallback=nowIso()){return validIso(value)?new Date(value).toISOString():fallback;}
  function emptyState(){const now=nowIso();return{schema:SCHEMA_VERSION,meta:{createdAt:now,updatedAt:now,lastExportAt:'',reminderDismissedUntil:'',migratedFrom:''},notes:[],trash:[]};}
  function clone(value){return JSON.parse(JSON.stringify(value));}

  function cleanNote(item,{trash=false}={}){
    if(!item||typeof item!=='object'||Array.isArray(item))return null;
    const created=safeIso(item.created||item.createdAt);
    const updated=safeIso(item.updated||item.updatedAt||created,created);
    const note={
      id:clampString(item.id||uid(),120),
      title:clampString(item.title||'',120),
      body:clampString(item.body||'',20000),
      tags:clampString(item.tags||'',160),
      location:clampString(item.location||'',180),
      pinned:Boolean(item.pinned),
      created,
      updated
    };
    if(!note.id)note.id=uid();
    if(trash)note.deletedAt=safeIso(item.deletedAt||updated,updated);
    return note;
  }

  function cleanMeta(meta){
    const source=meta&&typeof meta==='object'&&!Array.isArray(meta)?meta:{};
    return{
      createdAt:safeIso(source.createdAt),
      updatedAt:safeIso(source.updatedAt),
      lastExportAt:validIso(source.lastExportAt)?safeIso(source.lastExportAt):'',
      reminderDismissedUntil:validIso(source.reminderDismissedUntil)?safeIso(source.reminderDismissedUntil):'',
      migratedFrom:clampString(source.migratedFrom||'',80)
    };
  }

  function sanitizeState(input,{strict=false}={}){
    let source=input;
    if(Array.isArray(source))source={schema:2,notes:source,trash:[],meta:{}};
    if(source&&source.format===FORMAT&&source.state)source=source.state;
    if(!source||typeof source!=='object'||Array.isArray(source))throw new Error('state');
    if(strict&&source.schema!==SCHEMA_VERSION&&source.version!==SCHEMA_VERSION)throw new Error('version');
    const report={invalid:0,duplicates:0,truncated:0};
    const seen=new Set();
    const notes=[];
    for(const raw of Array.isArray(source.notes)?source.notes:[]){
      const note=cleanNote(raw);if(!note){report.invalid++;continue;}
      if(seen.has(note.id)){note.id=uid();report.duplicates++;}
      seen.add(note.id);notes.push(note);
      if(notes.length>=MAX_NOTES){report.truncated++;break;}
    }
    const trash=[];
    const cutoff=Date.now()-TRASH_RETENTION_MS;
    for(const raw of Array.isArray(source.trash)?source.trash:[]){
      const note=cleanNote(raw,{trash:true});if(!note){report.invalid++;continue;}
      if(Date.parse(note.deletedAt)<cutoff)continue;
      if(seen.has(note.id)){note.id=uid();report.duplicates++;}
      seen.add(note.id);trash.push(note);
      if(trash.length>=MAX_TRASH){report.truncated++;break;}
    }
    return{state:{schema:SCHEMA_VERSION,meta:cleanMeta(source.meta),notes,trash},report};
  }

  function quarantineRaw(raw){
    try{
      if(typeof raw!=='string'||raw.length>1024*1024)return;
      const keys=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&key.startsWith(QUARANTINE_PREFIX))keys.push(key);}
      keys.sort();while(keys.length>=3)localStorage.removeItem(keys.shift());
      localStorage.setItem(QUARANTINE_PREFIX+Date.now(),raw);
    }catch(_){ }
  }

  function loadState(){
    let raw='';
    try{raw=localStorage.getItem(STORAGE_KEY)||'';}catch(_){raw='';}
    if(raw){
      try{return sanitizeState(JSON.parse(raw)).state;}
      catch(_){quarantineRaw(raw);const fresh=emptyState();fresh.meta.migratedFrom='recovered-invalid-v3';queueMicrotask(()=>toast(t('storageRecovered'),'error'));return fresh;}
    }
    let legacy='';try{legacy=localStorage.getItem(LEGACY_KEY)||'';}catch(_){legacy='';}
    if(legacy){
      try{
        const migrated=sanitizeState(JSON.parse(legacy)).state;
        migrated.meta.migratedFrom=LEGACY_KEY;
        migrated.meta.updatedAt=nowIso();
        state=migrated;
        persist(false);
        queueMicrotask(()=>toast(t('migration')));
        return migrated;
      }catch(_){quarantineRaw(legacy);}
    }
    return emptyState();
  }

  function persist(showError=true){
    state.schema=SCHEMA_VERSION;
    state.meta.updatedAt=nowIso();
    try{
      const json=JSON.stringify(state);
      localStorage.setItem(STORAGE_KEY,json);
      if(localStorage.getItem(STORAGE_KEY)!==json)throw new Error('verify');
      // Rollback compatibility: Notes v2 reads an array from this key. Trash remains v3-only.
      localStorage.setItem(LEGACY_KEY,JSON.stringify(state.notes));
      updateBackupReminder();
      return true;
    }catch(error){if(showError)toast(t('storageError'),'error',6000);return false;}
  }

  function formatDate(value){try{return new Date(value).toLocaleString([], {year:'numeric',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit'});}catch(_){return'--';}}
  function current(){return state.notes.find(note=>note.id===selectedId)||null;}
  function noteSignature(note){return [note.title,note.body,note.tags,note.location,Boolean(note.pinned)].map(v=>String(v)).join('\u241f');}

  function toast(message,type='ok',duration=2600,action){
    const el=$('notesToast');if(!el)return;
    el.className='notes-toast '+type;
    el.innerHTML='';
    const text=document.createElement('span');text.textContent=message;el.appendChild(text);
    if(action){const button=document.createElement('button');button.type='button';button.textContent=action.label;button.addEventListener('click',()=>{action.run();el.hidden=true;},{once:true});el.appendChild(button);}
    el.hidden=false;clearTimeout(el._timer);el._timer=setTimeout(()=>el.hidden=true,duration);
  }

  function countLabel(){const n=state.notes.length;return n===1?t('countOne'):t('countMany').replace('{n}',String(n));}
  function setStateText(text,detail){$('noteState').textContent=text;$('noteUpdated').textContent=detail||t('local');}
  function setDirty(value){dirty=Boolean(value);if(dirty)setStateText(t('changed'),current()?formatDate(current().updated):t('local'));}
  function filteredNotes(){
    const query=$('noteSearch').value.trim().toLowerCase();
    return [...state.notes].filter(note=>!pinnedOnly||note.pinned).filter(note=>!query||[note.title,note.body,note.tags,note.location].join(' ').toLowerCase().includes(query)).sort((a,b)=>(Number(b.pinned)-Number(a.pinned))||String(b.updated).localeCompare(String(a.updated)));
  }

  function renderList(){
    const list=$('notesList'),items=filteredNotes();$('noteCount').textContent=countLabel();
    if(!items.length){list.innerHTML=`<div class="notes-empty notes-empty-inline"><strong>${esc(state.notes.length?t('noMatches'):t('noNotes'))}</strong><span>${esc(state.notes.length?t('changeSearch'):t('createWithPlus'))}</span></div>`;return;}
    list.innerHTML=items.map(note=>`<button class="note-row${note.id===selectedId?' active':''}" type="button" data-note-id="${esc(note.id)}"><span><strong>${esc(note.title||t('newTitle'))}</strong><p>${esc(note.body||note.tags||note.location||'—')}</p><small>${esc(formatDate(note.updated))}${note.tags?' · '+esc(note.tags):''}</small></span><span class="note-pin">${note.pinned?'★':''}</span></button>`).join('');
  }

  function setEditorEnabled(enabled){['noteTitle','noteTags','noteLocation','notePinned','noteBody','insertTime','deleteNote','saveNote'].forEach(id=>{$(id).disabled=!enabled;});$('notesEmpty').hidden=enabled;document.querySelector('.notes-editor').classList.toggle('case-notes-empty',!enabled);}
  function clearEditor(){selectedId='';dirty=false;setEditorEnabled(false);$('noteForm').reset();$('editorHeading').textContent=t('emptyTitle');$('editorKicker').textContent=lang()==='de'?'LOKALER NOTIZBLOCK':'LOCAL SCRATCHPAD';setStateText(t('ready'),t('local'));renderList();}
  function showNote(note){
    selectedId=note.id;dirty=false;setEditorEnabled(true);$('noteTitle').value=note.title;$('noteTags').value=note.tags;$('noteLocation').value=note.location;$('notePinned').checked=note.pinned;$('noteBody').value=note.body;$('editorHeading').textContent=note.title||t('newTitle');$('editorKicker').textContent=note.pinned?(lang()==='de'?'ANGEHEFTETE NOTIZ':'PINNED NOTE'):(lang()==='de'?'FELDNOTIZ':'FIELD NOTE');setStateText(t('saved'),formatDate(note.updated));renderList();
  }

  function commit({silent=false,autosave=false}={}){
    const note=current();if(!note)return false;
    const before=clone(note);
    note.title=$('noteTitle').value.trim()||t('newTitle');note.tags=$('noteTags').value.trim();note.location=$('noteLocation').value.trim();note.pinned=$('notePinned').checked;note.body=$('noteBody').value;note.updated=nowIso();
    if(!persist()){Object.assign(note,before);return false;}
    dirty=false;showNote(note);if(!silent)toast(autosave?t('autosaved'):t('saved'));return true;
  }

  function scheduleAutosave(){clearTimeout(autosaveTimer);autosaveTimer=setTimeout(()=>{if(dirty&&current())commit({silent:true,autosave:true});},1200);}
  function createNote(){
    if(state.notes.length>=MAX_NOTES)return toast(t('limit'),'error');
    if(dirty)commit({silent:true});
    const note={id:uid(),title:t('newTitle'),body:'',tags:'',location:'',pinned:false,created:nowIso(),updated:nowIso()};state.notes.unshift(note);if(!persist())return;showNote(note);$('noteTitle').select();
  }
  function selectNote(id){if(id===selectedId)return;if(dirty)commit({silent:true});const note=state.notes.find(item=>item.id===id);if(note)showNote(note);}

  function deleteCurrent(){
    const note=current();if(!note||!confirm(t('confirmDelete')))return;
    const removed={...note,deletedAt:nowIso()};state.notes=state.notes.filter(item=>item.id!==note.id);state.trash.unshift(removed);state.trash=state.trash.slice(0,MAX_TRASH);lastDeleted=removed;if(!persist())return;
    const next=filteredNotes()[0];if(next)showNote(next);else clearEditor();renderTrash();
    toast(t('deleted'),'ok',5000,{label:t('undo'),run:()=>restoreTrashNote(removed.id)});
  }

  function restoreTrashNote(id){
    const index=state.trash.findIndex(note=>note.id===id);if(index<0)return;
    if(state.notes.length>=MAX_NOTES)return toast(t('limit'),'error');
    const [note]=state.trash.splice(index,1);delete note.deletedAt;
    if(state.notes.some(item=>item.id===note.id))note.id=uid();note.updated=nowIso();state.notes.unshift(note);persist();renderTrash();showNote(note);toast(t('restored'));
  }
  function permanentlyDelete(id){if(!confirm(t('confirmPermanent')))return;state.trash=state.trash.filter(note=>note.id!==id);persist();renderTrash();toast(t('permanentDelete'));}
  function emptyTrash(){if(!state.trash.length||!confirm(t('confirmEmptyTrash')))return;state.trash=[];persist();renderTrash();}

  function insertTimestamp(){const field=$('noteBody'),stamp='['+new Date().toLocaleString()+'] ',start=field.selectionStart??field.value.length;field.setRangeText(stamp,start,start,'end');field.focus();setDirty(true);scheduleAutosave();}
  function download(name,type,content){const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function exportEnvelope(){return{format:FORMAT,version:SCHEMA_VERSION,exportedAt:nowIso(),state:clone(state)};}
  function markExport(){state.meta.lastExportAt=nowIso();state.meta.reminderDismissedUntil='';persist(false);updateBackupReminder();}
  function exportJson(){download('cyberdeck-notes-'+new Date().toISOString().slice(0,10)+'.json','application/json',JSON.stringify(exportEnvelope(),null,2));markExport();toast(t('saved'));}
  function exportText(){const content=[...state.notes].sort((a,b)=>String(b.updated).localeCompare(String(a.updated))).map(note=>`# ${note.title}\nUpdated: ${note.updated}\n${note.tags?'Tags: '+note.tags+'\n':''}${note.location?'Location: '+note.location+'\n':''}\n${note.body}\n`).join('\n---\n\n');download('cyberdeck-notes-'+new Date().toISOString().slice(0,10)+'.txt','text/plain;charset=utf-8',content||'No notes.\n');}

  function bytesToBase64(bytes){let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(binary);}
  function base64ToBytes(value){const binary=atob(value),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;}
  async function deriveKey(passphrase,salt,usage){const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:PBKDF2_ITERATIONS},material,{name:'AES-GCM',length:256},false,[usage]);}
  async function encryptBackup(passphrase){
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await deriveKey(passphrase,salt,'encrypt');
    const plain=new TextEncoder().encode(JSON.stringify(exportEnvelope()));
    const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(ENCRYPTED_FORMAT)},key,plain));
    return{format:ENCRYPTED_FORMAT,version:1,cipher:'AES-256-GCM',kdf:{name:'PBKDF2-SHA-256',iterations:PBKDF2_ITERATIONS,salt:bytesToBase64(salt)},iv:bytesToBase64(iv),ciphertext:bytesToBase64(encrypted),createdAt:nowIso()};
  }
  async function decryptBackup(data,passphrase){
    if(!data||data.format!==ENCRYPTED_FORMAT||!data.kdf||data.kdf.iterations!==PBKDF2_ITERATIONS)throw new Error('format');
    const salt=base64ToBytes(data.kdf.salt),iv=base64ToBytes(data.iv),cipher=base64ToBytes(data.ciphertext),key=await deriveKey(passphrase,salt,'decrypt');
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(ENCRYPTED_FORMAT)},key,cipher);
    return JSON.parse(new TextDecoder().decode(plain));
  }

  function openPassword(mode){passwordMode=mode;$('notesPasswordTitle').textContent=mode==='encrypt'?t('passwordTitle'):t('importTitle');$('notesPasswordLabel').textContent=mode==='encrypt'?t('password'):t('passwordCurrent');$('notesPasswordRepeatWrap').hidden=mode!=='encrypt';$('notesPasswordSubmit').textContent=mode==='encrypt'?t('encrypt'):t('decrypt');$('notesPassword').value='';$('notesPasswordRepeat').value='';$('notesPasswordError').textContent='';$('notesPasswordDialog').showModal();setTimeout(()=>$('notesPassword').focus(),30);}
  async function submitPassword(){
    const pass=$('notesPassword').value,repeat=$('notesPasswordRepeat').value;$('notesPasswordError').textContent='';
    if(pass.length<8){$('notesPasswordError').textContent=t('passwordShort');return;}
    if(passwordMode==='encrypt'){
      if(pass!==repeat){$('notesPasswordError').textContent=t('passwordMismatch');return;}
      $('notesPasswordSubmit').disabled=true;
      try{const encrypted=await encryptBackup(pass);download('cyberdeck-notes-'+new Date().toISOString().slice(0,10)+'.cydecknotes','application/json',JSON.stringify(encrypted,null,2));markExport();$('notesPasswordDialog').close();toast(t('saved'));}
      catch(error){$('notesPasswordError').textContent=error.message||t('storageError');}
      finally{$('notesPasswordSubmit').disabled=false;$('notesPassword').value='';$('notesPasswordRepeat').value='';}
    }else{
      $('notesPasswordSubmit').disabled=true;
      try{const envelope=await decryptBackup(pendingImport.encrypted,pass);prepareImport(envelope,pendingImport.fileName);$('notesPasswordDialog').close();}
      catch(_){$('notesPasswordError').textContent=t('decryptFailed');}
      finally{$('notesPasswordSubmit').disabled=false;$('notesPassword').value='';}
    }
  }

  function analyzeImport(incoming){
    const currentById=new Map(state.notes.map(note=>[note.id,note]));
    const currentSignatures=new Set(state.notes.map(noteSignature));
    const stats={notes:incoming.notes.length,trash:incoming.trash.length,newCount:0,updated:0,conflicts:0,duplicates:0,invalid:incoming._report?.invalid||0};
    for(const note of incoming.notes){const existing=currentById.get(note.id);if(!existing){if(currentSignatures.has(noteSignature(note)))stats.duplicates++;else stats.newCount++;}else if(noteSignature(existing)===noteSignature(note)){if(Date.parse(note.updated)>Date.parse(existing.updated))stats.updated++;else stats.duplicates++;}else stats.conflicts++;}
    return stats;
  }

  function prepareImport(data,fileName='backup.json'){
    try{
      const cleaned=sanitizeState(data,{strict:false});cleaned.state._report=cleaned.report;
      pendingImport={state:cleaned.state,fileName,stats:analyzeImport(cleaned.state)};
      renderImportPreview();$('notesImportDialog').showModal();
    }catch(_){pendingImport=null;toast(t('invalid'),'error');}
  }

  async function importFile(file){
    if(!file)return;if(file.size>MAX_FILE_BYTES)return toast(t('fileTooLarge'),'error',5000);
    try{
      const parsed=JSON.parse(await file.text());
      if(parsed&&parsed.format===ENCRYPTED_FORMAT){pendingImport={encrypted:parsed,fileName:file.name};openPassword('decrypt');return;}
      prepareImport(parsed,file.name);
    }catch(_){toast(t('invalid'),'error');}
  }

  function renderImportPreview(){
    if(!pendingImport)return;const s=pendingImport.stats;
    $('notesImportFile').textContent=pendingImport.fileName;
    $('notesImportStats').innerHTML=[
      [t('previewNotes'),s.notes],[t('previewTrash'),s.trash],[t('previewNew'),s.newCount],[t('previewUpdated'),s.updated],
      [t('previewConflicts'),s.conflicts],[t('previewDuplicates'),s.duplicates],[t('previewInvalid'),s.invalid]
    ].map(([label,value])=>`<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('');
    $('notesImportMergeHint').textContent=t('importModeMerge');$('notesImportReplaceHint').textContent=t('importModeReplace');
  }

  function saveUndoSnapshot(){try{localStorage.setItem(UNDO_KEY,JSON.stringify({expiresAt:new Date(Date.now()+24*60*60*1000).toISOString(),state:clone(state)}));return true;}catch(_){return false;}}
  function loadUndoSnapshot(){try{const raw=JSON.parse(localStorage.getItem(UNDO_KEY)||'null');if(!raw||!validIso(raw.expiresAt)||Date.parse(raw.expiresAt)<Date.now()){localStorage.removeItem(UNDO_KEY);return null;}return sanitizeState(raw.state).state;}catch(_){return null;}}
  function undoImport(){const snapshot=loadUndoSnapshot();if(!snapshot)return;state=snapshot;selectedId='';dirty=false;if(persist()){localStorage.removeItem(UNDO_KEY);const first=filteredNotes()[0];if(first)showNote(first);else clearEditor();renderTrash();updateUndoImportButton();toast(t('undoImport'));}}

  function mergeIncoming(incoming){
    const byId=new Map(state.notes.map(note=>[note.id,note]));
    const signatures=new Set(state.notes.map(noteSignature));
    for(const source of incoming.notes){
      const note=clone(source),existing=byId.get(note.id),sig=noteSignature(note);
      if(!existing){if(signatures.has(sig))continue;state.notes.push(note);byId.set(note.id,note);signatures.add(sig);continue;}
      if(noteSignature(existing)===sig){if(Date.parse(note.updated)>Date.parse(existing.updated))Object.assign(existing,note);continue;}
      note.id=uid();note.title=(note.title||t('newTitle'))+` (${t('importedConflict')})`;note.updated=nowIso();state.notes.push(note);signatures.add(noteSignature(note));
    }
    const trashSigs=new Set(state.trash.map(note=>noteSignature(note)+'|'+note.deletedAt));
    for(const source of incoming.trash){const note=clone(source),sig=noteSignature(note)+'|'+note.deletedAt;if(!trashSigs.has(sig)){if(state.notes.some(item=>item.id===note.id)||state.trash.some(item=>item.id===note.id))note.id=uid();state.trash.push(note);trashSigs.add(sig);}}
    state.notes=state.notes.sort((a,b)=>String(b.updated).localeCompare(String(a.updated))).slice(0,MAX_NOTES);
    state.trash=state.trash.sort((a,b)=>String(b.deletedAt).localeCompare(String(a.deletedAt))).slice(0,MAX_TRASH);
  }

  function applyImport(mode){
    if(!pendingImport)return;if(!saveUndoSnapshot())return toast(t('storageError'),'error');
    const incoming=clone(pendingImport.state);delete incoming._report;
    if(mode==='replace'){state=sanitizeState(incoming).state;state.meta.lastExportAt='';}
    else mergeIncoming(incoming);
    if(!persist())return;
    pendingImport=null;$('notesImportDialog').close();selectedId='';const first=filteredNotes()[0];if(first)showNote(first);else clearEditor();renderTrash();updateUndoImportButton();toast(t('imported'));
  }

  function renderTrash(){
    const list=$('notesTrashList');$('notesTrashCount').textContent=String(state.trash.length);
    if(!state.trash.length){list.innerHTML=`<div class="notes-dialog-empty">${esc(t('trashEmpty'))}</div>`;$('notesEmptyTrash').disabled=true;return;}
    $('notesEmptyTrash').disabled=false;
    list.innerHTML=state.trash.map(note=>`<article class="notes-trash-row"><div><strong>${esc(note.title||t('newTitle'))}</strong><p>${esc(note.body.slice(0,180)||note.tags||note.location||'—')}</p><small>${esc(formatDate(note.deletedAt))}</small></div><div class="notes-trash-actions"><button type="button" class="notes-button" data-trash-restore="${esc(note.id)}">${esc(t('restore'))}</button><button type="button" class="notes-button danger" data-trash-delete="${esc(note.id)}">${esc(t('deleteForever'))}</button></div></article>`).join('');
  }

  function updateBackupReminder(){
    const banner=$('notesBackupReminder');if(!banner)return;
    const hasNotes=state.notes.length>0,last=validIso(state.meta.lastExportAt)?Date.parse(state.meta.lastExportAt):0,snooze=validIso(state.meta.reminderDismissedUntil)?Date.parse(state.meta.reminderDismissedUntil):0;
    const due=hasNotes&&Date.now()>snooze&&(!last||Date.now()-last>REMINDER_AFTER_MS);
    banner.hidden=!due;
    $('notesBackupStatus').textContent=last?t('lastBackup').replace('{date}',formatDate(state.meta.lastExportAt)):t('lastBackupNever');
  }
  function dismissReminder(){state.meta.reminderDismissedUntil=new Date(Date.now()+REMINDER_SNOOZE_MS).toISOString();persist(false);updateBackupReminder();}
  function updateUndoImportButton(){const available=Boolean(loadUndoSnapshot());$('notesUndoImport').hidden=!available;$('notesUndoImportHint').hidden=!available;}

  function applyLanguage(){
    document.documentElement.lang=lang();document.querySelectorAll('[data-i18n]').forEach(el=>{const value=t(el.dataset.i18n);if(value)el.textContent=value;});
    $('noteSearch').placeholder=t('search');$('noteTags').placeholder=t('tagsPlaceholder');$('noteLocation').placeholder=t('locationPlaceholder');$('noteBody').placeholder=t('bodyPlaceholder');$('newNote').title=t('newNote');$('newNote').setAttribute('aria-label',t('newNote'));$('pinFilter').title=t('pinnedOnly');$('pinFilter').setAttribute('aria-label',t('pinnedOnly'));
    const note=current();if(note)showNote(note);else clearEditor();renderList();renderTrash();renderImportPreview();updateBackupReminder();updateUndoImportButton();
  }

  function bind(){
    $('newNote').addEventListener('click',createNote);$('emptyNew').addEventListener('click',createNote);$('noteSearch').addEventListener('input',renderList);
    $('pinFilter').addEventListener('click',()=>{pinnedOnly=!pinnedOnly;$('pinFilter').setAttribute('aria-pressed',pinnedOnly?'true':'false');renderList();});
    $('notesList').addEventListener('click',event=>{const row=event.target.closest('[data-note-id]');if(row)selectNote(row.dataset.noteId);});
    $('noteForm').addEventListener('submit',event=>{event.preventDefault();commit();});$('deleteNote').addEventListener('click',deleteCurrent);$('insertTime').addEventListener('click',insertTimestamp);
    $('exportJson').addEventListener('click',exportJson);$('exportEncrypted').addEventListener('click',()=>openPassword('encrypt'));$('exportText').addEventListener('click',exportText);
    $('importNotes').addEventListener('click',()=>$('importFile').click());$('importFile').addEventListener('change',event=>{const file=event.target.files&&event.target.files[0];if(file)importFile(file);event.target.value='';});
    $('openTrash').addEventListener('click',()=>{renderTrash();$('notesTrashDialog').showModal();});
    $('notesTrashList').addEventListener('click',event=>{const restore=event.target.closest('[data-trash-restore]'),remove=event.target.closest('[data-trash-delete]');if(restore)restoreTrashNote(restore.dataset.trashRestore);if(remove)permanentlyDelete(remove.dataset.trashDelete);});
    $('notesEmptyTrash').addEventListener('click',emptyTrash);$('notesTrashClose').addEventListener('click',()=>$('notesTrashDialog').close());
    $('notesImportCancel').addEventListener('click',()=>{$('notesImportDialog').close();pendingImport=null;});$('notesImportMerge').addEventListener('click',()=>applyImport('merge'));$('notesImportReplace').addEventListener('click',()=>applyImport('replace'));
    $('notesPasswordCancel').addEventListener('click',()=>{$('notesPasswordDialog').close();if(passwordMode==='decrypt')pendingImport=null;});$('notesPasswordSubmit').addEventListener('click',submitPassword);
    $('notesPasswordDialog').addEventListener('close',()=>{$('notesPassword').value='';$('notesPasswordRepeat').value='';$('notesPasswordError').textContent='';});
    $('notesBackupNow').addEventListener('click',exportJson);$('notesBackupLater').addEventListener('click',dismissReminder);$('notesUndoImport').addEventListener('click',undoImport);
    ['noteTitle','noteTags','noteLocation','notePinned','noteBody'].forEach(id=>$(id).addEventListener('input',()=>{setDirty(true);scheduleAutosave();if(id==='noteTitle')$('editorHeading').textContent=$('noteTitle').value.trim()||t('newTitle');}));
    document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(current())commit();}});
    window.addEventListener('beforeunload',()=>{if(dirty)commit({silent:true});});window.addEventListener('cyberdeckLanguageChanged',applyLanguage);
  }

  function boot(){
    state=loadState();bind();
    if(!(window.crypto&&crypto.subtle)){
      const encrypted=$('exportEncrypted');
      if(encrypted){encrypted.disabled=true;encrypted.title='Web Crypto is unavailable in this browser';}
    }
    applyLanguage();const first=filteredNotes()[0];if(first)showNote(first);else clearEditor();renderTrash();updateBackupReminder();updateUndoImportButton();
  }

  window.CyberdeckNotesV3Test={sanitizeState,cleanNote,noteSignature,analyzeImport,constants:{MAX_NOTES,MAX_TRASH,SCHEMA_VERSION,FORMAT,ENCRYPTED_FORMAT}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
