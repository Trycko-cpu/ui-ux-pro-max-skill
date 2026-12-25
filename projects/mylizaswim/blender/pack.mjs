// Compression des maillages (meshoptimizer) : un fichier par zone + world.json
// Usage : node pack.mjs <dossier de cuisson> <assets/world> <dossier contenant node_modules/meshoptimizer>
import fs from 'node:fs';
import path from 'node:path';
const [src, dst, mod] = process.argv.slice(2);
const { MeshoptEncoder: E } = await import(path.resolve(mod, 'node_modules/meshoptimizer/index.js'));
await E.ready;
const dir = path.join(src, 'pack'), doc = JSON.parse(fs.readFileSync(path.join(dir, 'world.json')));
const STRIDE = { p: 8, n: 4, l: 4, c: 4, u: 4 }, out = {}, off = {};
doc.parts.forEach((p, j) => {
  const raw = fs.readFileSync(path.join(dir, `${j}.i`)), idx = new Uint32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const [remap, n] = E.reorderMesh(idx, true, false);   // idx est réécrit avec les nouveaux numéros
  const put = (b) => { (out[p.z] ||= []).push(b); const o = off[p.z] || 0; off[p.z] = o + b.length; return [o, b.length]; };
  p.a = {};
  for (const k of p.s) {
    const a = fs.readFileSync(path.join(dir, `${j}.${k}`)), s = STRIDE[k], r = new Uint8Array(n * s);
    for (let i = 0; i < p.nv; i++) if (remap[i] !== 0xffffffff) r.set(a.subarray(i * s, i * s + s), remap[i] * s);
    p.a[k] = put(E.encodeVertexBufferLevel(r, n, s, 2, 0));
  }
  p.nv = n; const big = n > 65535, ib = big ? idx : Uint16Array.from(idx);
  p.a.i = put(E.encodeIndexBuffer(new Uint8Array(ib.buffer), idx.length, big ? 4 : 2)); delete p.s;
});
let total = 0;
for (const z in out) { const b = Buffer.concat(out[z]); fs.writeFileSync(path.join(dst, `${z}.bin`), b); total += b.length; console.log(z, (b.length / 1024) | 0, 'Ko'); }
fs.writeFileSync(path.join(dst, 'world.json'), JSON.stringify(doc)); console.log('total', (total / 1024) | 0, 'Ko, json', (fs.statSync(path.join(dst, 'world.json')).size / 1024) | 0, 'Ko');
