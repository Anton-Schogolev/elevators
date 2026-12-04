import { routeInsertion, type StopRequest, type StopStrategy } from "./stop-strategies.ts";
import { hallCallKey, passengerPickup, type TravelDirection } from "./hall-call.ts";
import type { Passenger } from "./passenger.ts";

export type Direction = TravelDirection | "idle";

export interface PickupResult {
  readonly floor: number;
  readonly pickupDirection: TravelDirection;
  readonly leftBehind: readonly Passenger[];
}

export interface ElevatorSnapshot {
  readonly id: number;
  readonly capacity: number;
  readonly passengerCount: number;
  readonly currentFloor: number;
  readonly direction: Direction;
  readonly isWaiting: boolean;
  readonly pickupDirection: TravelDirection | undefined;
  readonly pendingRequests: readonly StopRequest[];
}

export class Elevator {
  protected readonly id: number;
  protected readonly capacity: number;
  protected readonly passengers = new Map<string, Passenger>();
  protected readonly pickups = new Map<string, Passenger[]>();
  protected readonly stopStrategy: StopStrategy;
  protected currentFloor: number;
  protected direction: Direction = "idle";
  protected isWaiting = false;
  protected pickupDirection: TravelDirection | undefined;
  protected readonly requests: StopRequest[] = [];

  constructor(id: number, startingFloor: number, capacity = 7,
    stopStrategy: StopStrategy = routeInsertion) {
    this.id = id;
    this.capacity = capacity;
    this.currentFloor = startingFloor;
    this.stopStrategy = stopStrategy;
  }

  snapshot(): ElevatorSnapshot {
    return {
      id: this.id,
      capacity: this.capacity,
      passengerCount: this.passengers.size,
      currentFloor: this.currentFloor,
      direction: this.direction,
      isWaiting: this.isWaiting,
      pickupDirection: this.pickupDirection,
      pendingRequests: this.requests.map(request => ({ ...request })),
    };
  }

  enqueuePickup(passenger: Passenger): void {
    const call = passengerPickup(passenger);
    if (call === undefined) return;
    const key = hallCallKey(call);
    const waiting = this.pickups.get(key);
    if (waiting === undefined) {
      this.schedule({ ...call, kind: "pickup" });
      this.pickups.set(key, [passenger]);
    } else {
      waiting.push(passenger);
    }
  }

  protected unloadAtStop(): void {
    this.passengers.forEach(passenger => {
      if (passenger.targetFloor === this.currentFloor) this.passengers.delete(passenger.id);
    });
  }

  protected boardAtStop(): PickupResult | undefined {
    const direction = this.pickupDirection;
    if (direction === undefined) return undefined;

    const key = hallCallKey({ floor: this.currentFloor, direction });
    const waiting = this.pickups.get(key);
    if (waiting === undefined) return undefined;

    const boardingCount = Math.min(waiting.length, this.capacity - this.passengers.size);
    waiting.slice(0, boardingCount).forEach(passenger => {
      if (this.passengers.has(passenger.id)) {
        throw new Error("Passenger is already aboard this elevator");
      }
      this.schedule({ kind: "destination", floor: passenger.targetFloor }, direction);
      this.passengers.set(passenger.id, passenger);
    });
    this.pickups.delete(key);
    return { floor: this.currentFloor, pickupDirection: direction, leftBehind: waiting.slice(boardingCount) };
  }

  step(): PickupResult | undefined {
    if (this.isWaiting) {
      this.unloadAtStop();
      const pickup = this.boardAtStop();
      this.isWaiting = false;
      this.pickupDirection = undefined;
      return pickup;
    }
    const target = this.stopStrategy.choose(this.snapshot());
    if (target === undefined) return undefined;

    if (target.floor !== this.currentFloor) {
      this.direction = target.floor > this.currentFloor ? "up" : "down";
      this.currentFloor += Math.sign(target.floor - this.currentFloor);
    }
    if (this.currentFloor === target.floor) this.serve(target);
    return undefined;
  }

  protected schedule(request: StopRequest, boardingDirection?: TravelDirection): void {
    const index = this.stopStrategy.insertionIndex?.(this.currentFloor, this.requests, request, boardingDirection);
    if (request.floor === this.currentFloor && (request.kind === "destination" ||
      this.pickupDirection === request.direction ||
      (this.pickupDirection === undefined && (index === undefined || index === 0)))) {
      this.serve(request);
      return;
    }
    if (this.requestIndex(request) === -1) {
      this.requests.splice(index ?? this.requests.length, 0, request);
    }
  }

  protected requestIndex(request: StopRequest): number {
    const key = requestKey(request);
    return this.requests.findIndex(pending => requestKey(pending) === key);
  }

  protected removeRequest(request: StopRequest): void {
    const index = this.requestIndex(request);
    if (index !== -1) this.requests.splice(index, 1);
  }

  protected serve(request: StopRequest): void {
    this.removeRequest(request);
    if (request.kind === "pickup") {
      this.removeRequest({ kind: "destination", floor: request.floor });
      this.pickupDirection = request.direction;
    } else if (!this.isWaiting) {
      this.pickupDirection = undefined;
    }
    this.isWaiting = true;
    if (this.requests.length === 0) this.direction = "idle";
  }
}

function requestKey(request: StopRequest): string {
  return request.kind === "pickup"
    ? `pickup:${hallCallKey(request)}` : `destination:${request.floor}`;
}
