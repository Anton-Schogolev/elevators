import { test } from "node:test";
import assert from "node:assert/strict";
import { Elevator } from "./src/elevator.ts";
import { ElevatorController } from "./src/controller.ts";
import { Passenger } from "./src/passenger.ts";
import { directionAware, nearestIdleFirst, type AssignmentStrategy } from "./src/assignment-strategies.ts";
import { firstRequestedFirst, nearestStopFirst } from "./src/stop-strategies.ts";

test("a passenger calls from floor 2 and gets off at floor 4", () => {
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

test("a second passenger gets picked up and dropped off along the first passenger's route", () => {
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

test("two passengers on the same floor get separate pickups when going opposite ways", () => {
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

test("a custom dispatcher sends a different car to the same call", () => {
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

  standard.step();
  assert.equal(standardNear.snapshot().passengerCount, 1);
  assert.equal(standardFar.snapshot().passengerCount, 0);
});

test("FIFO and nearest-stop routing serve the same calls in different orders", () => {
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

test("a second car picks up the passenger left behind by a full car", () => {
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
