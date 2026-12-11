// The separate pieces of one mesh: the keys of the keyboard, the slats of the blinds. They are
// exported as a single mesh; here each connected piece gets a number and a centre, which the
// shaders then turn or sink on their own. Vertices are joined by position, not by the index:
// the exporter splits them wherever a normal or a UV changes.

export function islands(geometry) {
  const pos = geometry.getAttribute("position"), n = pos.count;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
    const first = seen.get(key);
    if (first === undefined) seen.set(key, i); else join(first, i);
  }
  const index = geometry.index;
  if (index) for (let i = 0; i < index.count; i += 3) { join(index.getX(i), index.getX(i + 1)); join(index.getX(i), index.getX(i + 2)); }
  else for (let i = 0; i < n; i += 3) { join(i, i + 1); join(i, i + 2); }
  const label = new Map(), id = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const root = find(i);
    if (!label.has(root)) label.set(root, label.size);
    id[i] = label.get(root);
  }
  const count = label.size;
  const sum = new Float64Array(count * 3), weight = new Float32Array(count);
  for (let i = 0; i < n; i++) { sum[id[i] * 3] += pos.getX(i); sum[id[i] * 3 + 1] += pos.getY(i); sum[id[i] * 3 + 2] += pos.getZ(i); weight[id[i]] += 1; }
  const centre = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) centre[i * 3 + k] = sum[i * 3 + k] / weight[i];
  return { count, id, centre };
}
