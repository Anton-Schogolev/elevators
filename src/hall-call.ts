import type { Passenger } from "./passenger.ts";

export type TravelDirection = "up" | "down";

export interface HallCall {
  readonly floor: number;
  readonly direction: TravelDirection;
}

export function passengerPickup(passenger: Passenger): HallCall | undefined {
  if (passenger.startFloor === passenger.targetFloor) return undefined;
  return {
    floor: passenger.startFloor,
    direction: passenger.targetFloor > passenger.startFloor ? "up" : "down",
  };
}

export function hallCallKey(call: HallCall): string {
  return `${call.floor}:${call.direction}`;
}
