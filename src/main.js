import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { supported, extension, loadModel } from './loaders.js';
import './style.css';
import { fetchOfficeCatalog, fetchOfficeFile } from './home-office.js';
import { StudioLighting } from './lighting.js';

const $ = id => document.getElementById(id);
const buttons = query => [...document.querySelectorAll(query)];
const fmt = number => Number.isFinite(number) ? number.toLocaleString(undefined,{maximumSignificantDigits:6}) : '—';
const bytes = n => n < 1024 ? n+' B' : n < 1048576 ? (n/1024).toFixed(1)+' KB' : (n/1048576).toFixed(1)+' MB';
const scene = new THREE.Scene();
const canvas = $('canvas');
let renderer;
let entries = [], selected = null, seq = 0, loadVersion = 0, current = null, wrapper = null, mode = 'solid', mixer = null, clips = [], action = null, playing = true;
let camera, perspective, orthographic, controls, grid, axes, clay, lighting;
let roomMode=false, savedHelpers=null, walking=false, walkPosition=null, walkYaw=0, walkPitch=0, dragPoint=null;
const walkKeys=new Set();
const backgrounds = {studio:'radial-gradient(ellipse at 50% 42%,#39434f,#202731 46%,#151921 90%)',dark:'#0d1117',light:'#aeb8c4'};
function status(text, error=false){ $('status').textContent=text; $('statusDot').classList.toggle('error',error); }
function start() {
  try {
    renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
  } catch(error) {
    status('WebGL 2 unavailable. Enable hardware acceleration or try another browser.',true);
    $('empty').querySelector('h2').textContent='WebGL 2 is unavailable';
    $('empty').querySelector('p').textContent='Enable hardware acceleration or open Meshroom in Chrome or Edge.';
    for (const id of ['open','folder','emptyOpen','dropMini','demo','homeOffice']) $(id).disabled=true;
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1;
  renderer.setClearColor(0,0);
  perspective=new THREE.PerspectiveCamera(43,1,.01,200);
  orthographic=new THREE.OrthographicCamera(-2,2,2,-2,.01,200);
  camera=perspective; camera.position.set(3,2,3);
  controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true; controls.dampingFactor=.08; controls.minDistance=.15; controls.maxDistance=60;
  controls.autoRotateSpeed=1.5;
  lighting=new StudioLighting(scene,renderer);
  grid=new THREE.GridHelper(12,48,0x596a79,0x35424f);
  axes=new THREE.AxesHelper(1.25);
  scene.add(grid,axes);
  clay=new THREE.MeshStandardMaterial({color:0xa9b8c6,roughness:.78,metalness:.02,side:THREE.DoubleSide});
  new ResizeObserver(resize).observe($('viewport'));
  resize();
  const clock=new THREE.Clock();
  renderer.setAnimationLoop(()=>{
    const delta=Math.min(clock.getDelta(),.05);
    if(mixer && playing) {mixer.update(delta);lighting.invalidate();}
    if(walking) updateWalk(delta); else controls.update();
    renderer.render(scene,camera);
  });
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();status('Graphics context lost. Reload the page to recover.',true);});
  addDemo();
}
function resize(){
  if(!renderer)return;
  const w=$('viewport').clientWidth,h=$('viewport').clientHeight;
  if(!w||!h)return;
  renderer.setSize(w,h,false);
  perspective.aspect=w/h;perspective.updateProjectionMatrix();
  updateOrtho(w/h);
}
function updateOrtho(aspect=$('viewport').clientWidth/Math.max(1,$('viewport').clientHeight)){
  const height=2;orthographic.left=-height*aspect;orthographic.right=height*aspect;orthographic.top=height;orthographic.bottom=-height;orthographic.updateProjectionMatrix();
}
function setProjection(useOrtho){
  if(!renderer)return;
  if(walking){exitWalk();fit(new THREE.Vector3(3,2,3));}
  const next=useOrtho?orthographic:perspective;
  if(camera===next)return;
  next.position.copy(camera.position); next.quaternion.copy(camera.quaternion);
  if(useOrtho){const distance=camera.position.distanceTo(controls.target);next.zoom=4/(2*distance*Math.tan(THREE.MathUtils.degToRad(perspective.fov/2)));next.updateProjectionMatrix();}
  controls.object=next;camera=next;controls.update();
}
function fit(direction){
  if(!renderer)return;
  if(walking){exitWalk();direction=direction||new THREE.Vector3(3,2,3);}
  const dir=direction || camera.position.clone().sub(controls.target).normalize();
  if(!dir.lengthSq())dir.set(3,2,3).normalize();
  const aspect=$('viewport').clientWidth/Math.max(1,$('viewport').clientHeight);
  const distance=4.5*Math.max(1,1/aspect);
  controls.target.set(0,0,0); camera.position.copy(dir.normalize().multiplyScalar(distance));
  orthographic.zoom=Math.min(1,aspect);orthographic.updateProjectionMatrix();controls.update();
}
const directions={iso:[3,2,3],front:[0,0,1],right:[1,0,0],top:[0,1,.0001]};
function modelStats(object){
  let vertices=0,triangles=0,meshes=0;const materials=new Set();
  object.traverse(child=>{
    const geo=child.geometry;if(!geo?.attributes?.position)return;
    vertices+=geo.attributes.position.count;
    if(child.isMesh){meshes++;triangles+=Math.floor((geo.index?.count || geo.attributes.position.count)/3);}
    for(const mat of (Array.isArray(child.material)?child.material:[child.material]))if(mat)materials.add(mat);
  });
  const box=new THREE.Box3().setFromObject(object);
  if(box.isEmpty() || !vertices)throw new Error('No renderable geometry found');
  const size=box.getSize(new THREE.Vector3());
  if(![size.x,size.y,size.z].every(Number.isFinite))throw new Error('Invalid model bounds');
  return {vertices,triangles,meshes,materials:materials.size,box,size};
}
function disposeModel(object){
  if(!object)return;
  const geometries=new Set(),mats=new Set(),textures=new Set();
  object.traverse(child=>{
    if(child.geometry)geometries.add(child.geometry);
    for(const mat of (Array.isArray(child.userData.originalMaterial || child.material)?(child.userData.originalMaterial || child.material):[child.userData.originalMaterial || child.material])){
      if(mat && mat!==clay)mats.add(mat);
    }
  });
  for(const mat of mats) {for(const value of Object.values(mat))if(value?.isTexture)textures.add(value);mat.dispose();}
  for(const tex of textures)tex.dispose();for(const geo of geometries)geo.dispose();
}
function unload(){
  exitWalk();lighting?.configure(null,false,0);
  if(mixer){mixer.stopAllAction();if(current)mixer.uncacheRoot(current.object);}
  mixer=null;action=null;clips=[];
  if(wrapper){scene.remove(wrapper);wrapper=null;}
  if(current){disposeModel(current.object);current.release?.();current=null;}
  $('animationPanel').hidden=true;
}
function showModel(result,entry){
  const stats=modelStats(result.object);
  unload();current=result;wrapper=new THREE.Group();
  const center=stats.box.getCenter(new THREE.Vector3());
  const scale=2/Math.max(stats.size.x,stats.size.y,stats.size.z,1e-9);
  wrapper.add(result.object);wrapper.scale.setScalar(scale);wrapper.position.copy(center.multiplyScalar(-scale));
  scene.add(wrapper);grid.position.y=-stats.size.y*scale/2-.005;
  axes.position.set(-1.35,grid.position.y,-1.35);
  result.object.traverse(child=>{if(child.isMesh){child.userData.originalMaterial=child.material;}});
  const isOffice=entry.kind==='scene'||/^office_(cutaway|full)\.glb$/i.test(entry.name);
  setRoomMode(isOffice);
  lighting.configure(wrapper,roomMode,grid.position.y);
  applyLighting();
  applyMode(mode);
  clips=result.animations || [];
  if(clips.length){
    mixer=new THREE.AnimationMixer(result.object);$('clips').replaceChildren(...clips.map((clip,i)=>new Option(clip.name || 'Animation '+(i+1),String(i))));
    $('animationPanel').hidden=false;playClip(0);
  }
  $('empty').hidden=true; $('viewName').textContent=entry.name;
  $('name').textContent=entry.name;$('format').textContent=entry.demo?'SAMPLE':extension(entry.name).toUpperCase();$('size').textContent=entry.demo?'Procedural sample':bytes(entry.file.size);
  for(const [key,value] of Object.entries({vertices:stats.vertices,triangles:stats.triangles,meshes:stats.meshes,materials:stats.materials,width:stats.size.x,height:stats.size.y,depth:stats.size.z}))$(key).textContent=fmt(value);
  fit(new THREE.Vector3(3,2,3));status('Ready · '+entry.name);
}
function applyMode(next){
  mode=next;buttons('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
  current?.object.traverse(child=>{
    if(!child.isMesh)return;
    const original=child.userData.originalMaterial || child.material;
    child.material=mode==='clay'?clay:original;
    for(const m of (Array.isArray(original)?original:[original]))if('wireframe' in m)m.wireframe=mode==='wire';
  });
  lighting?.apply({mode});
}
function playClip(index){
  if(!mixer||!clips[index])return;
  mixer.stopAllAction();action=mixer.clipAction(clips[index]);action.reset().play();playing=true;$('play').textContent='Pause animation';
}
function updateList(){
  $('count').textContent=entries.length;
  $('models').replaceChildren(...entries.map(entry=>{
    const row=document.createElement('div');row.className='model-row'+(selected===entry.id?' selected':'');
    const select=document.createElement('button');select.className='model-select';select.title=entry.name;select.onclick=()=>selectEntry(entry.id);
    const icon=document.createElement('span');icon.className='model-icon';icon.textContent='⬡';
    const copy=document.createElement('span');copy.style.minWidth='0';
    const name=document.createElement('strong');name.textContent=entry.name;
    const meta=document.createElement('small');meta.textContent=entry.demo?'SAMPLE':extension(entry.name).toUpperCase()+' · '+bytes(entry.file.size);
    copy.append(name,meta);select.append(icon,copy);
    const remove=document.createElement('button');remove.className='remove';remove.textContent='×';remove.setAttribute('aria-label','Remove '+entry.name);remove.onclick=()=>removeEntry(entry.id);
    row.append(select,remove);return row;
  }));
}
function sample(){
  const group=new THREE.Group();
  const steel=new THREE.MeshStandardMaterial({color:0x9db2c2,roughness:.38,metalness:.65});
  const teal=new THREE.MeshStandardMaterial({color:0x4cc5b2,roughness:.38,metalness:.38});
  const dark=new THREE.MeshStandardMaterial({color:0x3c5262,roughness:.55,metalness:.45});
  const add=(geo,mat,x=0,y=0,z=0)=>{const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z);group.add(mesh);return mesh;};
  add(new THREE.CylinderGeometry(1.5,1.5,.16,64),steel,0,-.13);
  add(new THREE.CylinderGeometry(.48,.48,.6,48),dark,0,.2);
  add(new THREE.CylinderGeometry(.24,.24,1.15,48),steel,0,.52);
  add(new THREE.TorusGeometry(1.32,.08,12,72),teal,0,.35).rotation.x=Math.PI/2;
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    const blade=add(new THREE.BoxGeometry(.72,.45,.15),teal,.91*Math.cos(a),.2,.91*Math.sin(a));blade.rotation.y=-a+.4;
    add(new THREE.CylinderGeometry(.09,.09,.14,16),dark,1.32*Math.cos(a),.02,1.32*Math.sin(a));
  }
  return {object:group,animations:[],release:()=>{}};
}
async function selectEntry(id){
  const entry=entries.find(e=>e.id===id);if(!entry||!renderer)return;
  selected=id;updateList();const version=++loadVersion;
  status('Loading '+entry.name+'…');let result;
  try{
    if(entry.demo) result=sample();
    else if(entry.libraryPath){
      const file=await fetchOfficeFile(entry.libraryPath,entry.file.size);
      if(version!==loadVersion)return;
      result=await loadModel(file,[file]);
    } else result=await loadModel(entry.file,entry.files);
    if(version!==loadVersion){disposeModel(result.object);result.release();return;}
    showModel(result,entry);
  }catch(error){
    if(result && current!==result){disposeModel(result.object);result.release?.();}
    if(version!==loadVersion)return;
    status('Unable to load '+entry.name+': '+(error.message || error),true);
    console.error(error);
  }
}
function clearView(){
  ++loadVersion;unload();setRoomMode(false);selected=null;$('empty').hidden=false;$('viewName').textContent='No model';$('name').textContent='No model';$('size').textContent='Open a file to inspect it';$('format').textContent='—';
  for(const key of ['vertices','triangles','meshes','materials','width','height','depth'])$(key).textContent='—';
  status('Ready · open a 3D file');updateList();
}
function removeEntry(id){
  entries=entries.filter(e=>e.id!==id);
  if(selected===id){if(entries.length)selectEntry(entries[0].id);else clearView();}else updateList();
}
function addDemo(){
  const existing=entries.find(e=>e.demo);
  if(existing){selectEntry(existing.id);return;}
  const entry={id:++seq,name:'Rotor assembly',demo:true};entries.push(entry);selectEntry(entry.id);
}
function importFiles(list){
  if(!renderer)return;
  const files=[...list],models=files.filter(f=>supported.has(extension(f.name)));
  if(!models.length){status('No supported 3D files found. Try GLB, GLTF, OBJ, STL, PLY, FBX, 3MF or DAE.',true);return;}
  const added=models.map(file=>({id:++seq,name:file.name,file,files}));
  entries.push(...added);selectEntry(added[0].id);
}
async function openOfficeLibrary(){
  if(!renderer)return;
  const button=$('homeOffice');
  button.disabled=true;
  status('Loading home office library…');
  try{
    const catalog=await fetchOfficeCatalog();
    const libraryEntries=catalog.items.map(item=>{
      const existing=entries.find(e=>e.libraryPath===item.path);
      if(existing){existing.file.size=item.size;existing.kind=item.kind;return existing;}
      return {id:++seq,name:item.name+'.glb',libraryPath:item.path,file:{size:item.size},files:[],refined:item.refined,kind:item.kind};
    });
    // Preserve user imports and avoid duplicate library entries on repeated clicks.
    entries=[...entries.filter(e=>!e.libraryPath),...libraryEntries];
    updateList();
    const first=libraryEntries.find(e=>e.kind==='scene')||libraryEntries[0];
    if(first)await selectEntry(first.id);
  }catch(error){
    status(error.message||'Unable to load the office library',true);
  }finally{button.disabled=false;}
}
$('homeOffice').onclick=openOfficeLibrary;
for(const id of ['open','emptyOpen','dropMini'])$(id).onclick=()=>$('files').click();
$('folder').onclick=()=>$('folderFiles').click();
for(const id of ['files','folderFiles'])$(id).onchange=e=>{importFiles(e.target.files);e.target.value='';};
$('demo').onclick=addDemo;$('clear').onclick=()=>{entries=[];clearView();};
let dragDepth=0;
window.addEventListener('dragenter',e=>{if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();dragDepth++;$('dragOverlay').hidden=false;});
window.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});
window.addEventListener('dragleave',e=>{e.preventDefault();if(--dragDepth<=0){dragDepth=0;$('dragOverlay').hidden=true;}});
window.addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('dragOverlay').hidden=true;importFiles(e.dataTransfer.files);});
buttons('[data-mode]').forEach(b=>b.onclick=()=>applyMode(b.dataset.mode));
buttons('[data-view]').forEach(b=>b.onclick=()=>fit(new THREE.Vector3(...directions[b.dataset.view])));
$('fit').onclick=()=>fit();$('grid').onchange=e=>{if(grid)grid.visible=e.target.checked;};$('axes').onchange=e=>{if(axes)axes.visible=e.target.checked;};
$('spin').onchange=e=>{if(controls)controls.autoRotate=e.target.checked;};$('ortho').onchange=e=>setProjection(e.target.checked);
function applyBackground(){
  const value=$('background').value;
  $('viewport').style.background=value==='studio'&&roomMode
    ? ($('lightingPreset').value==='night'?'radial-gradient(ellipse at 50% 40%,#3b475c,#171d29)':'radial-gradient(ellipse at 50% 38%,#e2eaf1,#a5b2c1)')
    : backgrounds[value];
}
function applyLighting(){
  if(!lighting)return;
  const exposure=Number($('exposure').value),intensity=Number($('lightIntensity').value);
  $('exposureValue').textContent=exposure.toFixed(2);$('lightIntensityValue').textContent=intensity.toFixed(2);
  lighting.apply({preset:$('lightingPreset').value,exposure,intensity,reflections:$('reflections').checked,shadows:$('shadows').checked,outside:$('outside').checked,mode});
  applyBackground();
}
function setRoomMode(value){
  if(value!==roomMode){
    if(value){
      savedHelpers={grid:$('grid').checked,axes:$('axes').checked};
      $('grid').checked=false;$('axes').checked=false;
      $('lightingPreset').value='day';
    } else {
      if(savedHelpers){$('grid').checked=savedHelpers.grid;$('axes').checked=savedHelpers.axes;}
      savedHelpers=null;$('lightingPreset').value='studio';
    }
  }
  roomMode=value;$('walk').hidden=!value;$('outsideSetting').hidden=!value;
  if(grid)grid.visible=$('grid').checked;
  if(axes)axes.visible=$('axes').checked;
  applyBackground();
}
$('background').onchange=applyBackground;
for(const id of ['lightingPreset','exposure','lightIntensity','reflections','shadows','outside'])$(id).addEventListener('input',applyLighting);
function enterWalk(){
  if(!roomMode||!wrapper||!renderer)return;
  if(walking)return;
  $('ortho').checked=false;setProjection(false);
  controls.enabled=false;controls.autoRotate=false;walking=true;
  walkPosition=new THREE.Vector3(.7,1.67,1.12);
  wrapper.updateMatrixWorld(true);
  camera.position.copy(wrapper.localToWorld(walkPosition.clone()));
  camera.lookAt(wrapper.localToWorld(new THREE.Vector3(-.5,1.2,-1.5)));
  const euler=new THREE.Euler().setFromQuaternion(camera.quaternion,'YXZ');
  walkYaw=euler.y;walkPitch=euler.x;
  $('walk').classList.add('active');$('walk').textContent='Exit walk';
  $('viewportHint').textContent='WASD / arrows to move · Drag to look · Esc to exit';
  canvas.style.cursor='grab';walkKeys.clear();
}
function exitWalk(){
  if(!walking)return;
  walking=false;walkKeys.clear();dragPoint=null;
  controls.enabled=true;controls.autoRotate=$('spin').checked;
  $('walk').classList.remove('active');$('walk').textContent='Walk';
  $('viewportHint').textContent='Drag to orbit · Right drag to pan · Scroll to zoom';
  canvas.style.cursor='';
}
function updateWalk(delta){
  if(!wrapper||!walkPosition)return;
  const forward=(walkKeys.has('w')||walkKeys.has('arrowup')?1:0)-(walkKeys.has('s')||walkKeys.has('arrowdown')?1:0);
  const side=(walkKeys.has('d')||walkKeys.has('arrowright')?1:0)-(walkKeys.has('a')||walkKeys.has('arrowleft')?1:0);
  const length=Math.hypot(forward,side)||1, speed=1.1*delta/length;
  walkPosition.x=THREE.MathUtils.clamp(walkPosition.x+(-Math.sin(walkYaw)*forward+Math.cos(walkYaw)*side)*speed,-1.63,1.63);
  walkPosition.z=THREE.MathUtils.clamp(walkPosition.z+(-Math.cos(walkYaw)*forward-Math.sin(walkYaw)*side)*speed,-1.83,1.83);
  camera.position.copy(wrapper.localToWorld(walkPosition.clone()));
  camera.rotation.set(walkPitch,walkYaw,0,'YXZ');
}
$('walk').onclick=()=>{if(walking){exitWalk();fit(new THREE.Vector3(3,2,3));}else enterWalk();};
canvas.addEventListener('pointerdown',event=>{
  if(!walking||event.button!==0)return;
  dragPoint={x:event.clientX,y:event.clientY,id:event.pointerId};canvas.setPointerCapture(event.pointerId);canvas.style.cursor='grabbing';
});
canvas.addEventListener('pointermove',event=>{
  if(!walking||!dragPoint||dragPoint.id!==event.pointerId)return;
  walkYaw-=(event.clientX-dragPoint.x)*.004;
  walkPitch=THREE.MathUtils.clamp(walkPitch-(event.clientY-dragPoint.y)*.004,-1.42,1.42);
  dragPoint.x=event.clientX;dragPoint.y=event.clientY;
});
function endDrag(){dragPoint=null;if(walking)canvas.style.cursor='grab';}
canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);
window.addEventListener('keydown',event=>{
  if(!walking||event.ctrlKey||event.metaKey||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;
  const key=event.key.toLowerCase();
  if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(key)){event.preventDefault();walkKeys.add(key);}
  if(key==='escape'){exitWalk();fit(new THREE.Vector3(3,2,3));}
});
window.addEventListener('keyup',event=>walkKeys.delete(event.key.toLowerCase()));
window.addEventListener('blur',()=>{walkKeys.clear();endDrag();});
// Fullscreen the canvas container, preserving orbit, view and screenshot controls.
const viewport=$('viewport');
const fullscreenButton=$('fullscreen');
let fullscreenBusy=false;
function isViewportExpanded(){
  return document.fullscreenElement===viewport||viewport.classList.contains('viewport-maximized');
}
function syncFullscreen(){
  const expanded=isViewportExpanded();
  const fallback=viewport.classList.contains('viewport-maximized');
  fullscreenButton.setAttribute('aria-pressed',String(expanded));
  fullscreenButton.setAttribute('aria-label',expanded?'Exit fullscreen viewport':'Enter fullscreen viewport');
  fullscreenButton.title=expanded?'Exit fullscreen (Esc or Shift+F)':'Fullscreen viewport (Shift+F)';
  fullscreenButton.querySelector('.expand-icon').hidden=expanded;
  fullscreenButton.querySelector('.collapse-icon').hidden=!expanded;
  document.body.classList.toggle('viewport-expanded',expanded);
  document.body.classList.toggle('viewport-fallback',fallback);
  // Resize only; do not reset the current camera, selected model or walk mode.
  requestAnimationFrame(resize);
}
async function toggleFullscreen(){
  if(fullscreenBusy)return;
  fullscreenBusy=true;
  try{
    if(viewport.classList.contains('viewport-maximized')){
      viewport.classList.remove('viewport-maximized');
    }else if(document.fullscreenElement===viewport){
      await document.exitFullscreen();
    }else{
      try{
        if(!document.fullscreenEnabled||!viewport.requestFullscreen)throw new Error('Native fullscreen unavailable');
        await viewport.requestFullscreen();
      }catch(error){
        // Maximize the viewport within the browser if native fullscreen is blocked.
        viewport.classList.add('viewport-maximized');
        status('Viewport maximized in browser. Press Esc to restore.');
      }
    }
  }catch(error){status('Unable to change fullscreen: '+error.message,true);}
  finally{fullscreenBusy=false;syncFullscreen();}
}
fullscreenButton.addEventListener('click',toggleFullscreen);
document.addEventListener('fullscreenchange',syncFullscreen);
window.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&viewport.classList.contains('viewport-maximized')){
    viewport.classList.remove('viewport-maximized');
    syncFullscreen();
    event.preventDefault();
    return;
  }
  if(event.repeat||event.ctrlKey||event.metaKey||event.altKey||
    ['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)||
    document.activeElement?.isContentEditable)return;
  if(event.shiftKey&&event.key.toLowerCase()==='f'){
    event.preventDefault();toggleFullscreen();
  }
});
$('clips').onchange=e=>playClip(Number(e.target.value));
$('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'Pause animation':'Play animation';};
$('shot').onclick=()=>{
  if(!renderer)return;renderer.render(scene,camera);
  canvas.toBlob(blob=>{if(!blob){status('Unable to capture screenshot',true);return;}const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='meshroom-preview.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
};
$('toggleModels').onclick=()=>{$('modelsPanel').classList.toggle('visible');$('inspectorPanel').classList.remove('visible');};
$('toggleInspector').onclick=()=>{$('inspectorPanel').classList.toggle('visible');$('modelsPanel').classList.remove('visible');};
window.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||['INPUT','SELECT','BUTTON'].includes(document.activeElement?.tagName))return;if(!e.shiftKey&&e.key.toLowerCase()==='f')fit();if(e.key==='Escape')buttons('.panel.visible').forEach(p=>p.classList.remove('visible'));});
start();
