import type { HallCall } from "./hall-call.ts";
import type { ElevatorSnapshot } from "./elevator.ts";
import { floorDistance } from "./floors.ts";

export interface AssignmentStrategy {
  // Input is nonempty; return the ID of an elevator from that input.
  choose(elevators: readonly ElevatorSnapshot[], call: HallCall): number;
}

export const nearestIdleFirst: AssignmentStrategy = {
  choose(elevators, call) {
    const idle = elevators.filter(elevator =>
      elevator.pendingRequests.length === 0 && !elevator.isWaiting);
    const candidates = idle.length > 0 ? idle : elevators;
    return candidates.reduce((best, elevator) => {
      const distance = floorDistance(elevator.currentFloor, call.floor);
      const bestDistance = floorDistance(best.currentFloor, call.floor);
      return distance < bestDistance || (distance === bestDistance && elevator.id < best.id)
        ? elevator : best;
    }).id;
  },
};

export const directionAware: AssignmentStrategy = {
  choose(elevators, call) {
    const compatible = elevators.filter(elevator =>
      !elevator.isWaiting && elevator.pendingRequests.length > 0 &&
      elevator.direction === call.direction &&
      (call.direction === "up"
        ? elevator.currentFloor < call.floor
        : elevator.currentFloor > call.floor));
    return nearestIdleFirst.choose(compatible.length > 0 ? compatible : elevators, call);
  },
};
