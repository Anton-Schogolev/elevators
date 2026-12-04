# Elevator simulation

A deterministic TypeScript simulation for a building with multiple elevators. The controller assigns pickups, and each elevator manages its route and boards passengers.

## Run

Use Node.js 24+ and npm. Node runs the TypeScript directly.

```sh
npm ci
npm test
npm run typecheck
```

[Building scenarios](tests.ts) cover complete trips, on-route pickups, and different assignment and stop strategies. One edge case checks that a passenger left behind by a full car gets another pickup without having to call again. [Unit tests](tests/unit) cover the individual rules.

## Use

```ts
import { ElevatorController } from "./src/controller.ts";
import { Elevator } from "./src/elevator.ts";
import { Passenger } from "./src/passenger.ts";

const building = new ElevatorController([new Elevator(0, 0), new Elevator(1, 4)]);

building.step([new Passenger(3, 0)]); // Elevator 1 arrives at floor 3.
building.step(); // The passenger boards.
```

Submit each passenger once. Call `step()` to advance time without adding passengers, and use `snapshots()` to inspect the cars.

## Assumptions

- Floors are integers, including basement floors. A building has at least one elevator, and each car has a unique ID. Capacity defaults to seven passengers.
- A tick moves each car at most one floor or gives it a stationary tick at a stop. Riders exit before waiting passengers board.
- The controller derives the pickup direction from the passenger's origin and destination. Passengers at the same floor heading the same way share a pickup and board in arrival order. Same-floor trips need no pickup.

## Scheduling

- **Assignment.** The controller reuses a car already serving the pickup. Otherwise, `directionAware` prefers a car moving toward the pickup in the requested direction, then the nearest idle car, then the nearest remaining car. The lower ID breaks distance ties. This lets a car already on its way pick up passengers with little extra travel. A full car can receive an assignment. The controller requeues passengers who cannot board and retries after that car leaves the pickup floor.
- **Routing.** `routeInsertion` fits new stops into the existing route and preserves the relative order of queued stops. A pickup fits on a segment going in its requested direction. A boarding passenger's new destination goes ahead of an opposite-direction pickup waiting at that same floor.

The [assignment strategy](src/assignment-strategies.ts) is injected into the controller, and the [stop strategy](src/stop-strategies.ts) is injected into each elevator. Tests compare `directionAware` with `nearestIdleFirst`, and FIFO with `nearestStopFirst`.

## With another day

I'd add a capacity-aware assignment strategy that considers whether a full car is likely to have room by the time it reaches the pickup. I'd compare it with the current strategy in a rush-hour test.

## How I worked

I used Codex to discuss the design, implement changes, and test them. I chose separate strategies for dispatch and routing, and moved boarding into the elevator while keeping reassignment in the controller. An early duplicate-passenger check introduced a separate batch-validation method. I asked Codex to undo it and put the check in the existing enqueue path.
