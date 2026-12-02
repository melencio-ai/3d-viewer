import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const presets = {
  studio: { hemi: 1.45, key: 2.6, fill: 0.8, rim: 0.55, env: 0.9, tint: 0xffffff, sky: 0xe4f0ff, ground: 0x8a8580 },
  day: { hemi: 1.35, key: 2.8, fill: 0.65, rim: 0.25, env: 0.85, tint: 0xfff3dc, sky: 0xeaf5ff, ground: 0x9e9586 },
  night: { hemi: 0.45, key: 2.15, fill: 0.4, rim: 0.2, env: 0.35, tint: 0xffd8a3, sky: 0x91a8d0, ground: 0x52443a }
};

function paintWindow(canvas, night) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, night ? '#152744' : '#82b9e2');
  sky.addColorStop(0.64, night ? '#47617c' : '#e1edf1');
  sky.addColorStop(1, night ? '#3f4f52' : '#b8c8b3');
  ctx.fillStyle = sky; ctx.fillRect(0,0,w,h);
  if (!night) {
    ctx.fillStyle = '#ffffff80';
    for (const [x,y,s] of [[110,115,1],[420,85,.8],[690,160,1.2]]) {
      ctx.beginPath(); ctx.ellipse(x,y,90*s,17*s,0,0,Math.PI*2);ctx.fill();
      ctx.beginPath(); ctx.ellipse(x+34*s,y-14*s,37*s,24*s,0,0,Math.PI*2);ctx.fill();
    }
  } else {
    ctx.fillStyle = '#eef0dc'; ctx.beginPath();ctx.arc(w*.77,h*.19,24,0,Math.PI*2);ctx.fill();
  }
  for (let layer=0;layer<3;layer++) {
    ctx.fillStyle = (night ? ['#324758','#2e4546','#20372f'] : ['#a3b9b1','#7f9b86','#557d60'])[layer];
    ctx.beginPath();ctx.moveTo(0,h);
    for(let x=0;x<=w;x+=8) {
      const y=h*(.57+layer*.13)+Math.sin(x*.013+layer*2)*25+Math.sin(x*.031+layer)*9;
      ctx.lineTo(x,y);
    }
    ctx.lineTo(w,h);ctx.closePath();ctx.fill();
  }
  let seed=72;
  const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<29;i++) {
    const x=rand()*w, bottom=h*(.9+rand()*.12), size=24+rand()*58;
    ctx.fillStyle=night?'#273a32':'#4d6950';ctx.fillRect(x-2,bottom-size*.85,4,size*.85);
    ctx.fillStyle=night?'#293f36':['#527e57','#5e8d5d','#749d68'][i%3];
    for(let j=0;j<4;j++){
      ctx.beginPath();ctx.ellipse(x+(rand()-.5)*size*.65,bottom-size*.78+(rand()-.5)*size*.35,size*.27,size*.3,0,0,Math.PI*2);ctx.fill();
    }
  }
}

export class StudioLighting {
  constructor(scene, renderer) {
    this.scene=scene;this.renderer=renderer;this.room=false;this.preset='studio';this.mode='solid';
    this.hemi=new THREE.HemisphereLight(0xe4f0ff,0x8a8580,1.45);
    this.key=new THREE.DirectionalLight(0xffffff,2.6);
    this.fill=new THREE.DirectionalLight(0xc9dfff,.8);
    this.rim=new THREE.DirectionalLight(0xffecd4,.55);
    this.fill.position.set(3,2,4);this.rim.position.set(2,4,-3);
    scene.add(this.hemi,this.key,this.key.target,this.fill,this.rim);
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    this.key.castShadow=true;
    this.key.shadow.mapSize.set(Math.min(2048,renderer.capabilities.maxTextureSize),Math.min(2048,renderer.capabilities.maxTextureSize));
    Object.assign(this.key.shadow.camera,{left:-1.7,right:1.7,top:1.7,bottom:-1.7,near:.01,far:15});
    this.key.shadow.camera.updateProjectionMatrix();
    this.key.shadow.bias=-.00015;this.key.shadow.normalBias=.0035;this.key.shadow.radius=3;
    try {
      const pmrem=new THREE.PMREMGenerator(renderer), room=new RoomEnvironment();
      this.environment=pmrem.fromScene(room,.045);
      scene.environment=this.environment.texture;
      room.dispose?.();pmrem.dispose();
    } catch (error) { console.warn('Environment reflections unavailable:',error); }
    this.ground=new THREE.Mesh(new THREE.PlaneGeometry(12,12),new THREE.ShadowMaterial({opacity:.22,depthWrite:false}));
    this.ground.rotation.x=-Math.PI/2;this.ground.receiveShadow=true;this.ground.visible=false;
    scene.add(this.ground);
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=512;
    this.windowCanvas=canvas;
    this.windowTexture=new THREE.CanvasTexture(canvas);this.windowTexture.colorSpace=THREE.SRGBColorSpace;
    this.windowView=new THREE.Mesh(new THREE.PlaneGeometry(1.43,1.04),new THREE.MeshBasicMaterial({map:this.windowTexture,toneMapped:false}));
    this.windowView.rotation.y=Math.PI/2;this.windowView.visible=false;scene.add(this.windowView);
    this.configure(null,false,0);
  }

