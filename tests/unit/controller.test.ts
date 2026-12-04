import { test } from "node:test";
import assert from "node:assert/strict";
import { Elevator, type PickupResult } from "../../src/elevator.ts";
import { ElevatorController } from "../../src/controller.ts";
import { Passenger } from "../../src/passenger.ts";
import type { StopRequest } from "../../src/stop-strategies.ts";

test("the controller requeues every directional pickup released in one elevator step", () => {
  class ReleasingElevator extends Elevator {
    protected release = true;

    override step(): PickupResult | undefined {
      if (!this.release) return super.step();
      this.release = false;
      return new Map([
        ["1:up", { waiting: [new Passenger(1, 2)] }],
        ["1:down", { waiting: [new Passenger(1, 0)] }],
      ]);
    }
  }

  const receiver = new Elevator(1, 0);
  const building = new ElevatorController([new ReleasingElevator(0, -5), receiver], {
    choose: () => 1,
  });
  building.step();
  building.step();

  assert.equal(receiver.snapshot().pickupDirection, "up");
  assert.deepEqual(receiver.snapshot().pendingRequests, [
    { kind: "pickup", floor: 1, direction: "down" },
  ]);
});

test("an opposite-direction pickup waits until the car finishes its current route segment", () => {
  const elevator = new Elevator(1, 1);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(1, 6)]);
  building.step([new Passenger(3, 2)]);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [6, 3]);

  building.step();
  const passing = elevator.snapshot();
  assert.equal(passing.currentFloor, 3);
  assert.equal(passing.isWaiting, false);

  for (let tick = 0; tick < 7; tick++) building.step();
  const pickup = elevator.snapshot();
  assert.equal(pickup.currentFloor, 3);
  assert.equal(pickup.pickupDirection, "down");
  assert.equal(pickup.passengerCount, 0);
});

test("an opposite-direction pickup waits even if requested while the car passes that floor", () => {
  const elevator = new Elevator(1, 1);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(1, 6)]);
  building.step();
  building.step();
  assert.equal(elevator.snapshot().currentFloor, 3);

  building.step([new Passenger(3, 2)]);
  const state = elevator.snapshot();
  assert.equal(state.currentFloor, 4);
  assert.deepEqual(state.pendingRequests.map(request => request.floor), [6, 3]);
});

test("passengers heading in the same direction share a pickup and board in arrival order", () => {
  let assignments = 0;
  const elevator = new Elevator(42, 0, 2);
  const building = new ElevatorController([elevator], {
    choose: () => { assignments++; return 42; },
  });

  building.step([new Passenger(2, 3)]);
  building.step([new Passenger(2, 4), new Passenger(2, 5)]);
  building.step();

  assert.equal(assignments, 1);
  assert.equal(elevator.snapshot().passengerCount, 2);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [3, 4]);
});

test("a passenger left behind by a full car is picked up without resubmitting", () => {
  const elevator = new Elevator(42, 0, 1);
  const assignments: { floor: number; passengerCount: number }[] = [];
  const building = new ElevatorController([elevator], {
    choose: ([car]) => {
      assignments.push({ floor: car.currentFloor, passengerCount: car.passengerCount });
      return car.id;
    },
  });

  building.step([new Passenger(0, 1), new Passenger(0, 2)]);
  building.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests, []);
  assert.deepEqual(assignments, [{ floor: 0, passengerCount: 0 }]);

  building.step();
  assert.equal(elevator.snapshot().passengerCount, 0);
  assert.deepEqual(assignments, [
    { floor: 0, passengerCount: 0 },
    { floor: 1, passengerCount: 1 },
  ]);
  building.step();
  assert.equal(elevator.snapshot().currentFloor, 0);
  assert.equal(elevator.snapshot().pickupDirection, "up");
  building.step();
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [2]);
});

test("passengers exiting at a pickup free seats before boarding", () => {
  const elevator = new Elevator(42, 4, 1);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(4, 3)]);
  assert.equal(elevator.snapshot().currentFloor, 4);
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [3]);

  building.step();
  assert.equal(elevator.snapshot().currentFloor, 3);
  assert.equal(elevator.snapshot().passengerCount, 1);

  building.step([new Passenger(3, -1)]);
  assert.equal(elevator.snapshot().currentFloor, 3);
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [-1]);
});

test("a same-floor trip does not create a pickup", () => {
  const elevator = new Elevator(42, 0);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(8, 8)]);
  assert.equal(elevator.snapshot().currentFloor, 0);
  assert.equal(elevator.snapshot().passengerCount, 0);
  assert.deepEqual(elevator.snapshot().pendingRequests, []);
});

test("a building's snapshots cannot be used to remove elevators or change their state", () => {
  const building = new ElevatorController([new Elevator(42, 0), new Elevator(7, 4)]);
  building.step([new Passenger(3, 0)]);
  const before = building.snapshots();
  const snapshots = building.snapshots();
  (snapshots[0].pendingRequests as StopRequest[]).push({ kind: "destination", floor: 4 });
  (snapshots[0] as { currentFloor: number }).currentFloor = 3;
  (snapshots as unknown[]).pop();
  assert.deepEqual(building.snapshots(), before);
});
