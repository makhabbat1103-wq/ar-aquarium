/* AR Aquarium app controller: mobile-first Kazakh interface + image-tracking state. */
(function(){
 'use strict';
 const byId=(id)=>document.getElementById(id);
 const mode=document.body.dataset.mode||'demo';
 const runtime=window.AquaRuntime={tracked:mode==='demo',theme:'classic',light:'day',scale:1,selected:null,mode};
 const fishFacts={
   clown:{name:'Сайқымазақ балық',emoji:'🐠',description:'Қызғылт сары денесі мен ақ жолақтары арқылы оңай танылады. Анемондардың арасында өмір сүретін, шағын әрі епті балық. Біздің көріністе ол бірқалыпты қозғалады.',fact:'Сайқымазақ балықтар теңіз анемондарымен өзара пайдалы байланыста тіршілік етеді.'},
   tang:{name:'Көк хирург балығы',emoji:'🐟',description:'Денесі көк, құйрығы ашық сары, бүйірінде қара өрнек бар. Әдетте белсенді жүзеді және бағытын тез өзгерте алады.',fact:'Бұл балықтың құйрығына жақын жерінде қорғануға арналған өткір өсінділері болады.'},
   angel:{name:'Скалярия',emoji:'🐡',description:'Биік әрі бүйірінен қысыңқы денесі және ұзын жүзбеқанаттары бар. Суда баяу, әсем қалықтағандай қозғалады.',fact:'Скалярия — тұщы су балығы. Бұл аквариум үш түрді таныстыруға арналған оқу көрінісі.'}
 };
 let toastTimeout;
 function toast(s){const el=byId('toast');if(!el)return;el.textContent=s;el.classList.add('visible');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>el.classList.remove('visible'),2800);}
 const world=()=>byId('aquarium-root')?.components['aquarium-world'];
 const canAct=()=>{
  if(mode==='ar'&&!runtime.tracked){toast('Алдымен маркерді камераға көрсетіңіз');return false;}return true;
 };
 function changeScale(delta,reset=false){
   if(!canAct())return;
   runtime.scale=reset?1:Math.max(.7,Math.min(1.45,Math.round((runtime.scale+delta)*100)/100));
   const base=mode==='ar'?.98:1.25;
   byId('aquarium-root')?.object3D.scale.setScalar(runtime.scale*base);
   byId('scaleReadout').textContent=Math.round(runtime.scale*100)+'%';
 }
 function selectFish(species){
   if(!canAct())return;
   runtime.selected=species;
   for(const el of document.querySelectorAll('[fish-swim]'))el.components['fish-swim']?.setSelected(el.components['fish-swim'].data.species===species);
   for(const button of document.querySelectorAll('[data-fish]'))button.classList.toggle('active',button.dataset.fish===species);
   const info=fishFacts[species];
   byId('fishTitle').textContent=info.name;
   byId('fishDescription').textContent=info.description;
   byId('fishFact').textContent=info.fact;
   byId('fishBadge').textContent=info.emoji;
   byId('infoDialog').hidden=false;
 }
 function reset(){
   if(!canAct())return;
   runtime.theme='classic';runtime.light='day';
   world()?.setTheme('classic');world()?.setLight('day');
   changeScale(0,true);
   byId('themeBtn').classList.remove('is-active');byId('lightBtn').classList.remove('is-active');
   for(const b of document.querySelectorAll('[data-fish]'))b.classList.remove('active');
   for(const el of document.querySelectorAll('[fish-swim]'))el.components['fish-swim']?.setSelected(false);
   runtime.selected=null;window.AquariumFood?.clear();toast('Бастапқы баптаулар қалпына келді');
 }
 function showTracking(on){
   runtime.tracked=on;
   const status=byId('trackingStatus');const hint=byId('scanHint');
   if(status){status.innerHTML=on?'<span class="live-dot"></span> МАРКЕР ТАБЫЛДЫ':'<span class="live-dot searching"></span> Маркер ізделуде';status.classList.toggle('found',on);}
   if(hint)hint.hidden=on;
 }
 function setError(message){
   const b=byId('startBtn'),error=byId('startError');
   if(b){b.disabled=false;b.textContent='Қайта көру ↗';}
   if(error){error.hidden=false;error.textContent=message;}
   if(byId('startOverlay'))byId('startOverlay').hidden=false;
 }
 async function beginAR(){
   const b=byId('startBtn'), error=byId('startError'),overlay=byId('startOverlay');
   error.hidden=true;
   if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia){
     setError('Камера үшін HTTPS қажет. Сайтты HTTPS арқылы ашып, Safari камерасына рұқсат беріңіз.');return;
   }
   if(!window.AFRAME){setError('AR кітапханасы жүктелмеді. Интернетті тексеріп, бетті жаңартыңыз.');return;}
   b.disabled=true;b.textContent='AR іске қосылуда…';
   try {
     const scene=byId('experience');
     if(!scene?.hasLoaded){
       // Wait for A-Frame to complete its initial component setup.
       await Promise.race([new Promise(resolve=>scene.addEventListener('loaded',resolve,{once:true})),new Promise((_,reject)=>setTimeout(()=>reject(Error('load timeout')),20000))]);
     }
     const system=scene.systems['mindar-image-system'];
     if(!system)throw Error('MindAR жүйесі табылмады');
     await system.start();
     overlay.hidden=true;byId('ui').hidden=false;if(!runtime.tracked)showTracking(false);
   }catch(e){
     console.error('AR startup:',e);
     const n=e?.name||'';
     const s=(n==='NotAllowedError'||n==='PermissionDeniedError')
       ? 'Камераға рұқсат берілмеді. Safari → Сайт параметрлері → Камера → Рұқсат ету.'
       : 'AR іске қосылмады. Интернет пен камераны, HTTPS сілтемесін тексеріңіз. '+(e?.message||'');
     setError(s);
   }
 }
 function wire(){
   byId('zoomIn')?.addEventListener('click',()=>changeScale(.1));
   byId('zoomOut')?.addEventListener('click',()=>changeScale(-.1));
   byId('resetBtn')?.addEventListener('click',reset);
   byId('feedBtn')?.addEventListener('click',()=>{
     if(!canAct())return;
     const done=window.AquariumFood?.feed();
     toast(done?'Балықтар қорекке қарай жүзіп барады':'Алдыңғы қорек таусылғанша күтіңіз');
   });
   byId('themeBtn')?.addEventListener('click',()=>{
     if(!canAct())return;
     runtime.theme=runtime.theme==='classic'?'bright':'classic';
     world()?.setTheme(runtime.theme);byId('themeBtn').classList.toggle('is-active',runtime.theme==='bright');
     toast(runtime.theme==='bright'?'Жарқын маржан декорациялары':'Классикалық безендіру');
   });
   byId('lightBtn')?.addEventListener('click',()=>{
     if(!canAct())return;
     runtime.light=runtime.light==='day'?'night':'day';
     world()?.setLight(runtime.light);byId('lightBtn').classList.toggle('is-active',runtime.light==='night');
     toast(runtime.light==='night'?'Түнгі жарық режимі':'Күндізгі жарық режимі');
   });
   document.querySelectorAll('[data-fish]').forEach(b=>b.addEventListener('click',()=>selectFish(b.dataset.fish)));
   byId('closeInfo')?.addEventListener('click',()=>{byId('infoDialog').hidden=true;});
   byId('helpBtn')?.addEventListener('click',()=>{byId('helpDialog').hidden=false;});
   byId('closeHelp')?.addEventListener('click',()=>{byId('helpDialog').hidden=true;});
   for(const id of ['infoDialog','helpDialog'])byId(id)?.addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.hidden=true;});
   document.addEventListener('keydown',e=>{if(e.key==='Escape'){byId('infoDialog').hidden=true;byId('helpDialog').hidden=true;}});
   if(mode==='ar'){
     byId('startBtn')?.addEventListener('click',beginAR);
     const anchor=byId('tracked-target');
     anchor?.addEventListener('targetFound',()=>showTracking(true));
     anchor?.addEventListener('targetLost',()=>showTracking(false));
     byId('experience')?.addEventListener('arError',()=>setError('AR бақылау қатесі. Камераны тексеріп, қайта көріңіз.'));
   }
   document.querySelectorAll('a-asset-item').forEach(a=>a.addEventListener('error',()=>toast('3D модель жүктелмеді: '+a.id)));
 }
 document.addEventListener('DOMContentLoaded',wire);
})();