  configure(wrapper, room, floorY) {
    this.wrapper=wrapper;this.room=Boolean(room && wrapper);
    this.ground.position.y=floorY-.001;
    if (this.room) {
      wrapper.updateMatrixWorld(true);
      const world=(x,y,z)=>wrapper.localToWorld(new THREE.Vector3(x,y,z));
      this.windowView.position.copy(world(-1.97,1.705,0));
      this.windowView.scale.setScalar(wrapper.scale.x);
      this.key.target.position.copy(world(-.25,.7,-.8));
      this.fill.position.copy(world(1.5,2.3,1.5));
      this.rim.position.copy(world(.8,2.45,-1.8));
    } else {
      this.key.target.position.set(0,0,0);
      this.fill.position.set(3,2,4);this.rim.position.set(2,4,-3);
    }
    if(wrapper) {
      wrapper.updateMatrixWorld(true);
      const bounds=new THREE.Box3(), extent=new THREE.Vector3();
      wrapper.traverse(child=>{
        if(!child.isMesh||!child.geometry)return;
        const mats=Array.isArray(child.material)?child.material:[child.material];
        const opaque=mats.every(m=>m && !m.transparent && m.opacity>=.99);
        const excluded=/painted plaster|wall pier|window header|sill wall|skirting|floor slab|oak plank|ceiling|glass pane/i.test(child.name);
        child.geometry.computeBoundingBox();
        bounds.copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld).getSize(extent);
        // Avoid thousands of tiny screws, threads and electronic components in the shadow pass.
        child.castShadow=opaque&&!excluded&&Math.max(extent.x,extent.y,extent.z)>.045;
        child.receiveShadow=opaque;
      });
    }
    this.apply();
  }

  apply(options={}) {
    Object.assign(this,options);
    const p=presets[this.preset]||presets.studio, factor=this.intensity??1;
    this.hemi.color.set(p.sky);this.hemi.groundColor.set(p.ground);this.hemi.intensity=p.hemi*factor;
    this.key.color.set(p.tint);this.key.intensity=p.key*factor;
    this.fill.intensity=p.fill*factor;this.rim.intensity=p.rim*factor;
    this.scene.environmentIntensity=(this.reflections===false?0:p.env)*factor;
    this.renderer.toneMappingExposure=this.exposure??1;
    this.key.position.copy(this.room
      ? this.wrapper.localToWorld(this.preset==='night'?new THREE.Vector3(.35,2.56,.4):new THREE.Vector3(-1.68,2.31,.1))
      : new THREE.Vector3(-3.5,5,4));
    this.key.target.updateMatrixWorld();
    this.key.castShadow=this.shadows!==false&&this.mode!=='wire';
    this.ground.visible=Boolean(this.wrapper&&!this.room&&this.key.castShadow);
    this.windowView.visible=Boolean(this.room&&this.outside!==false);
    paintWindow(this.windowCanvas,this.preset==='night');this.windowTexture.needsUpdate=true;
    this.invalidate();
  }

  invalidate(){this.renderer.shadowMap.needsUpdate=true;}
}
