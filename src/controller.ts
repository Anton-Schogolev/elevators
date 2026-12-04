import type { Elevator, ElevatorSnapshot, PickupResult } from "./elevator.ts";
import { directionAware, type AssignmentStrategy } from "./assignment-strategies.ts";
import { hallCallKey, passengerPickup, type HallCall } from "./hall-call.ts";
import type { Passenger } from "./passenger.ts";

interface PickupQueue {
  readonly call: HallCall;
  waiting: Passenger[];
  elevator?: Elevator;
  departingElevator?: Elevator;
}

export class ElevatorController {
  protected readonly elevators = new Map<number, Elevator>();
  protected readonly assignmentStrategy: AssignmentStrategy;
  protected readonly pickups = new Map<string, PickupQueue>();
  protected readonly submittedPassengerIds = new Set<string>();

  constructor(elevators: readonly Elevator[],
    assignmentStrategy: AssignmentStrategy = directionAware) {
    this.assignmentStrategy = assignmentStrategy;
    elevators.forEach(elevator => {
      const { id } = elevator.snapshot();
      if (this.elevators.has(id)) throw new RangeError(`Duplicate elevator ID: ${id}`);
      this.elevators.set(id, elevator);
    });
  }

  snapshots(): readonly ElevatorSnapshot[] {
    return Array.from(this.elevators.values(), elevator => elevator.snapshot());
  }

  step(newPassengers: readonly Passenger[] = []): void {
    newPassengers.forEach(passenger => this.enqueue(passenger));

    this.pickups.forEach(pickup => {
      if (pickup.waiting.length === 0) return;

      const departingElevatorFloor = pickup.departingElevator?.snapshot().currentFloor;
      if (departingElevatorFloor === pickup.call.floor) return;
      pickup.departingElevator = undefined;

      pickup.elevator ??= this.assignPickup(pickup.call);
      const elevator = pickup.elevator;
      if (!elevator) return;
      pickup.waiting.forEach(passenger => elevator.enqueuePickup(passenger));
      pickup.waiting = [];
    });

    this.elevators.forEach(elevator => {
      const result = elevator.step();
      if (result) this.finishPickup(elevator, result);
    });
  }

  protected enqueue(passenger: Passenger): void {
    const call = passengerPickup(passenger);
    if (call === undefined) return;
    if (this.submittedPassengerIds.has(passenger.id)) {
      throw new Error(`Evil twin detected for passenger ${passenger.id}`);
    }

    const key = hallCallKey(call);
    let pickup = this.pickups.get(key);
    if (pickup === undefined) {
      pickup = { call, waiting: [] };
      this.pickups.set(key, pickup);
    }
    pickup.waiting.push(passenger);
    this.submittedPassengerIds.add(passenger.id);
  }

  protected finishPickup(elevator: Elevator, result: PickupResult): void {
    result.forEach(({ waiting, retryAfterDeparture }, key) => {
      const pickup = this.pickups.get(key);
      if (pickup?.elevator === elevator) {
        if (waiting.length === 0 && pickup.waiting.length === 0) {
          this.pickups.delete(key);
        } else {
          pickup.waiting = [...waiting, ...pickup.waiting];
          pickup.elevator = undefined;
          pickup.departingElevator = retryAfterDeparture ? elevator : undefined;
        }
      } else if (waiting.length > 0) {
        if (pickup) {
          pickup.waiting = [...pickup.waiting, ...waiting];
        } else {
          const call = passengerPickup(waiting[0]);
          if (call) this.pickups.set(key, { call, waiting: [...waiting] });
        }
      }
    });
  }

  protected assignPickup(call: HallCall): Elevator | undefined {
    const snapshots = this.snapshots();
    if (snapshots.length === 0) throw new Error("no elevators registered");

    const active = snapshots.find(elevator => isServing(elevator, call));
    const id = active?.id ?? this.assignmentStrategy.choose(snapshots, call);
    const elevator = this.elevators.get(id);
    if (elevator === undefined) throw new RangeError(`Unknown elevator ID: ${id}`);
    return elevator;
  }
}

function isServing(elevator: ElevatorSnapshot, call: HallCall): boolean {
  return elevator.isWaiting && elevator.currentFloor === call.floor &&
    elevator.pickupDirection === call.direction;
}
