import { test } from "node:test";
import assert from "node:assert/strict";
import { Elevator, type PickupResult } from "./src/elevator.ts";
import { ElevatorController } from "./src/controller.ts";
import { Passenger } from "./src/passenger.ts";
import { directionAware, nearestIdleFirst, type AssignmentStrategy } from "./src/assignment-strategies.ts";
import { firstRequestedFirst, nearestStopFirst, type StopRequest } from "./src/stop-strategies.ts";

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

test("a passenger is picked up on the tick after arrival and exits at their destination", () => {
  const elevator = new Elevator(42, 0);
  const building = new ElevatorController([elevator]);
  const passenger = new Passenger(2, 4);

  building.step([passenger]);
  assert.equal(elevator.snapshot().currentFloor, 1);
  building.step();
  assert.equal(elevator.snapshot().currentFloor, 2);
  assert.equal(elevator.snapshot().passengerCount, 0);
  assert.equal(elevator.snapshot().pickupDirection, "up");

  building.step();
  assert.equal(elevator.snapshot().currentFloor, 2);
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [4]);

  building.step();
  building.step();
  assert.equal(elevator.snapshot().currentFloor, 4);
  assert.equal(elevator.snapshot().passengerCount, 1);
  building.step();
  assert.equal(elevator.snapshot().passengerCount, 0);
  assert.deepEqual(elevator.snapshot().pendingRequests, []);
});

test("a passenger at the elevator's current floor boards before the elevator advances", () => {
  const elevator = new Elevator(42, 4);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(4, -1)]);
  assert.equal(elevator.snapshot().currentFloor, 4);
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [-1]);

  building.step();
  assert.equal(elevator.snapshot().currentFloor, 3);
});

test("an on-route passenger is picked up and dropped off before the earlier destination", () => {
  const elevator = new Elevator(1, 1);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(1, 6)]);
  building.step([new Passenger(3, 5)]);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [3, 6]);

  building.step();
  assert.equal(elevator.snapshot().pickupDirection, "up");
  building.step();
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [5, 6]);

  building.step();
  building.step();
  building.step();
  const firstDropOff = elevator.snapshot();
  assert.equal(firstDropOff.currentFloor, 5);
  assert.equal(firstDropOff.passengerCount, 1);
  assert.deepEqual(firstDropOff.pendingRequests.map(request => request.floor), [6]);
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

test("the nearest elevator serves the trip using its supplied ID", () => {
  const farther = new Elevator(42, 0);
  const nearer = new Elevator(7, 4);
  const building = new ElevatorController([farther, nearer]);

  building.step([new Passenger(3, -1)]);
  assert.equal(farther.snapshot().currentFloor, 0);
  assert.equal(nearer.snapshot().currentFloor, 3);
  building.step();
  assert.equal(farther.snapshot().passengerCount, 0);
  assert.equal(nearer.snapshot().passengerCount, 1);
});

test("a custom assignment strategy selects a different elevator for a passenger", () => {
  const chooseLast: AssignmentStrategy = {
    choose: elevators => elevators[elevators.length - 1].id,
  };
  const standardNear = new Elevator(42, 0);
  const standardFar = new Elevator(7, 5);
  const customNear = new Elevator(42, 0);
  const customFar = new Elevator(7, 5);
  const standard = new ElevatorController([standardNear, standardFar]);
  const custom = new ElevatorController([customNear, customFar], chooseLast);

  standard.step([new Passenger(1, 3)]);
  custom.step([new Passenger(1, 3)]);
  assert.equal(standardNear.snapshot().currentFloor, 1);
  assert.equal(standardFar.snapshot().currentFloor, 5);
  assert.equal(customNear.snapshot().currentFloor, 0);
  assert.equal(customFar.snapshot().currentFloor, 4);
});

