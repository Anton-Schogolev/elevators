import { routeInsertion, type StopRequest, type StopStrategy } from "./stop-strategies.ts";
import { hallCallKey, type HallCall, type TravelDirection } from "./hall-call.ts";
import type { Passenger } from "./passenger.ts";

export type Direction = TravelDirection | "idle";

export interface StopService {
  readonly floor: number;
  readonly pickupDirection: TravelDirection | undefined;
}

export interface ElevatorSnapshot {
  readonly id: number;
  readonly capacity: number;
  readonly passengerCount: number;
  readonly currentFloor: number;
  readonly direction: Direction;
  readonly isWaiting: boolean;
  readonly pickupDirection: TravelDirection | undefined;
  readonly pendingStops: readonly number[];
  readonly pendingRequests: readonly StopRequest[];
}

export class Elevator {
  // Shared weak membership prevents one person occupying multiple elevators.
  private static readonly boardedPassengers = new WeakSet<Passenger>();
  private readonly id: number;
  private readonly capacity: number;
  private readonly passengers = new Map<string, Passenger>();
  private readonly stopStrategy: StopStrategy;
  private currentFloor: number;
  private direction: Direction = "idle";
  private isWaiting = false;
  private pickupDirection: TravelDirection | undefined;
  private readonly requests: StopRequest[] = [];

  constructor(id: number, startingFloor: number, capacity = 7,
    stopStrategy: StopStrategy = routeInsertion) {
    this.id = id;
    this.capacity = capacity;
    this.currentFloor = startingFloor;
    this.stopStrategy = stopStrategy;
  }

  snapshot(): ElevatorSnapshot {
    const pendingRequests = this.requests.map(request => ({ ...request }));
    return {
      id: this.id,
      capacity: this.capacity,
      passengerCount: this.passengers.size,
      currentFloor: this.currentFloor,
      direction: this.direction,
      isWaiting: this.isWaiting,
      pickupDirection: this.pickupDirection,
      pendingStops: [...new Set(pendingRequests.map(request => request.floor))],
      pendingRequests,
    };
  }

  board(passenger: Passenger): boolean {
    if (Elevator.boardedPassengers.has(passenger)) return false;
    if (passenger.startFloor !== this.currentFloor) {
      throw new RangeError("Passenger must start at the elevator's current floor");
    }
    if (this.passengers.size === this.capacity) return false;
    const desired = passenger.targetFloor === this.currentFloor ? undefined
      : passenger.targetFloor > this.currentFloor ? "up" : "down";
    if (desired !== undefined && this.pickupDirection !== undefined &&
      desired !== this.pickupDirection) return false;

    this.requestStop(passenger.targetFloor);
    const pickup: HallCall | undefined = desired === undefined ? undefined
      : { floor: this.currentFloor, direction: desired };
    if (this.pickupDirection === undefined && pickup !== undefined &&
      this.requestIndex({ kind: "pickup", ...pickup }) !== -1) {
      this.serve({ kind: "pickup", ...pickup });
    } else {
      this.requestStop(this.currentFloor);
    }
    this.passengers.set(passenger.id, passenger);
    Elevator.boardedPassengers.add(passenger);
    return true;
  }

  private exit(passenger: Passenger): void {
    this.passengers.delete(passenger.id);
    Elevator.boardedPassengers.delete(passenger);
  }

  unloadAtStop(): void {
    if (!this.isWaiting) return;
    for (const passenger of this.passengers.values()) {
      if (passenger.targetFloor === this.currentFloor) this.exit(passenger);
    }
  }

  requestStop(floor: number): void {
    this.schedule({ kind: "destination", floor });
  }

  requestPickup(call: HallCall): StopService | undefined {
    return this.schedule({ kind: "pickup", floor: call.floor, direction: call.direction });
  }

  step(): StopService | undefined {
    if (this.isWaiting) {
      this.unloadAtStop();
      this.isWaiting = false;
      this.pickupDirection = undefined;
      return undefined;
    }
    const target = this.stopStrategy.choose(this.snapshot());
    if (target === undefined) return undefined;

    if (target.floor !== this.currentFloor) {
      this.direction = target.floor > this.currentFloor ? "up" : "down";
      this.currentFloor += Math.sign(target.floor - this.currentFloor);
    }
    if (this.currentFloor === target.floor) return this.serve(target);
    return undefined;
  }

  private schedule(request: StopRequest): StopService | undefined {
    const index = this.stopStrategy.insertionIndex?.(this.currentFloor, this.requests, request);
    if (request.floor === this.currentFloor && (request.kind === "destination" ||
      this.pickupDirection === request.direction ||
      (this.pickupDirection === undefined && (index === undefined || index === 0)))) {
      return this.serve(request);
    }
    if (this.requestIndex(request) === -1) {
      this.requests.splice(index ?? this.requests.length, 0, request);
    }
    return undefined;
  }

  private requestIndex(request: StopRequest): number {
    const key = requestKey(request);
    return this.requests.findIndex(pending => requestKey(pending) === key);
  }

  private removeRequest(request: StopRequest): void {
    const index = this.requestIndex(request);
    if (index !== -1) this.requests.splice(index, 1);
  }

  private serve(request: StopRequest): StopService {
    this.removeRequest(request);
    if (request.kind === "pickup") {
      this.removeRequest({ kind: "destination", floor: request.floor });
      this.pickupDirection = request.direction;
    } else if (!this.isWaiting) {
      this.pickupDirection = undefined;
    }
    this.isWaiting = true;
    if (this.requests.length === 0) this.direction = "idle";
    return {
      floor: request.floor,
      pickupDirection: request.kind === "pickup" ? request.direction : undefined,
    };
  }
}

function requestKey(request: StopRequest): string {
  return request.kind === "pickup"
    ? `pickup:${hallCallKey(request)}` : `destination:${request.floor}`;
}
