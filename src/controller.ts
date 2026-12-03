import type { Elevator, ElevatorSnapshot, PickupResult } from "./elevator.ts";
import { directionAware, type AssignmentStrategy } from "./assignment-strategies.ts";
import { hallCallKey, passengerPickup, type HallCall } from "./hall-call.ts";
import type { Passenger } from "./passenger.ts";

interface PickupQueue {
  readonly call: HallCall;
  waiting: Passenger[];
  elevator?: Elevator;
  retrying: boolean;
}

export class ElevatorController {
  private readonly elevators = new Map<number, Elevator>();
  private readonly assignmentStrategy: AssignmentStrategy;
  private readonly pickups = new Map<string, PickupQueue>();
  private readonly submittedPassengers = new WeakSet<Passenger>();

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
      const elevator = pickup.elevator ??= this.assignPickup(pickup);
      if (elevator === undefined) return;
      pickup.waiting.forEach(passenger => elevator.enqueuePickup(passenger));
      pickup.waiting = [];
    });

    this.elevators.forEach(elevator => {
      const result = elevator.step();
      if (result !== undefined && "leftBehind" in result) this.finishPickup(elevator, result);
    });
  }

  private enqueue(passenger: Passenger): void {
    const call = passengerPickup(passenger);
    if (call === undefined || this.submittedPassengers.has(passenger)) return;

    const key = hallCallKey(call);
    let pickup = this.pickups.get(key);
    if (pickup === undefined) {
      pickup = { call, waiting: [], retrying: false };
      this.pickups.set(key, pickup);
    }
    pickup.waiting.push(passenger);
    this.submittedPassengers.add(passenger);
  }

  private finishPickup(elevator: Elevator, result: PickupResult): void {
    const key = hallCallKey({ floor: result.floor, direction: result.pickupDirection });
    const pickup = this.pickups.get(key);
    if (pickup?.elevator !== elevator) return;

    if (result.leftBehind.length === 0) {
      this.pickups.delete(key);
    } else {
      pickup.waiting = [...result.leftBehind];
      pickup.elevator = undefined;
      pickup.retrying = true;
    }
  }

  private assignPickup({ call, retrying }: PickupQueue): Elevator | undefined {
    const snapshots = this.snapshots();
    const candidates = retrying
      ? snapshots.filter(elevator => elevator.passengerCount < elevator.capacity)
      : snapshots;
    if (candidates.length === 0) return undefined;

    const active = candidates.find(elevator => isServing(elevator, call));
    const id = active?.id ?? this.assignmentStrategy.choose(candidates, call);
    const elevator = this.elevators.get(id);
    if (elevator === undefined) throw new RangeError(`Unknown elevator ID: ${id}`);
    return elevator;
  }
}

function isServing(elevator: ElevatorSnapshot, call: HallCall): boolean {
  return elevator.isWaiting && elevator.currentFloor === call.floor &&
    elevator.pickupDirection === call.direction;
}
