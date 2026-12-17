// Run with Node and Playwright installed. No live services, user data or network requests.
'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../web');
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
 try{
 const context=await browser.newContext({hasTouch:true,locale:'en-GB'});
 const p=await context.newPage(),errors=[],writes=[];
 p.setDefaultTimeout(4500);
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.slice(0,200))});
 let job;
 await context.route('**/*',async r=>{
  const u=new URL(r.request().url()),a=u.pathname,f=path.resolve(root,'.'+a+(a.endsWith('/')?'index.html':''));
  if(u.hostname!=='127.0.0.1')return r.abort();
  if(a==='/bothy/look.js')return r.fulfill({contentType:'application/javascript',body:'window.BOTHY_DEVICE_LOOK={design:"classic",theme:"stone"};'});
  if(f.startsWith(root+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile())return r.fulfill({path:f});
  if(a.endsWith('.js')||r.request().resourceType==='script')return r.fulfill({contentType:'application/javascript',body:'/* offline */'});
  let result={ok:true,authenticated:true,configured:true,local_client:true,csrf_token:'test',items:[],games:[],systems:{},bios:{},controllers:[],engines:{},services:{},checked:true,reachable:false};
  if(a.endsWith('/update/check'))Object.assign(result,{status:'available',current:'0.1.21-dev',tag:'v0.1.21',digest:'test'});
  if(a.endsWith('/update'))Object.assign(result,{job,current:'0.1.21-dev'});
  if(a==='/api/ups/status.json')Object.assign(result,{timestamp_epoch:Date.now()/1000,battery:{estimated_percent:100},charger_present:true});
  if(a==='/api/status')Object.assign(result,{temp_display:'56.8°C',temp_c:56.8,mesh:{texts:[1700000000]},health:{issues:[]},backup:{verified:true,latest_name:'fixture'}});
  if(a==='/api/library/downloads')result.job={id:'test',title:'Test book',state:writes.some(w=>w.pause)?'paused':'downloading',downloaded:40,size:100};
  if(a.endsWith('/library/pause'))writes.push({pause:true});
  if(a==='/api/media/status')Object.assign(result,{scan:{running:true,phase:'indexing',seen:123},cache:{artwork_bytes:1024}});
  if(a.endsWith('/media/trash'))result.items=[{id:'one',relpath:'movies/'+'filename'.repeat(20),size:45678,created:1700000000}];
  if(a.endsWith('/action')){
    const data=r.request().postDataJSON();writes.push(data);
    result.details={count:0,previous:'0.1.20',edits:[],id:'a'};
    if(data.action==='energy-history')result.details={samples:Array.from({length:60},(_,i)=>({at:Date.now()/1000-i*300,percent:50+i/2,watts:6,charging:i<5}))};
    if(data.action==='service-metrics')result.details={services:[{name:'Media',memory:2345678,cpu:12,unit:'bothy-media-api.service'}]};
    if(data.action==='storage-analysis')result.details={total:10000,free:4000,folders:[{name:'bothy-transfer',size:1024,count:2}],checked:2,skipped:0,reclaimable:512,duplicates:[{paths:['media/'+ 'x'.repeat(138),'media/example'],size:512,count:2}]};
    if(data.action==='task-weights')result.details={levels:{media:'normal',maps:'normal',video:'normal',library:'low'}};
    if(data.action==='task-priority')result.details={levels:{[data.task]:data.level}};
    if(data.action==='software-preview')job={id:'a',phase:'previewed',digest:'test',tag:'v0.1.21',files:['~ web/index.html'],count:1};
  }
  if(u.searchParams.has('quick'))Object.assign(result,{volume:40,mode:'balanced',radios:{wifi:{present:true,blocked:false},bluetooth:{present:true,blocked:true}},adaptive:false,ups:true});
  return r.fulfill({json:result});
 });
 let count=0;
 const open=async site=>{
   await p.goto('http://127.0.0.1/'+site,{waitUntil:'domcontentloaded'});
   await p.waitForTimeout(600);
 };
 const click=async s=>p.locator(s).first().click();
 async function themes(selector){
   await p.waitForSelector(selector,{state:'visible'});
   const outcomes=await p.evaluate(async selector=>{
     const node=document.querySelector(selector), problems=[];
     const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
     let n=0;
     for(const design of BothyLook.designs())for(const theme of BothyLook.themes(design)){
       BothyLook.preview({design,theme,motion:'off'});await tick();await document.fonts.ready;await tick();n++;
       const box=node.getBoundingClientRect();
       const fail=reason=>problems.push([design,theme,selector,reason]);
       if(box.width===0||box.height===0||box.left< -2||box.right>innerWidth+2)fail('bounds');
       if(node.scrollWidth>node.clientWidth+2)fail('overflow');
       if(selector==='.deck-home-bar')for(const button of node.querySelectorAll('button')){
         const b=button.getBoundingClientRect();
         if(!button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))fail('blocked '+button.textContent);
       }
       if(node.matches('dialog')){
         const button=node.querySelector('.bothy-popup-x');
         if(node.querySelectorAll('.bothy-popup-x').length!==1){fail('X');continue}
         const b=button.getBoundingClientRect();
         if(b.width!==44||b.height!==44||Math.abs(box.right-b.right-17)>2||Math.abs(b.top-box.top-17)>2||document.elementFromPoint(b.x+22,b.y+22)?.closest('button')!==button)fail('close target');
         if(box.bottom>innerHeight+1||box.top < -1)fail('vertical clipping');
         const list=node.querySelector('.deck-list');
         if(list.scrollWidth>list.clientWidth+2||list.clientHeight<45)fail('content overflow');
       }
       if(node.id==='dkBell'){
         if(!node.contains(document.elementFromPoint(box.x+22,box.y+22)))fail('blocked bell');
         for(const b of document.querySelectorAll('#cf-header a,#cf-header .cf-status,#cd-ups-v3-button')){
           const r=b.getBoundingClientRect();
           if(r.width&&r.height&&Math.min(r.right,box.right)-Math.max(r.left,box.left)>2&&Math.min(r.bottom,box.bottom)-Math.max(r.top,box.top)>2)fail('overlap '+b.className);
         }
       }
       if(node.id==='deckActivity'){
         for(const b of node.querySelectorAll('.ac-nav button,.ac-row button,.ac-controls button')){
           const bb=b.getBoundingClientRect();
           if(bb.left<box.left||bb.right>box.right||bb.height<43||b.scrollWidth>b.clientWidth+2)fail('control '+b.textContent);
           if(b.dataset.activityTab && !b.contains(document.elementFromPoint(bb.x+bb.width/2,bb.y+bb.height/2)))fail('blocked '+b.textContent);
         }
       }
       if(node.id==='bodyFigures'&&(node.querySelectorAll('.bm-ink').length!==2||node.querySelectorAll('[data-region]').length!==11))fail('anatomy');
     }
     return {n,problems};
   },selector);
   console.log(selector,outcomes.n,JSON.stringify(outcomes.problems.slice(0,8)));
   errors.push(...outcomes.problems);count+=outcomes.n;
 }
 for(const [width,height,lang] of [[1280,800,'en'],[390,780,'de'],[800,480,'en']]){
  await p.setViewportSize({width,height});
  await p.goto('http://127.0.0.1/');await p.evaluate(lang=>{localStorage.clear();localStorage.setItem('bothy.lang',lang)},lang);
  await open('');
  await themes('.deck-home-bar');
  await themes('#dkBell');
  await click('[data-dk=controls]');await themes('#deckTools');
  for(const name of ['energy','resources','trash','modes','tests','reading','display']){
    await click('#deckTools [data-dk='+name+']');
    if(name==='energy')await p.waitForSelector('#deckTools canvas');
    if(name==='resources')await p.waitForSelector('#deckTools .dk-value');
    if(name==='trash')await p.waitForSelector('#deckTools [data-dk=restore]');
    if(name==='modes')await p.locator('#deckTools select').first().selectOption('night');
    await themes('#deckTools');
    if(name==='tests'){
      await click('[data-dk=touch]');await p.keyboard.press('v');
      assert((await p.locator('#deckTools').innerText()).includes('KeyV'));
      await click('[data-dk=colors]');
      for(let i=0;i<5;i++)await click('[data-dk=color-test]');
    }
    await click('#deckTools [data-dk=back]');
  }
  await click('#deckTools .bothy-popup-x');
  await p.locator('a[data-home-id=medical]').click({button:'right'});
  await themes('#deckMenu');
  await click('#deckMenu .bothy-popup-x');
  await p.evaluate(()=>scrollTo(0,0));
  await click('#dkBell');await click('#deckActivity .bothy-popup-x');
  await p.keyboard.press('Alt+d');await click('#deckTools [data-dk=modes]');
  for(const id of ['night','emergency','saver','entertainment','expedition','everyday']){
    await p.locator('#deckTools select').first().selectOption(id);
    await click('#deckTools [data-dk=apply-mode]');
    assert.equal(await p.locator('html').getAttribute('data-deck-mode'),id);
  }
  await click('#deckTools .bothy-popup-x');

  await click('#deckArrange');await themes('#deckLayout');
  await click('[data-move=down]');await click('[data-move=pin]');await click('#deckLayout .deck-row:nth-child(3) [data-move=visible]');
  await click('#deckLayout [data-save]');await p.reload();await p.waitForTimeout(500);
  assert.equal(await p.locator('.deck-pinned').count(),1);
  assert.equal(await p.locator('.deck-hidden').count(),1);
  assert(await p.locator('.deck-hidden').isHidden());
  await click('#deckArrange');await click('#deckLayout [data-reset]');await click('#deckLayout [data-save]');
  assert.equal(await p.locator('.deck-hidden,.deck-pinned').count(),0);
  await click('[data-quick-settings]');await p.waitForSelector('#deckQuick select');await themes('#deckQuick');
  await p.locator('#deckQuick select').selectOption('cool');
  await p.waitForFunction(()=>!document.querySelector('#deckQuick .deck-list').inert);
  await click('#deckQuick .deck-row:last-of-type button');
  await p.waitForFunction(()=>!document.querySelector('#deckQuick .deck-list').inert);
  await click('#deckQuick [data-activity-open]');
  await p.waitForSelector('#deckActivity .ac-new');
  await themes('#deckActivity');
  await click('[data-act=read]');assert.equal(await p.locator('.ac-new').count(),0);
  await p.evaluate(()=>{BothyActivity.visit('/knowledge/#/guide/water/test','Water');BothyActivity.visit('/vault/#secret','Secret')});
  await click('[data-activity-tab=recent]');await themes('#deckActivity');
  assert.equal(await p.locator('#deckActivity a[href*=vault]').count(),0);
  await click('[data-act=star]');await click('[data-act=clear-history]');
  await click('[data-activity-tab=favorites]');await themes('#deckActivity');
  assert.equal(await p.locator('#deckActivity a').first().getAttribute('href'),'/knowledge/#/guide/water/test');
  await click('[data-activity-tab=storage]');await themes('#deckActivity');await click('[data-act=duplicates]');
  await p.waitForSelector('#deckActivity progress');await themes('#deckActivity');
  await click('[data-activity-tab=tasks]');await p.waitForSelector('[data-act=priority]');await themes('#deckActivity');
  if(width===1280){
    await click('#deckActivity .ac-row:has(a[href="/kiwix/"]) button');
    await p.waitForSelector('#deckActivity .ac-row:has-text("Resume")');
  }
  await click('[data-act=priority]');await p.waitForSelector('#deckActivity select');await themes('#deckActivity');
  await p.locator('#deckActivity select').first().selectOption('high');
  await p.waitForFunction(()=>document.querySelector('#deckActivity select').value==='high');
  await click('#deckActivity .bothy-popup-x');
  await click('.deck-home-bar [data-activity-open]');await click('[data-activity-tab=favorites]');
  await click('[data-act=star]');assert.equal(await p.locator('#deckActivity a').count(),0);
  await click('#deckActivity .bothy-popup-x');
  await open('medical/');await click('#medical-tab-body');await themes('#bodyFigures');
  await p.locator('#bodyFigures [data-region=chest]').focus();await p.keyboard.press('Enter');
  assert.equal(await p.locator('#bodyFigures [data-region=chest]').getAttribute('aria-pressed'),'true');
  await open('gaming/#setup');await click('#deckTestInputs');await themes('#deckInput');
  await p.evaluate(()=>Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{id:'Test controller',buttons:[{pressed:true}],axes:[0.5,-1]}]}));
  await p.waitForFunction(()=>document.querySelector('#deckInput pre')?.textContent.includes('0.50'));
  await p.keyboard.press('z');assert.equal(await p.locator('#deckInput [data-key]').innerText(),'KeyZ');
  await p.keyboard.press('Escape');await p.waitForSelector('#deckInput',{state:'detached'});
  await open('settings/#updates');await click('[data-settings-category-target=updates]');await click('#deckVerify');
  await p.waitForSelector('#deckRollback');await themes('.deck-diagnostics');
  await click('#bothyUpdateCheck');await click('#bothyUpdateInstall');
  await p.waitForFunction(()=>document.querySelector('.deck-diagnostics pre')?.textContent.includes('web/index.html'));
 }
 await p.setViewportSize({width:1280,height:800});
 await open('knowledge/#/section/water/finding');
 const grow=()=>p.evaluate(()=>{document.querySelector('#khContent').style.minHeight='3700px'});
 await p.waitForSelector('.dk-reader');await grow();
 await p.locator('#khContentScroll').evaluate(n=>n.scrollTop=800);
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bothy.deck.progress'))?.[0]?.fraction>0.1);
 await click('.dk-reader');
 p.once('dialog',d=>d.accept('Water'));
 await click('[data-dk=bookmark]');
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bothy.deck.bookmarks'))?.[0]?.fraction>0.1);
 await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('.dk-reader');
 await p.waitForTimeout(500);await grow();
 await p.waitForFunction(()=>Math.abs(document.querySelector('#khContentScroll').scrollTop-800)<12);
 assert(writes.some(x=>x.action==='adaptive' && x.enabled));
 assert(writes.some(x=>x.action==='profile'&&x.mode==='cool'));
 assert(!writes.some(x=>x.action==='software-update'));
 assert.deepEqual(errors,[]);
 console.log(count,'theme checks passed');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
