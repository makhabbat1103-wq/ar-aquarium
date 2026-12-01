/* Aquarium scene and decor. Three.js is provided by A-Frame; no backend needed. */
(function () {
  'use strict';
  if (!window.AFRAME) return;
  const THREE = AFRAME.THREE;
  const srand = (i, salt=0) => ((Math.sin(i*127.13 + salt*91.21)*43758.5453)%1+1)%1;
  const mat = (color, roughness=.78) => new THREE.MeshStandardMaterial({color,roughness,metalness:.05});
  const green = [mat('#188b80'),mat('#2cb79c'),mat('#63d5a1')];
  const coralMats = ['#eb719c','#ff9e71','#ae7ffa','#ffc17b'].map(c=>mat(c,.54));
  const stemGeo = new THREE.CylinderGeometry(.006,.013,1,6);
  const leafGeo = new THREE.SphereGeometry(1,7,5);
  const sphereGeo = new THREE.SphereGeometry(1,9,7);

  function pipe(parent, a, b, radius, material) {
    const delta=new THREE.Vector3().subVectors(b,a);
    const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,delta.length(),7),material);
    mesh.position.copy(a).addScaledVector(delta,.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize());
    parent.add(mesh);return mesh;
  }
  function plant(group, x,z,h, n, idx, palette) {
    const base=new THREE.Vector3(x,.035,z);
    for(let j=0;j<n;j++) {
      const lean=(j-(n-1)/2)*.041;
      const end=new THREE.Vector3(x+lean,.035+h*(.75+.16*srand(idx,j)),z+(.035*srand(j,idx)));
      pipe(group,base,end,.0045,palette[(idx+j)%palette.length]);
      for(let k=1;k<4;k++) {
        const s=k/4;
        const g=new THREE.Mesh(leafGeo,palette[(idx+k+j)%palette.length]);
        g.scale.set(.019,.007,.047);
        g.position.copy(base).lerp(end,s);
        g.rotation.set(.1,Math.PI*(k+j)/3,.3*(k%2?1:-1));
        group.add(g);
      }
    }
  }
  function coral(group,x,z,idx){
    const base=new THREE.Vector3(x,.035,z),material=coralMats[idx%coralMats.length];
    pipe(group,base,new THREE.Vector3(x,.14,z),.019,material);
    for(let k=0;k<4;k++) {
      const ang=2*Math.PI*k/4;
      const from=new THREE.Vector3(x,.09,z);
      const to=new THREE.Vector3(x+Math.cos(ang)*.045,.2-.028*(k%2),z+Math.sin(ang)*.045);
      pipe(group,from,to,.011,material);
      pipe(group,to,to.clone().add(new THREE.Vector3(Math.cos(ang)*.018,.055,Math.sin(ang)*.018)),.007,material);
    }
  }
  AFRAME.registerComponent('aquarium-world', {
    init() {
      this.state={theme:'classic',light:'day'};
      this.decorClassic=new THREE.Group();this.decorBright=new THREE.Group();
      this.wallGroup=new THREE.Group();this.bubbles=[];
      this.el.object3D.add(this.wallGroup,this.decorClassic,this.decorBright);
      const glass=new THREE.MeshPhysicalMaterial({color:'#6fd4f0',transparent:true,opacity:.085,roughness:.12,metalness:0,depthWrite:false,side:THREE.DoubleSide});
      const edge=new THREE.MeshStandardMaterial({color:'#7bdbe9',roughness:.32,metalness:.24,transparent:true,opacity:.63});
      // Glass front/back/sides in true 3D, with subtle structural edges.
      for(let s of [-1,1]) {
        const front=new THREE.Mesh(new THREE.PlaneGeometry(1.28,.62),glass);
        front.position.set(0,.31,s*.42);this.wallGroup.add(front);
        const side=new THREE.Mesh(new THREE.PlaneGeometry(.84,.62),glass);
        side.rotation.y=Math.PI/2;side.position.set(s*.64,.31,0);this.wallGroup.add(side);
        for(let z of [-.42,.42]) pipe(this.wallGroup,new THREE.Vector3(s*.64,0,z),new THREE.Vector3(s*.64,.62,z),.008,edge);
        for(let y of [0,.62]) {
          pipe(this.wallGroup,new THREE.Vector3(-.64,y,s*.42),new THREE.Vector3(.64,y,s*.42),.008,edge);
          pipe(this.wallGroup,new THREE.Vector3(s*.64,y,-.42),new THREE.Vector3(s*.64,y,.42),.008,edge);
        }
      }
      for(let i=0;i<10;i++) {
        const x=-.52+(i%5)*.26, z=-.31+Math.floor(i/5)*.61;
        plant(this.decorClassic,x,z,.13+.12*srand(i),2+i%2,i,green);
      }
      for(let i=0;i<8;i++) {
        const x=-.51+(i%4)*.31,z=-.32+Math.floor(i/4)*.58;
        plant(this.decorBright,x,z,.18+.12*srand(i,2),3,i+20,green);
      }
      [[-.46,-.25],[.45,.24],[-.19,.17],[.15,-.2],[.39,-.24]].forEach(([x,z],i)=>coral(this.decorBright,x,z,i));
      this.decorBright.visible=false;
      const bubbleMat=new THREE.MeshBasicMaterial({color:'#b2edf9',transparent:true,opacity:.62,depthWrite:false});
      for(let i=0;i<12;i++) {
        const m=new THREE.Mesh(sphereGeo,bubbleMat);
        const r=.004+.004*srand(i,11);m.scale.setScalar(r);
        m.position.set(-.44+.9*srand(i,2),.02+.58*srand(i,4),-.29+.54*srand(i,5));
        this.wallGroup.add(m);this.bubbles.push({mesh:m,shift:srand(i,3),speed:.06+.045*srand(i,5),x:m.position.x,z:m.position.z});
      }
      this.lightEl=document.getElementById('tank-light');
      this.setLight('day');
    },
    setTheme(name) {
      this.state.theme=name;
      this.decorClassic.visible=name==='classic';this.decorBright.visible=name==='bright';
    },
    setLight(name) {
      this.state.light=name;
      const p=this.lightEl;
      if(p) {
        p.setAttribute('light','intensity',name==='night'?.54:1.15);
        p.setAttribute('light','color',name==='night'?'#5878dc':'#91e4fc');
      }
      const glass=this.wallGroup.children.find(m=>m.isMesh&&m.geometry.type==='PlaneGeometry');
      if(glass) glass.material.color.set(name==='night'?'#385cc3':'#6fd4f0');
      this.wallGroup.traverse(obj=>{
        if(obj.isMesh&&obj.geometry.type==='PlaneGeometry')obj.material.color.set(name==='night'?'#385cc3':'#6fd4f0');
      });
    },
    tick(time,delta) {
      if (document.body.dataset.mode==='ar' && !window.AquaRuntime?.tracked) return;
      const dt=Math.min(delta/1000,.05);
      for (const b of this.bubbles){
        b.mesh.position.y+=b.speed*dt;
        b.mesh.position.x=b.x+Math.sin(time*.0008+b.shift*5)*.011;
        if(b.mesh.position.y>.58)b.mesh.position.y=.032;
      }
    }
  });

  AFRAME.registerComponent('orbit-lite',{
    init() {
      const obj=this.el.object3D;
      this.yaw=.57;this.pitch=.23;this.dist=2.2;
      this.start=null;
      this.onDown=e=>{if(e.target.closest?.('.overlay-ui'))return;this.start={x:e.clientX,y:e.clientY,yaw:this.yaw,pitch:this.pitch};};
      this.onMove=e=>{if(!this.start)return;this.yaw=this.start.yaw+(e.clientX-this.start.x)*.007;this.pitch=Math.max(-.25,Math.min(1.15,this.start.pitch+(e.clientY-this.start.y)*.006));};
      this.onUp=()=>{this.start=null;};
      this.onWheel=e=>{this.dist=Math.max(1.4,Math.min(3.8,this.dist+Math.sign(e.deltaY)*.14));e.preventDefault();};
      const canvas=this.el.sceneEl.canvas;
      const bind=()=>{
        const el=this.el.sceneEl.canvas;if(!el)return;
        el.addEventListener('pointerdown',this.onDown);window.addEventListener('pointermove',this.onMove);
        window.addEventListener('pointerup',this.onUp);el.addEventListener('wheel',this.onWheel,{passive:false});
        this.canvas=el;
      };
      if(canvas)bind();else this.el.sceneEl.addEventListener('render-target-loaded',bind,{once:true});
      obj.position.set(0,.65,2.2);
    },
    tick(){
      const o=this.el.object3D,t=new THREE.Vector3(0,.10,0);
      o.position.set(Math.sin(this.yaw)*Math.cos(this.pitch)*this.dist,t.y+Math.sin(this.pitch)*this.dist,Math.cos(this.yaw)*Math.cos(this.pitch)*this.dist);
      o.lookAt(t);
      // Object3D faces +Z; the child camera looks along -Z.
      o.rotateY(Math.PI);
    },
    remove(){if(this.canvas){this.canvas.removeEventListener('pointerdown',this.onDown);this.canvas.removeEventListener('wheel',this.onWheel);}window.removeEventListener('pointermove',this.onMove);window.removeEventListener('pointerup',this.onUp);}
  });
})();
