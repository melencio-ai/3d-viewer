import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const supported = new Set(['glb','gltf','stl','obj','ply','fbx','3mf','dae']);
export const extension = name => name.split('.').pop().toLowerCase();
const origin = 'https://local.meshroom.invalid/';
const clean = value => {
  try { value = decodeURIComponent(value); } catch {}
  return value.replace(/\\/g,'/').split('/').reduce((parts, part) => {
    if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
    return parts;
  },[]).join('/');
};
const filePath = file => clean(file.webkitRelativePath || file.name);
const directory = file => filePath(file).split('/').slice(0,-1).join('/');
const base = file => origin + (directory(file) ? directory(file).split('/').map(encodeURIComponent).join('/') + '/' : '');
const material = (geometry, color=0xa5bfcb) => new THREE.MeshStandardMaterial({color,roughness:.63,metalness:.12,vertexColors:geometry.hasAttribute('color'),side:THREE.DoubleSide});
export async function loadModel(file, files) {
  const manager = new THREE.LoadingManager();
  const urls = new Map();
  const exact = new Map(files.map(f => [filePath(f), f]));
  const names = new Map();
  for (const f of files) {
    const key = f.name.toLowerCase();
    if (!names.has(key)) names.set(key, []);
    names.get(key).push(f);
  }
  const find = (path) => {
    const normalized = clean(path);
    const byName = names.get(normalized.split('/').pop().toLowerCase());
    return exact.get(normalized) || (byName?.length === 1 ? byName[0] : null);
  };
  manager.setURLModifier(url => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    const parsed = new URL(url, base(file));
    if (parsed.origin !== new URL(origin).origin) throw new Error('External asset blocked: '+url);
    const asset = find(parsed.pathname);
    if (!asset) throw new Error('Missing companion asset: '+decodeURIComponent(parsed.pathname));
    if (!urls.has(asset)) urls.set(asset, URL.createObjectURL(asset));
    return urls.get(asset);
  });
  const release = () => { for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear(); };
  let object, animations = [];
  try {
    const ext = extension(file.name);
    if (ext === 'glb' || ext === 'gltf') {
      const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(await file.arrayBuffer(),base(file));
      object = gltf.scene || gltf.scenes[0]; animations = gltf.animations || [];
    } else if (ext === 'stl') {
      const geo = new STLLoader(manager).parse(await file.arrayBuffer());
      if (!geo.hasAttribute('normal')) geo.computeVertexNormals();
      object = new THREE.Mesh(geo,material(geo));
    } else if (ext === 'ply') {
      const geo = new PLYLoader(manager).parse(await file.arrayBuffer());
      if (geo.index) {
        if (!geo.hasAttribute('normal')) geo.computeVertexNormals();
        object = new THREE.Mesh(geo,material(geo));
      } else {
        object = new THREE.Points(geo,new THREE.PointsMaterial({color:geo.hasAttribute('color') ? 0xffffff:0xa5bfcb,vertexColors:geo.hasAttribute('color'),size:3,sizeAttenuation:false}));
      }
    } else if (ext === 'obj') {
      const text = await file.text();
      const loader = new OBJLoader(manager);
      const ref = text.match(/^\s*mtllib\s+(.+)$/m)?.[1]?.trim();
      const sibling = files.find(f=>extension(f.name)==='mtl' && f.name.split('.').slice(0,-1).join('.')===file.name.split('.').slice(0,-1).join('.'));
      const mtl = (ref && find(directory(file)+'/'+ref)) || sibling;
      if (mtl) {
        const mats = new MTLLoader(manager).parse(await mtl.text(),base(mtl));
        mats.preload(); loader.setMaterials(mats);
      }
      object = loader.parse(text);
    } else if (ext === 'fbx') {
      object = new FBXLoader(manager).parse(await file.arrayBuffer(),base(file));
      animations = object.animations || [];
    } else if (ext === '3mf') {
      object = new ThreeMFLoader(manager).parse(await file.arrayBuffer());
    } else if (ext === 'dae') {
      const result = new ColladaLoader(manager).parse(await file.text(),base(file));
      object = result.scene; animations = result.animations || [];
    } else throw new Error('Unsupported file format');
    if (!object) throw new Error('No scene found in this file');
    return {object, animations, release};
  } catch (error) { release(); throw error; }
}
