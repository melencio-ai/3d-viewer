import { repairOfficeGlb } from './glb-repair.js';
// Read the bundled, local-only home office asset library.
// No upload, account, or remote asset server is required.
const root = new URL(import.meta.env.BASE_URL + 'home-office/', window.location.origin);
const safePath = path => typeof path === 'string' && /^(?:assets\/)?[a-z0-9_]+\.glb$/i.test(path);
export async function fetchOfficeCatalog(){
  const res=await fetch(new URL('catalog.json',root),{cache:'no-cache'});
  if(!res.ok)throw new Error('Office library not installed. Extract the asset package into the project folder.');
  let catalog;
  try{catalog=await res.json();}catch{throw new Error('Office library not installed. Extract the asset package into the project folder.');}
  if(!Array.isArray(catalog.items)||!catalog.items.length||catalog.items.some(x=>!safePath(x.path)||typeof x.name!=='string'||!Number.isSafeInteger(x.size)||x.size<=0)){
    throw new Error('Office catalog is invalid. Reinstall the asset package.');
  }
  return catalog;
}
export async function fetchOfficeFile(path,expectedSize){
  if(!safePath(path))throw new Error('Invalid library path');
  const response=await fetch(new URL(path,root));
  if(!response.ok)throw new Error('Model missing: '+path);
  const data=await response.arrayBuffer();
  if(data.byteLength!==expectedSize||new TextDecoder().decode(data.slice(0,4))!=='glTF')throw new Error('Model file is missing or damaged: '+path);
  const repaired=repairOfficeGlb(data);
  return new File([repaired.bytes],path.split('/').pop(),{type:'model/gltf-binary'});
}
