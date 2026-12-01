/* AR Aquarium app controller: mobile-first Kazakh interface + world-tracking state. */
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
  if(mode==='ar'&&!runtime.tracked){toast('Алдымен аквариумды орналастырыңыз');return false;}return true;
 };
 function changeScale(delta,reset=false){
   if(!canAct())return;
   runtime.scale=reset?1:Math.max(.7,Math.min(1.45,Math.round((runtime.scale+delta)*100)/100));
   const base=mode==='ar'?.45:1.25;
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
 let ready=false, normal=false, placed=false, starting=false, timer;
 function updateTracking(){
   runtime.tracked=ready&&normal&&placed;
   const status=byId('trackingStatus'),hint=byId('scanHint'),anchor=byId('tracked-target');
   const label=runtime.tracked?'AR БЕЛСЕНДІ':normal?'Бетке бағыттаңыз':'Кеңістік ізделуде';
   status.textContent=label;status.classList.toggle('found',runtime.tracked);
   hint.hidden=runtime.tracked;hint.textContent=normal?'Бетті экран ортасына келтіріп, орналастыруды басыңыз':'Телефонды баяу қозғалтыңыз, жарықты тексеріңіз';
   anchor.object3D.visible=runtime.tracked;
   byId('placeBtn').hidden=placed;byId('placeBtn').disabled=!(ready&&normal);
   byId('moveBtn').hidden=!placed;
 }
 function place(){
   if(!ready||!normal)return;
   const scene=byId('experience'),T=AFRAME.THREE,cam=scene.camera;
   if(!cam)return;
   cam.updateMatrixWorld(true);
   // Cast the central camera ray against the SLAM ground plane (Y=0).
   // If a nearby tracked feature exists, use it for tabletop placement.
   const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(0,0),cam);
   const pos=new T.Vector3();let hit=null;
   try {const hits=window.XR8.XrController.hitTest(.5,.5,['FEATURE_POINT']);
     hit=hits.find(h=>h.position&&Number.isFinite(h.position.x)&&Number.isFinite(h.position.y)&&Number.isFinite(h.position.z));
   } catch(e){console.warn('Feature hit unavailable',e);}
   if(hit)pos.set(hit.position.x,hit.position.y,hit.position.z);
   else if(!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),pos)||pos.distanceTo(ray.ray.origin)>6){toast('Камераны төмен қарай бағыттап, қайта көріңіз');return;}
   const anchor=byId('tracked-target');anchor.object3D.position.copy(pos);
   const eye=cam.getWorldPosition(new T.Vector3());anchor.object3D.rotation.set(0,Math.atan2(eye.x-pos.x,eye.z-pos.z),0);
   placed=true;updateTracking();toast('Аквариум орналастырылды');
 }
 function setError(message){
   const b=byId('startBtn'),error=byId('startError');
   if(b){b.disabled=false;b.textContent='Қайта көру ↗';}
   if(error){error.hidden=false;error.textContent=message;}
   if(byId('startOverlay'))byId('startOverlay').hidden=false;
 }
 function beginAR(){
   if(starting)return;
   const b=byId('startBtn'),scene=byId('experience');
   byId('startError').hidden=true;
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){setError('Камера үшін HTTPS қажет. Safari арқылы ашыңыз.');return;}
   if(!window.AFRAME||!window.XR8||!AFRAME.components.xrweb){setError('AR кітапханасы әлі жүктелмеді. Интернетті тексеріп, қайта көріңіз.');return;}
   if(!scene.hasLoaded){setError('3D модельдер жүктелуде. Қайта көріңіз.');return;}
   starting=true;b.disabled=true;b.textContent='AR іске қосылуда…';
   try {scene.setAttribute('xrweb','');timer=setTimeout(()=>failAR('AR іске қосылмады. Камера мен интернетті тексеріңіз.'),45000);}
   catch(e){failAR(String(e));}
 }
 function failAR(message){
   clearTimeout(timer);starting=false;ready=false;normal=false;placed=false;
   try {byId('experience').removeAttribute('xrweb');window.XR8?.stop();}catch(e){console.warn(e);}
   byId('ui').hidden=true;updateTracking();setError(message);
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
     const scene=byId('experience');
     scene.addEventListener('realityready',()=>{clearTimeout(timer);ready=true;starting=false;byId('startOverlay').hidden=true;byId('ui').hidden=false;updateTracking();});
     scene.addEventListener('xrtrackingstatus',e=>{normal=e.detail?.status==='NORMAL';updateTracking();});
     scene.addEventListener('realityerror',()=>failAR('Камера немесе AR жүйесі іске қосылмады. Safari рұқсаттарын тексеріңіз.'));
     byId('placeBtn').addEventListener('click',place);
     byId('moveBtn').addEventListener('click',()=>{placed=false;updateTracking();});
     window.addEventListener('pagehide',()=>{try{window.XR8?.stop();}catch(e){}});

   }
   document.querySelectorAll('a-asset-item').forEach(a=>a.addEventListener('error',()=>toast('3D модель жүктелмеді: '+a.id)));
 }
 document.addEventListener('DOMContentLoaded',wire);
})();
