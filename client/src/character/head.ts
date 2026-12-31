/** Anime head shape, shared by the model generator and the painted face that sits on it. */
export const HEAD = { r: 0.158, y: 0.165 };

/** Maps a point on the unit sphere onto the head: flat face, tapered jaw, small chin. */
export function shapeHead(x: number, y: number, z: number, jaw = 1): [number, number, number] {
  const low = Math.max(0, -y);
  const narrow = 1 - 0.36 * jaw * low ** 1.6;
  const front = z > 0 ? 1 - 0.07 * Math.max(0, z - 0.55) : 1;
  return [
    x * HEAD.r * 0.93 * narrow,
    y * HEAD.r * (y < 0 ? 1.04 : 1.08),
    (z * front * (z < 0 ? 1.04 : 0.97) + 0.1 * low * Math.max(0, z)) * HEAD.r,
  ];
}
