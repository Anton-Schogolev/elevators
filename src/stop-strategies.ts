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
  insertionIndex?(currentFloor: number, pending: readonly StopRequest[], request: StopRequest,
    boardingDirection?: TravelDirection): number;
}

export const firstRequestedFirst: StopStrategy = {
  choose: elevator => elevator.pendingRequests[0],
};

export const routeInsertion: StopStrategy = {
  choose: firstRequestedFirst.choose,
  insertionIndex(currentFloor, pending, request, boardingDirection) {
    const segmentIndex = pending.findIndex((stop, index) => {
      const from = index === 0 ? currentFloor : pending[index - 1].floor;
      const to = stop.floor;
      const direction = from < to ? "up" : "down";
      const onSegment = from !== to && request.floor >= Math.min(from, to) &&
        request.floor <= Math.max(from, to);
      return onSegment && (request.kind === "destination" || request.direction === direction);
    });
    let insertionIndex = pending.length;
    if (segmentIndex !== -1) {
      insertionIndex = request.floor === pending[segmentIndex].floor ? segmentIndex + 1 : segmentIndex;
    }
    if (request.kind !== "destination" || boardingDirection === undefined) return insertionIndex;

    const oppositePickupIndex = pending.findIndex(stop =>
      stop.kind === "pickup" && stop.floor === currentFloor && stop.direction !== boardingDirection);
    return oppositePickupIndex === -1 ? insertionIndex : Math.min(insertionIndex, oppositePickupIndex);
  },
};

export const nearestStopFirst: StopStrategy = {
  choose(elevator) {
    return elevator.pendingRequests.reduce<StopRequest | undefined>((nearest, request) => {
      if (nearest === undefined || floorDistance(request.floor, elevator.currentFloor) <
        floorDistance(nearest.floor, elevator.currentFloor)) {
        return request;
      }
      return nearest;
    }, undefined);
  },
};
