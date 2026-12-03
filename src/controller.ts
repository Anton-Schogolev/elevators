import type { Elevator, ElevatorSnapshot } from "./elevator.ts";
import { directionAware, type AssignmentStrategy } from "./assignment-strategies.ts";
import { hallCallKey, type HallCall } from "./hall-call.ts";
import type { Passenger } from "./passenger.ts";

interface PickupQueue {
  readonly call: HallCall;
  passengers: Passenger[];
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
    for (const elevator of elevators) {
      const { id } = elevator.snapshot();
      if (this.elevators.has(id)) throw new RangeError(`Duplicate elevator ID: ${id}`);
      this.elevators.set(id, elevator);
    }
  }

  snapshots(): readonly ElevatorSnapshot[] {
    return Array.from(this.elevators.values(), elevator => elevator.snapshot());
  }

  step(newPassengers: readonly Passenger[] = []): void {
    for (const passenger of newPassengers) this.enqueue(passenger);
    for (const elevator of this.elevators.values()) elevator.unloadAtStop();

    for (const [key, pickup] of this.pickups) {
      const elevator = pickup.elevator ??= this.assignPickup(pickup);
      if (elevator === undefined || !isServing(elevator.snapshot(), pickup.call)) continue;

      let boarded = 0;
      while (boarded < pickup.passengers.length && elevator.board(pickup.passengers[boarded])) {
        boarded++;
      }
      if (boarded === pickup.passengers.length) {
        this.pickups.delete(key);
      } else {
        pickup.passengers = pickup.passengers.slice(boarded);
        pickup.elevator = undefined;
        pickup.retrying = true;
      }
    }

    for (const elevator of this.elevators.values()) elevator.step();
  }

  private enqueue(passenger: Passenger): void {
    if (passenger.startFloor === passenger.targetFloor ||
      this.submittedPassengers.has(passenger)) return;

    const call: HallCall = {
      floor: passenger.startFloor,
      direction: passenger.targetFloor > passenger.startFloor ? "up" : "down",
    };
    const key = hallCallKey(call);
    let pickup = this.pickups.get(key);
    if (pickup === undefined) {
      pickup = { call, passengers: [], retrying: false };
      this.pickups.set(key, pickup);
    }
    pickup.passengers.push(passenger);
    this.submittedPassengers.add(passenger);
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
    elevator.requestPickup(call);
    return elevator;
  }
}

function isServing(elevator: ElevatorSnapshot, call: HallCall): boolean {
  return elevator.isWaiting && elevator.currentFloor === call.floor &&
    elevator.pickupDirection === call.direction;
}
