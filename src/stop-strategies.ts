import type { TravelDirection } from "./hall-call.ts";
import { floorDistance } from "./floors.ts";

export type StopRequest =
  | { readonly kind: "destination"; readonly floor: number }
  | { readonly kind: "pickup"; readonly floor: number; readonly direction: TravelDirection };

export interface StopStrategy {
  // Return an insertion index. Strategies without this method append new requests.
  insertionIndex?(currentFloor: number, pending: readonly StopRequest[], request: StopRequest,
    boardingDirection?: TravelDirection): number;
}

export const firstRequestedFirst: StopStrategy = {};

export const routeInsertion: StopStrategy = {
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
  insertionIndex(currentFloor, pending, request) {
    const index = pending.findIndex((stop, index) => {
      const from = index === 0 ? currentFloor : pending[index - 1].floor;
      return floorDistance(from, request.floor) < floorDistance(from, stop.floor);
    });
    return index === -1 ? pending.length : index;
  },
};
