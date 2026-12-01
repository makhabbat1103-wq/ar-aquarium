/* Fish food stays inside the anchor, and clears safely when tracking is interrupted. */
(function(){
 'use strict';if(!window.AFRAME)return;
 const THREE=AFRAME.THREE;
 let controller=null;
 AFRAME.registerComponent('feeding-manager',{
   init(){controller=this;this.items=[];this.group=new THREE.Group();this.el.object3D.add(this.group);this.life=0;},
   addFood(){
     if(this.items.some(f=>!f.eaten))return false;
     if(this.items.length)this.clear();
     const m=new THREE.MeshStandardMaterial({color:'#e5a952',roughness:1});
     for(let i=0;i<9;i++){
       const mesh=new THREE.Mesh(new THREE.SphereGeometry(.009,7,5),m);
       mesh.position.set(-.32+Math.random()*.62,.54+(i%3)*.03,-.26+Math.random()*.52);
       this.group.add(mesh);this.items.push({mesh,age:0,eaten:false});
     }
     this.life=0;return true;
   },
   closest(pos){let best=null,dist=Infinity;
     for(const f of this.items){if(f.eaten)continue;const d=pos.distanceToSquared(f.mesh.position);if(d<dist){dist=d;best=f;}}
     return best;
   },
   consume(f){if(!f||f.eaten)return;f.eaten=true;this.group.remove(f.mesh);f.mesh.geometry.dispose();},
   clear(){for(let f of this.items){if(!f.eaten){this.group.remove(f.mesh);f.mesh.geometry.dispose();}f.eaten=true;}this.items=[];},
   tick(t,dtms){
     if(document.body.dataset.mode==='ar' && !window.AquaRuntime?.tracked)return;
     const dt=Math.min(dtms/1000,.05);this.life+=dt;
     for(const item of this.items){if(item.eaten)continue;item.age+=dt;
       item.mesh.position.y-=.034*dt;
       item.mesh.position.x+=Math.sin(t*.001+item.mesh.position.z*10)*dt*.004;
       if(item.mesh.position.y<.065)this.consume(item);
     }
     if(this.life>18 || this.items.every(f=>f.eaten)&&this.items.length){this.clear();}
   },
   remove(){this.clear();controller=null;}
 });
 window.AquariumFood={
    feed:()=>controller?.addFood()||false,
    getClosest:p=>controller?.closest(p)||null,
    consume:f=>controller?.consume(f),
    clear:()=>controller?.clear()
 };
 document.addEventListener('DOMContentLoaded',()=>{
   const el=document.getElementById('aquarium-root');
   if(el)el.setAttribute('feeding-manager','');
 });
})();