test("direction-aware assignment can schedule a pickup along a full elevator's route", () => {
  const directionalFull = new Elevator(42, 0, 1, nearestStopFirst);
  const directionalSpare = new Elevator(7, 2);
  const idleFirstFull = new Elevator(42, 0, 1, nearestStopFirst);
  const idleFirstSpare = new Elevator(7, 2);
  const directional = new ElevatorController([directionalFull, directionalSpare], directionAware);
  const idleFirst = new ElevatorController([idleFirstFull, idleFirstSpare], nearestIdleFirst);

  const buildings = [directional, idleFirst];
  buildings.forEach(building => {
    building.step([new Passenger(0, 6)]);
    building.step();
    building.step([new Passenger(3, 5)]);
  });
  assert.equal(directionalFull.snapshot().currentFloor, 2);
  assert.equal(directionalSpare.snapshot().currentFloor, 2);
  assert.equal(idleFirstFull.snapshot().currentFloor, 2);
  assert.equal(idleFirstSpare.snapshot().currentFloor, 3);
  assert.deepEqual(directionalFull.snapshot().pendingRequests.map(request => request.floor), [3, 6]);

  directional.step(); // The full car reaches floor 3.
  directional.step(); // The passenger cannot board.
  directional.step(); // The full car leaves floor 3.
  assert.equal(directionalFull.snapshot().currentFloor, 4);
  assert.equal(directionalSpare.snapshot().currentFloor, 2);
  directional.step(); // The other car is dispatched and reaches floor 3.
  directional.step();
  assert.equal(directionalFull.snapshot().passengerCount, 1);
  assert.equal(directionalSpare.snapshot().passengerCount, 1);
  assert.deepEqual(directionalSpare.snapshot().pendingRequests.map(request => request.floor), [5]);
});

test("the elevator's stop strategy controls the order of assigned passenger pickups", () => {
  const fifoElevator = new Elevator(42, 0, 7, firstRequestedFirst);
  const nearestElevator = new Elevator(42, 0, 7, nearestStopFirst);
  const fifo = new ElevatorController([fifoElevator]);
  const nearest = new ElevatorController([nearestElevator]);

  const buildings = [fifo, nearest];
  buildings.forEach(building => {
    building.step([new Passenger(4, 5), new Passenger(1, -1)]);
  });
  assert.deepEqual(fifoElevator.snapshot().pendingRequests.map(request => request.floor), [4, 1]);
  assert.equal(fifoElevator.snapshot().isWaiting, false);
  assert.deepEqual(nearestElevator.snapshot().pendingRequests.map(request => request.floor), [4]);
  assert.equal(nearestElevator.snapshot().pickupDirection, "down");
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

test("the car leaves and returns for an opposite-direction pickup on the same floor", () => {
  const elevator = new Elevator(1, 1);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(2, 1), new Passenger(2, 3)]);
  assert.equal(elevator.snapshot().pickupDirection, "down");
  building.step();
  const firstBoarding = elevator.snapshot();
  assert.equal(firstBoarding.passengerCount, 1);
  assert.deepEqual(firstBoarding.pendingRequests.map(request => request.floor), [1, 2]);

  building.step();
  assert.equal(elevator.snapshot().currentFloor, 1);
  building.step();
  assert.equal(elevator.snapshot().passengerCount, 0);

  building.step();
  const secondArrival = elevator.snapshot();
  assert.equal(secondArrival.currentFloor, 2);
  assert.equal(secondArrival.pickupDirection, "up");
  building.step();
  assert.equal(elevator.snapshot().passengerCount, 1);
  building.step();
  assert.equal(elevator.snapshot().currentFloor, 3);
  building.step();
  assert.equal(elevator.snapshot().passengerCount, 0);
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
  const elevator = new Elevator(42, 0, 1);
  const building = new ElevatorController([elevator]);

  building.step([new Passenger(0, 1)]);
  building.step();
  assert.equal(elevator.snapshot().passengerCount, 1);
  building.step([new Passenger(1, 2)]);

  assert.equal(elevator.snapshot().currentFloor, 1);
  assert.equal(elevator.snapshot().passengerCount, 1);
  assert.deepEqual(elevator.snapshot().pendingRequests.map(request => request.floor), [2]);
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
