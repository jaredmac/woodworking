import { PartMeshDef } from '../engine/generator';

/**
 * Computes per-part [dx, dy, dz] world-space offsets for an exploded assembly view.
 * Spreads tops upward, drawers/doors forward (with drawer box subparts separated),
 * and frame/carcase members radially outward while keeping parts above the floor (y >= 0).
 */
export function computeExplodeOffsets(parts: PartMeshDef[]): Map<string, [number, number, number]> {
  const offsets = new Map<string, [number, number, number]>();
  if (parts.length <= 1) {
    for (const p of parts) offsets.set(p.id, [0, 0, 0]);
    return offsets;
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const p of parts) {
    const [x, y, z] = p.position;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  const spanX = Math.max(12, maxX - minX);
  const spanY = Math.max(12, maxY - minY);
  const spanZ = Math.max(12, maxZ - minZ);

  for (const p of parts) {
    const [px, py, pz] = p.position;
    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    const role = (p.role || '').toLowerCase();
    const name = (p.name || '').toLowerCase();
    const sub = (p.subassembly || '').toLowerCase();

    let ox = dx * 0.42 + (Math.abs(dx) > 0.5 ? Math.sign(dx) * 3 : 0);
    let oy = dy > 0 ? dy * 0.35 + 1.5 : 0;
    let oz = dz * 0.42 + (Math.abs(dz) > 0.5 ? Math.sign(dz) * 3 : 0);

    const isTop =
      ['top', 'top_panel', 'top_frame', 'seat', 'crest'].includes(role) ||
      /\b(tabletop|desktop|top panel|lid|seat)\b/.test(name) ||
      (role === 'top' || name === 'top');

    const isDrawer =
      role.startsWith('drawer') ||
      /\bdrawer\b/.test(name) ||
      /\bdrawer\b/.test(sub);

    const isDoor = role === 'door' || /\bdoor\b/.test(name);
    const isLegOrBase = ['leg', 'foot', 'post', 'toekick'].includes(role);

    if (isTop) {
      oy = Math.max(8, spanY * 0.35) + (dy > 0 ? dy * 0.2 : 0);
      ox = dx * 0.25;
      oz = dz * 0.25;
    } else if (isDrawer && !/\b(runner|rail|stile|divider)\b/.test(name)) {
      const pullForward = Math.max(10, spanZ * 0.55);
      oz = pullForward;
      if (role === 'drawer_front' || role === 'pull' || /\b(front|pull|knob|handle|face)\b/.test(name)) {
        oz += 5;
      } else if (role === 'drawer_side' || /\bside\b/.test(name)) {
        ox += Math.abs(dx) > 0.25 ? Math.sign(dx) * 3.5 : 0;
      } else if (role === 'drawer_back' || /\bback\b/.test(name)) {
        oz -= 3;
      } else if (role === 'drawer_bottom' || /\bbottom\b/.test(name)) {
        oy = Math.max(-py + 0.5, -2.5);
      }
    } else if (isDoor) {
      oz = Math.max(9, spanZ * 0.45);
      ox = dx * 0.35 + (Math.abs(dx) > 0.5 ? Math.sign(dx) * 2.5 : 0);
    } else if (isLegOrBase) {
      oy = 0;
      ox = dx * 0.4 + (Math.abs(dx) > 0.5 ? Math.sign(dx) * Math.min(4, spanX * 0.1) : 0);
      oz = dz * 0.4 + (Math.abs(dz) > 0.5 ? Math.sign(dz) * Math.min(4, spanZ * 0.1) : 0);
    }

    // Never push parts below the floor plane (y = 0)
    if (py + oy < 0) {
      oy = -py;
    }

    offsets.set(p.id, [
      parseFloat(ox.toFixed(3)),
      parseFloat(oy.toFixed(3)),
      parseFloat(oz.toFixed(3)),
    ]);
  }

  return offsets;
}
