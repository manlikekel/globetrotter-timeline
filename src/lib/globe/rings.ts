/** Keeps longitudes continuous past 180, and closes a ring around the south pole through it. */
export function unwrap(ring: [number, number][]): [number, number][] {
  let turn = 0;
  const out = ring.map(([lng, lat], i): [number, number] => {
    const jump = i ? lng - ring[i - 1]![0] : 0;
    if (jump > 180) turn -= 360;
    else if (jump < -180) turn += 360;
    return [lng + turn, lat];
  });
  const [first, last] = [out[0]!, out.at(-1)!];
  if (Math.abs(last[0] - first[0]) > 180) out.push([last[0], -90], [first[0], -90]);
  return out;
}
