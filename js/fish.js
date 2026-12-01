/* Three independent fish agents with bounded motion, turn easing and fin animations. */
(function(){
 'use strict';if(!window.AFRAME)return;
 const THREE=AFRAME.THREE;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 AFRAME.registerComponent('fish-swim',{
  schema:{species:{type:'string'},speed:{type:'number',default:.15}},
  init(){
    this.pos=this.el.object3D.position.clone();
    const seed={clown:1.2,tang:4.0,angel:2.8}[this.data.species]||0;
    this.phase=seed;this.dir=new THREE.Vector3(Math.sin(seed),.10,Math.cos(seed)).normalize();
    this.swimTime=seed*3;this.selected=false;this.tail=null;
    this.turnRate=this.data.species==='tang'?1.5:.9;
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.228,.009,5,42),new THREE.MeshBasicMaterial({color:'#80fff0',transparent:true,opacity:.88,depthTest:false}));
    ring.rotation.x=Math.PI/2;ring.position.y=-.026;ring.visible=false;this.el.object3D.add(ring);this.highlightRing=ring;
    this.el.addEventListener('model-loaded',()=>{
      const model=this.el.getObject3D('mesh');
      if(!model)return;
      model.traverse(child=>{
        if(child.name==='Tail')this.tail=child;
        if(child.name==='FinL')this.finL=child;
        if(child.name==='FinR')this.finR=child;
      });
    });
  },
  setSelected(yes){this.selected=!!yes;this.highlightRing.visible=this.selected;},
  tick(time,dtMs){
    if(document.body.dataset.mode==='ar' && !window.AquaRuntime?.tracked)return;
    const dt=Math.min(.055,dtMs/1000);if(dt<=0)return;
    this.swimTime+=dt;
    const period=this.swimTime;
    const w=this.dir.clone();
    // Gentle independent wandering, without teleportation.
    const noise=new THREE.Vector3(
      Math.sin(period*.87+this.phase),
      .22*Math.sin(period*.56+this.phase),
      Math.sin(period*.66+this.phase*2.1)
    ).multiplyScalar(.34);
    w.addScaledVector(noise,dt);
    const p=this.pos;
    // Steer before hitting tank glass. Hard limits protect against long frames.
    if(p.x>.44)w.x-=dt*2.0;if(p.x<-.44)w.x+=dt*2.0;
    if(p.z>.255)w.z-=dt*2.0;if(p.z<-.255)w.z+=dt*2.0;
    if(p.y>.45)w.y-=dt*1.3;if(p.y<.19)w.y+=dt*1.3;
    const food=window.AquariumFood?.getClosest(p);
    if(food){
      const to=food.mesh.position.clone().sub(p);
      const dist=to.length();
      if(dist<.073)window.AquariumFood.consume(food);
      else {to.normalize();w.lerp(to,clamp(dt*2.6,0,.22));}
    }
    w.normalize();
    this.dir.lerp(w,clamp(dt*this.turnRate,0,.11)).normalize();
    p.addScaledVector(this.dir,dt*(food?this.data.speed*1.6:this.data.speed));
    p.x=clamp(p.x,-.515,.515);p.y=clamp(p.y,.155,.47);p.z=clamp(p.z,-.295,.295);
    this.el.object3D.position.copy(p);
    // Fish assets face -Z. Heading follows horizontal velocity; no instant yaw jumps.
    if(Math.abs(this.dir.x)+Math.abs(this.dir.z)>.08){
      const yaw=Math.atan2(-this.dir.x,-this.dir.z);
      const quat=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
      this.el.object3D.quaternion.slerp(quat,clamp(dt*3.8,0,.2));
    }
    if(this.tail)this.tail.rotation.y=Math.sin(period*9+this.phase)*.28;
    if(this.finL)this.finL.rotation.z=Math.sin(period*7+this.phase)*.17;
    if(this.finR)this.finR.rotation.z=-Math.sin(period*7+this.phase)*.17;
    this.highlightRing.rotation.z+=dt*.16;
  }
 });
})();
