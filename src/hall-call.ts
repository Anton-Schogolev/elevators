export type TravelDirection = "up" | "down";

export interface HallCall {
  readonly floor: number;
  readonly direction: TravelDirection;
}

export function hallCallKey(call: HallCall): string {
  return `${call.floor}:${call.direction}`;
}
