import type { Block, Vec3 } from './types';

export interface Face {
  tri: [Vec3, Vec3, Vec3];
  normal: Vec3;
}

/**
 * Triangles for one block, wound counter-clockwise from outside.
 * Port of block_triangles() in studio/level_export.py; the preview and the
 * exported meshes come from the same shapes.
 */
export function blockFaces(b: Block): Face[] {
  const x0 = b.x - b.w / 2;
  const x1 = b.x + b.w / 2;
  const z0 = b.z - b.d / 2;
  const z1 = b.z + b.d / 2;
  const y0 = b.y;
  const y1 = b.y + b.h;

  let verts: Vec3[];
  let faces: number[][];

  if (b.kind !== 'ramp') {
    verts = [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
    ];
    faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  } else {
    const lerp = (a: number, c: number, t: number) => a + (c - a) * t;
    const at = (a: number, l: number, y: number): Vec3 => {
      switch (b.dir) {
        case '+z': return [lerp(x0, x1, l), y, lerp(z0, z1, a)];
        case '-z': return [lerp(x0, x1, l), y, lerp(z1, z0, a)];
        case '+x': return [lerp(x0, x1, a), y, lerp(z0, z1, l)];
        default: return [lerp(x1, x0, a), y, lerp(z0, z1, l)];
      }
    };
    verts = [at(0, 0, y0), at(0, 1, y0), at(1, 1, y0), at(1, 0, y0), at(1, 0, y1), at(1, 1, y1)];
    faces = [[0, 1, 2, 3], [3, 2, 5, 4], [0, 1, 5, 4], [0, 3, 4], [1, 2, 5]];
  }

  const mean = (pts: Vec3[], axis: number) => pts.reduce((s, p) => s + p[axis], 0) / pts.length;
  const cx = mean(verts, 0);
  const cy = mean(verts, 1);
  const cz = mean(verts, 2);

  const out: Face[] = [];
  for (const face of faces) {
    const pts = face.map((i) => verts[i]);
    const [a, p, c] = pts;
    const u = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const outward =
      n[0] * (mean(pts, 0) - cx) + n[1] * (mean(pts, 1) - cy) + n[2] * (mean(pts, 2) - cz);
    if (outward < 0) {
      pts.reverse();
      n = [-n[0], -n[1], -n[2]];
    }
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    const normal: Vec3 = [n[0] / len, n[1] / len, n[2] / len];
    for (let i = 1; i < pts.length - 1; i++) {
      out.push({ tri: [pts[0], pts[i], pts[i + 1]], normal });
    }
  }
  return out;
}

export const isTopFace = (normal: Vec3) => normal[1] > 0.3;

/** Height of a block's surface at (x, z), or null when the point is outside it. */
export function blockSurfaceAt(b: Block, x: number, z: number): number | null {
  const eps = 1e-6;
  const x0 = b.x - b.w / 2;
  const x1 = b.x + b.w / 2;
  const z0 = b.z - b.d / 2;
  const z1 = b.z + b.d / 2;
  if (x < x0 - eps || x > x1 + eps || z < z0 - eps || z > z1 + eps) return null;
  if (b.kind !== 'ramp') return b.y + b.h;
  const clamp = (t: number) => Math.max(0, Math.min(1, t));
  let t: number;
  switch (b.dir) {
    case '+z': t = (z - z0) / b.d; break;
    case '-z': t = (z1 - z) / b.d; break;
    case '+x': t = (x - x0) / b.w; break;
    default: t = (x1 - x) / b.w;
  }
  return b.y + b.h * clamp(t);
}

const TRIM = { length: 1.6, width: 0.5, depth: 0.35, lip: 0.04, gap: 0.05, overhang: 0.08 };

/** Wooden blocks along the exposed top edges of boxes. Port of trim_blocks() in studio/level_export.py. */
export function trimBlocks(blocks: Block[]): Block[] {
  const inside = (b: Block, x: number, z: number) => Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2;
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.kind !== 'box') continue;
    const top = b.y + b.h;
    const others = blocks.filter((o) => o !== b);
    const [x0, x1] = [b.x - b.w / 2, b.x + b.w / 2];
    const [z0, z1] = [b.z - b.d / 2, b.z + b.d / 2];
    const edges: [boolean, number, number, number, number][] = [
      [true, x0, x1, z0, -1],
      [true, x0, x1, z1, 1],
      [false, z0 + TRIM.width, z1 - TRIM.width, x0, -1],
      [false, z0 + TRIM.width, z1 - TRIM.width, x1, 1],
    ];
    for (const [alongX, start, end, edge, outward] of edges) {
      if (end - start < 0.4) continue;
      const count = Math.max(1, Math.floor((end - start) / TRIM.length + 0.5));
      const step = (end - start) / count;
      for (let i = 0; i < count; i++) {
        const mid = start + step * (i + 0.5);
        const [px, pz] = alongX ? [mid, edge] : [edge, mid];
        const [ox, oz] = alongX ? [0, outward * 0.1] : [outward * 0.1, 0];
        const covered = others.some((o) => inside(o, px - ox, pz - oz) && o.y + o.h > top + 0.01 && o.y < top + 0.5);
        const joined = others.some((o) => inside(o, px + ox, pz + oz) && o.y + o.h >= top - 0.01 && o.y < top);
        if (covered || joined) continue;
        const centre = edge + outward * (TRIM.overhang - TRIM.width / 2);
        const length = step - TRIM.gap;
        out.push({
          id: `${b.id}:trim`,
          kind: 'box',
          dir: '+z',
          mat: 2,
          x: alongX ? mid : centre,
          z: alongX ? centre : mid,
          y: top - TRIM.depth,
          h: TRIM.depth + TRIM.lip + (i % 2 ? 0.025 : 0),
          w: alongX ? length : TRIM.width,
          d: alongX ? TRIM.width : length,
        });
      }
    }
  }
  return out;
}
