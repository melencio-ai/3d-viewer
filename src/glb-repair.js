// Repair only the specific normalized-white export defect in our office GLBs.
export function repairOfficeGlb(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67 ||
      view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length ||
      view.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid GLB header');
  const jsonLength = view.getUint32(12, true);
  if (jsonLength % 4 || 20 + jsonLength > bytes.length) throw new Error('Invalid GLB JSON chunk');
  const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  let corrected = 0;
  for (const material of doc.materials || []) {
    const pbr = material.pbrMetallicRoughness;
    const factor = pbr?.baseColorFactor;
    if (pbr?.baseColorTexture && Array.isArray(factor) && factor.length === 4 &&
        factor.every(v => Math.abs(v - 1/255) < 1e-7)) {
      pbr.baseColorFactor = [1, 1, 1, 1];
      corrected++;
    }
  }
  if (!corrected) return { bytes, corrected };
  const encoded = new TextEncoder().encode(JSON.stringify(doc));
  const padded = Math.ceil(encoded.length / 4) * 4;
  const tail = bytes.subarray(20 + jsonLength);
  const result = new Uint8Array(20 + padded + tail.length);
  result.set(bytes.subarray(0, 20));
  const header = new DataView(result.buffer);
  header.setUint32(8, result.length, true);
  header.setUint32(12, padded, true);
  result.fill(0x20, 20, 20 + padded);
  result.set(encoded, 20);
  result.set(tail, 20 + padded);
  return { bytes: result, corrected };
}
