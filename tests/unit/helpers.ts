import type { Direction, ElevatorSnapshot } from "../../src/elevator.ts";
import type { TravelDirection } from "../../src/hall-call.ts";
import type { StopRequest } from "../../src/stop-strategies.ts";

export function policySnapshot(
  id: number,
  currentFloor: number,
  pendingRequests: readonly StopRequest[],
  options: {
    direction?: Direction;
    isWaiting?: boolean;
    pickupDirection?: TravelDirection;
    capacity?: number;
    passengerCount?: number;
  } = {},
): ElevatorSnapshot {
  return {
    id,
    currentFloor,
    capacity: options.capacity ?? 7,
    passengerCount: options.passengerCount ?? 0,
    direction: options.direction ?? "idle",
    isWaiting: options.isWaiting ?? false,
    pickupDirection: options.pickupDirection,
    pendingRequests: pendingRequests.map(request => ({ ...request })),
    pendingStops: [...new Set(pendingRequests.map(request => request.floor))],
  };
}
