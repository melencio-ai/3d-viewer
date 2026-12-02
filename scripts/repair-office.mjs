import { readFile, writeFile, rename, access } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { repairOfficeGlb } from '../src/glb-repair.js';
const root = fileURLToPath(new URL('../public/home-office/', import.meta.url));
const catalogPath = join(root, 'catalog.json');
const sha = data => createHash('sha256').update(data).digest('hex');
const json = data => JSON.stringify(data, null, 2) + '\n';
async function atomic(path, data) {
  const temp = path + '.repair.tmp';
  await writeFile(temp, data); await rename(temp, path);
}
async function exists(path) { try { await access(path); return true; } catch { return false; } }
async function main() {
  if (!await exists(catalogPath)) throw new Error('Office library not found. Extract the all-35 asset ZIP into the repository first.');
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  if (!Array.isArray(catalog.items) || !catalog.items.length) throw new Error('Invalid office catalog.');
  let repaired = 0, materials = 0;
  const updates = new Map();
  const pending = [];
  const seen = new Set();
  for (const item of catalog.items) {
    if (typeof item.path !== 'string' || !/^(?:assets\/)?[a-z0-9_]+\.glb$/i.test(item.path) || seen.has(item.path)) throw new Error('Invalid or duplicate catalog path');
    seen.add(item.path);
    const path = join(root, item.path);
    const original = await readFile(path);
    const oldHash = sha(original);
    if (original.length !== item.size || (item.sha256 && oldHash !== item.sha256)) throw new Error('Catalog mismatch: ' + item.path + '. Re-extract your complete asset package before repairing.');
    const result = repairOfficeGlb(original);
    const hash = result.corrected ? sha(result.bytes) : oldHash;
    if (result.corrected) {
      pending.push({ path, bytes: result.bytes });
      repaired++; materials += result.corrected;
      console.log(item.path + ': ' + result.corrected + ' material(s) corrected');
    }
    const update = { size: result.bytes.length, sha256: hash, corrected: result.corrected };
    updates.set(item.path, update);
    item.size = update.size; item.sha256 = hash;
  }
  const reportPath = join(root, 'validation_report.json');
  const csvPath = join(root, 'asset_catalog.csv');
  let report, csv;
  if (await exists(reportPath)) {
    report = JSON.parse(await readFile(reportPath, 'utf8'));
    for (const asset of report.assets || []) {
      const u = updates.get('assets/' + asset.id + '.glb');
      if (u) { asset.size_bytes = u.size; asset.sha256 = u.sha256; }
    }
    for (const [name, file] of [['cutaway','office_cutaway.glb'],['enclosed','office_full.glb']]) {
      const u = updates.get(file); const scene = report.scenes?.[name];
      if (u && scene) { scene.bytes = u.size; scene.sha256 = u.sha256; }
    }
  }
  // Replace only the numeric size/hash fields, preserving names, descriptions and CSV quoting.
  if (await exists(csvPath)) {
    csv = await readFile(csvPath, 'utf8');
    const lines = csv.split(/\r?\n/);
    if (lines[0] === 'id,name,parts,original_triangles,refined_triangles,size_bytes,sha256,description') {
      csv = lines.map(line => line.replace(/^([a-z0-9_]+),((?:"(?:[^"]|"")*"|[^,]*),\d+,\d+,\d+,)\d+,([a-f0-9]{64}),/i,
        (match, id, prefix) => { const u = updates.get('assets/' + id + '.glb'); return u ? id+','+prefix+u.size+','+u.sha256+',' : match; })).join('\n');
    } else csv = null;
  }
  if (!repaired) { console.log('Office library already repaired; no files changed.'); return; }
  // Validate everything before replacing any files. Catalog is committed last.
  for (const item of pending) await atomic(item.path, item.bytes);
  if (report) {
    report.material_repair = { corrected_files: repaired, corrected_materials: materials, geometry_and_binary_chunks_preserved: true };
    await atomic(reportPath, json(report));
  }
  if (csv !== undefined && csv !== null) await atomic(csvPath, csv);
  catalog.material_repair = { version: 1, corrected_files: repaired, corrected_materials: materials };
  await atomic(catalogPath, json(catalog));
  console.log('Repaired ' + materials + ' materials across ' + repaired + ' GLBs; geometry and textures preserved.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
