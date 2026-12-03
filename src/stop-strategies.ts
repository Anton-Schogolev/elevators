import type { ElevatorSnapshot } from "./elevator.ts";
import type { TravelDirection } from "./hall-call.ts";
import { floorDistance } from "./floors.ts";

export type StopRequest =
  | { readonly kind: "destination"; readonly floor: number }
  | { readonly kind: "pickup"; readonly floor: number; readonly direction: TravelDirection };

export interface StopStrategy {
  // Return a pending request, or undefined only when there is no work.
  choose(elevator: ElevatorSnapshot): StopRequest | undefined;
  // Return an insertion index. Strategies without this method append new requests.
  insertionIndex?(currentFloor: number, pending: readonly StopRequest[], request: StopRequest): number;
}

export const firstRequestedFirst: StopStrategy = {
  choose: elevator => elevator.pendingRequests[0],
};

export const routeInsertion: StopStrategy = {
  choose: firstRequestedFirst.choose,
  insertionIndex(currentFloor, pending, request) {
    let from = currentFloor;
    for (const [index, stop] of pending.entries()) {
      const to = stop.floor;
      const direction = from < to ? "up" : "down";
      const onSegment = from !== to && request.floor >= Math.min(from, to) &&
        request.floor <= Math.max(from, to);
      if (onSegment && (request.kind === "destination" || request.direction === direction)) {
        return request.floor === to ? index + 1 : index;
      }
      from = to;
    }
    return pending.length;
  },
};

export const nearestStopFirst: StopStrategy = {
  choose(elevator) {
    let nearest: StopRequest | undefined;
    for (const request of elevator.pendingRequests) {
      if (nearest === undefined || floorDistance(request.floor, elevator.currentFloor) <
        floorDistance(nearest.floor, elevator.currentFloor)) {
        nearest = request;
      }
    }
    return nearest;
  },
};
