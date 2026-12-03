export function floorDistance(from: number, to: number): bigint {
  const difference = BigInt(to) - BigInt(from);
  return difference < 0n ? -difference : difference;
}
