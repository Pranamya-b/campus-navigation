const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { findShortestRoute, measureMapPath } = require("../indoor-routing.js");

const floorData = JSON.parse(readFileSync(
  path.join(__dirname, "..", "data", "indoor_ground_floor.json"),
  "utf8"
));
const firstFloorData = JSON.parse(readFileSync(
  path.join(__dirname, "..", "data", "indoor_first_floor.json"),
  "utf8"
));
const secondFloorData = JSON.parse(readFileSync(
  path.join(__dirname, "..", "data", "indoor_second_floor.json"),
  "utf8"
));
const graph = floorData.navigationGraph;
const locations = new Map(floorData.locations.map((location) => [location.id, location]));
const firstFloorGraph = firstFloorData.navigationGraph;
const firstFloorLocations = new Map(
  firstFloorData.locations.map((location) => [location.id, location])
);
const secondFloorGraph = secondFloorData.navigationGraph;
const secondFloorLocations = new Map(
  secondFloorData.locations.map((location) => [location.id, location])
);

function routeCostMatrix(navigationGraph) {
  const nodeIndexes = new Map(navigationGraph.nodes.map((nodeId, index) => [nodeId, index]));
  const distances = navigationGraph.nodes.map((_, row) =>
    navigationGraph.nodes.map((__, column) => row === column ? 0 : Infinity)
  );
  for (const edge of navigationGraph.edges) {
    if (edge.status === "unverified") continue;
    const cost = measureMapPath(edge.mapPath);
    const from = nodeIndexes.get(edge.from);
    const to = nodeIndexes.get(edge.to);
    distances[from][to] = Math.min(distances[from][to], cost);
    if (edge.bidirectional) distances[to][from] = Math.min(distances[to][from], cost);
  }
  for (let middle = 0; middle < navigationGraph.nodes.length; middle += 1) {
    for (let from = 0; from < navigationGraph.nodes.length; from += 1) {
      for (let to = 0; to < navigationGraph.nodes.length; to += 1) {
        distances[from][to] = Math.min(
          distances[from][to],
          distances[from][middle] + distances[middle][to]
        );
      }
    }
  }
  return { nodeIndexes, distances };
}

function segmentCrossesArea(start, end, bounds) {
  const [left, top, right, bottom] = bounds;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 2));
  for (let index = 1; index < steps; index += 1) {
    const progress = index / steps;
    const x = start[0] + dx * progress;
    const y = start[1] + dy * progress;
    if (x > left && x < right && y > top && y < bottom) return true;
  }
  return false;
}

test("every routable graph node has a matching ground-floor map position", () => {
  assert.equal(new Set(floorData.locations.map((location) => location.id)).size,
    floorData.locations.length, "location IDs must be unique");
  for (const nodeId of graph.nodes) {
    const location = locations.get(nodeId);
    assert.ok(location, `${nodeId} is missing a location record`);
    assert.equal(location.floor, "Ground Floor", `${nodeId} has the wrong floor`);
    assert.ok(Array.isArray(location.mapPosition), `${nodeId} has no route position`);
    assert.equal(location.mapPosition.length, 2, `${nodeId} map position must be [x, y]`);
    const [x, y] = location.mapPosition;
    assert.ok(x >= 0 && x <= floorData.building.mapGeometry.imageWidth,
      `${nodeId} x position is outside the plan`);
    assert.ok(y >= 0 && y <= floorData.building.mapGeometry.imageHeight,
      `${nodeId} y position is outside the plan`);
  }
});

test("every graph edge joins its nodes at valid door or corridor points", () => {
  for (const edge of graph.edges) {
    const from = locations.get(edge.from);
    const to = locations.get(edge.to);
    assert.ok(from && to, `${edge.from} -> ${edge.to} has a missing node`);
    assert.deepEqual(edge.mapPath[0], from.mapPosition, `${edge.from} path starts incorrectly`);
    assert.deepEqual(edge.mapPath.at(-1), to.mapPosition, `${edge.to} path ends incorrectly`);
    assert.ok(Number.isFinite(measureMapPath(edge.mapPath)), "edge must have positive map length");
    for (let index = 1; index < edge.mapPath.length; index += 1) {
      for (const area of graph.blockedAreas) {
        assert.equal(segmentCrossesArea(edge.mapPath[index - 1], edge.mapPath[index], area.bounds),
          false, `${edge.from} -> ${edge.to} crosses ${area.id}`);
      }
    }
  }
});

test("Dijkstra returns a shortest, continuous route for every connected pair", () => {
  const { nodeIndexes, distances } = routeCostMatrix(graph);
  for (const startId of graph.nodes) {
    for (const destinationId of graph.nodes) {
      const expected = distances[nodeIndexes.get(startId)][nodeIndexes.get(destinationId)];
      const route = findShortestRoute(graph, locations, startId, destinationId);
      if (!Number.isFinite(expected)) {
        assert.equal(route, null, `${startId} -> ${destinationId} should be unreachable`);
        continue;
      }

      assert.ok(route, `${startId} -> ${destinationId} should be reachable`);
      assert.ok(Math.abs(route.planDistance - expected) < 0.01,
        `${startId} -> ${destinationId} is not shortest`);
      assert.deepEqual(route.nodeIds, [startId, ...route.edges.map((edge) => edge.to)]);
      assert.deepEqual(route.edges[0]?.mapPath[0] ?? locations.get(startId).mapPosition,
        locations.get(startId).mapPosition, "route must start at the selected origin");
      assert.deepEqual(route.edges.at(-1)?.mapPath.at(-1) ?? locations.get(destinationId).mapPosition,
        locations.get(destinationId).mapPosition, "route must finish at the destination entrance");

      for (const edge of route.edges) {
        for (const area of graph.blockedAreas) {
          for (let index = 1; index < edge.mapPath.length; index += 1) {
            assert.equal(segmentCrossesArea(edge.mapPath[index - 1], edge.mapPath[index], area.bounds),
              false, `${startId} -> ${destinationId} crosses ${area.id}`);
          }
        }
      }
    }
  }
});

test("first-floor route data is connected and uses clear plan paths", () => {
  const studyAreas = firstFloorData.locations.filter((location) =>
    location.type === "study-area"
  );
  assert.equal(studyAreas.length, 1, "the first floor has one combined Study Area");
  assert.equal(studyAreas[0].id, "STUDY_AREA_F1");
  assert.equal(firstFloorGraph.nodes.includes("STUDY_AREA_UPPER_F1"), false);
  assert.equal(firstFloorGraph.nodes.includes("STUDY_AREA_LOWER_F1"), false);

  const selectableLocations = firstFloorGraph.nodes
    .map((nodeId) => firstFloorLocations.get(nodeId))
    .filter((location) =>
      location.type !== "corridor" && location.mapPositionType !== "corridor-waypoint"
    );
  assert.ok(selectableLocations.every((location) => location.type !== "corridor"),
    "corridor waypoints must not be selectable destinations");

  const library = firstFloorLocations.get("MAIN_LIBRARY_F1");
  assert.deepEqual(library.mapPosition, [1155, 725],
    "the library destination must be at its corridor doorway, not the central open area");
  const [openLeft, openTop, openRight, openBottom] =
    firstFloorGraph.blockedAreas.find((area) => area.id === "CENTRAL_OPEN_F1").bounds;
  assert.equal(library.mapPosition[0] > openLeft && library.mapPosition[0] < openRight
    && library.mapPosition[1] > openTop && library.mapPosition[1] < openBottom,
  false, "the library entrance must not be inside the open center");

  for (const nodeId of firstFloorGraph.nodes) {
    const location = firstFloorLocations.get(nodeId);
    assert.ok(location, `${nodeId} is missing a first-floor location`);
    assert.equal(location.floor, "First Floor");
    assert.ok(Array.isArray(location.mapPosition), `${nodeId} has no first-floor map position`);
    assert.ok(location.mapPosition[0] <= firstFloorData.building.mapGeometry.imageWidth);
    assert.ok(location.mapPosition[1] <= firstFloorData.building.mapGeometry.imageHeight);
  }

  for (const edge of firstFloorGraph.edges) {
    assert.deepEqual(edge.mapPath[0], firstFloorLocations.get(edge.from).mapPosition);
    assert.deepEqual(edge.mapPath.at(-1), firstFloorLocations.get(edge.to).mapPosition);
    assert.ok(Number.isFinite(measureMapPath(edge.mapPath)),
      `${edge.from} -> ${edge.to} must have non-zero length`);
    for (let index = 1; index < edge.mapPath.length; index += 1) {
      for (const area of firstFloorGraph.blockedAreas) {
        assert.equal(segmentCrossesArea(edge.mapPath[index - 1], edge.mapPath[index], area.bounds),
          false, `${edge.from} -> ${edge.to} crosses ${area.id}`);
      }
    }
  }

  const { nodeIndexes, distances } = routeCostMatrix(firstFloorGraph);
  for (const startId of firstFloorGraph.nodes) {
    for (const destinationId of firstFloorGraph.nodes) {
      const expected = distances[nodeIndexes.get(startId)][nodeIndexes.get(destinationId)];
      const route = findShortestRoute(firstFloorGraph, firstFloorLocations, startId, destinationId);
      if (!Number.isFinite(expected)) {
        assert.equal(route, null, `${startId} -> ${destinationId} should be unreachable`);
      } else {
        assert.ok(route, `${startId} -> ${destinationId} should be reachable`);
        assert.ok(Math.abs(route.planDistance - expected) < 0.01,
          `${startId} -> ${destinationId} is not shortest`);
      }
    }
  }

  const liftToLibrary = findShortestRoute(
    firstFloorGraph,
    firstFloorLocations,
    "LIFT_F1",
    "MAIN_LIBRARY_F1"
  );
  assert.ok(liftToLibrary, "Lift -> Main Library should be reachable");
  assert.deepEqual(liftToLibrary.edges.at(-1).mapPath.at(-1), library.mapPosition,
    "the blue route must finish at the Main Library doorway");
  assert.ok(liftToLibrary.planDistance < 900,
    "the shortest route should follow the nearby perimeter corridor, not loop around the whole floor");

  const liftToStudyArea = findShortestRoute(
    firstFloorGraph,
    firstFloorLocations,
    "LIFT_F1",
    "STUDY_AREA_F1"
  );
  assert.ok(liftToStudyArea, "Lift -> Study Area should be reachable");
  assert.deepEqual(liftToStudyArea.edges.at(-1).mapPath.at(-1), studyAreas[0].mapPosition,
    "the Study Area route must end at its single upper-corridor entrance");
});

test("second-floor locations, corridors, and shortest paths match the supplied plan", () => {
  assert.equal(secondFloorData.building.floorId, "second-floor");
  assert.equal(secondFloorData.building.mapGeometry.imageWidth, 1152);
  assert.equal(secondFloorData.building.mapGeometry.imageHeight, 768);
  assert.ok(new Set([
    ...floorData.locations.map((location) => location.id),
    ...firstFloorData.locations.map((location) => location.id),
    ...secondFloorData.locations.map((location) => location.id)
  ]).size === floorData.locations.length
    + firstFloorData.locations.length
    + secondFloorData.locations.length,
  "location IDs must be unique across all three floors");
  assert.ok(secondFloorGraph.nodes.includes("ML_LAB_F2"));
  assert.ok(secondFloorGraph.nodes.includes("AIML_HOD_F2"));
  assert.ok(secondFloorGraph.nodes.includes("STAIR_TO_F1_F2"));
  assert.ok(secondFloorGraph.nodes.includes("STAIR_TO_F3_F2"));

  for (const nodeId of secondFloorGraph.nodes) {
    const location = secondFloorLocations.get(nodeId);
    assert.ok(location, `${nodeId} is missing a second-floor location`);
    assert.equal(location.floor, "Second Floor");
    assert.ok(Array.isArray(location.mapPosition), `${nodeId} has no map position`);
    assert.ok(location.mapPosition[0] <= secondFloorData.building.mapGeometry.imageWidth);
    assert.ok(location.mapPosition[1] <= secondFloorData.building.mapGeometry.imageHeight);
  }

  for (const edge of secondFloorGraph.edges) {
    assert.deepEqual(edge.mapPath[0], secondFloorLocations.get(edge.from).mapPosition);
    assert.deepEqual(edge.mapPath.at(-1), secondFloorLocations.get(edge.to).mapPosition);
    assert.ok(Number.isFinite(measureMapPath(edge.mapPath)));
    for (let index = 1; index < edge.mapPath.length; index += 1) {
      for (const area of secondFloorGraph.blockedAreas) {
        assert.equal(segmentCrossesArea(edge.mapPath[index - 1], edge.mapPath[index], area.bounds),
          false, `${edge.from} -> ${edge.to} crosses ${area.id}`);
      }
    }
  }

  const { nodeIndexes, distances } = routeCostMatrix(secondFloorGraph);
  for (const startId of secondFloorGraph.nodes) {
    for (const destinationId of secondFloorGraph.nodes) {
      const expected = distances[nodeIndexes.get(startId)][nodeIndexes.get(destinationId)];
      const route = findShortestRoute(secondFloorGraph, secondFloorLocations, startId, destinationId);
      if (!Number.isFinite(expected)) {
        assert.equal(route, null, `${startId} -> ${destinationId} should be unreachable`);
      } else {
        assert.ok(route, `${startId} -> ${destinationId} should be reachable`);
        assert.ok(Math.abs(route.planDistance - expected) < 0.01,
          `${startId} -> ${destinationId} is not shortest`);
      }
    }
  }

  assert.ok(findShortestRoute(secondFloorGraph, secondFloorLocations, "LIFT_F2", "ML_LAB_F2"));
  assert.ok(findShortestRoute(secondFloorGraph, secondFloorLocations, "LIFT_F2", "STAIR_TO_F1_F2"));
  assert.ok(findShortestRoute(secondFloorGraph, secondFloorLocations, "LIFT_F2", "STAIR_TO_F3_F2"));
});

test("lift and staircase connectors link all mapped floors", () => {
  assert.deepEqual(floorData.floorConnections, [{
    from: "LIFT_G0",
    to: "LIFT_F1",
    type: "lift",
    status: "site-reported",
    bidirectional: true
  }, {
    from: "LIFT_F1",
    to: "LIFT_F2",
    type: "lift",
    status: "photo-confirmed",
    bidirectional: true
  }, {
    from: "STAIR_NEXT_F1",
    to: "STAIR_TO_F1_F2",
    type: "stairs",
    status: "map-inferred",
    bidirectional: true
  }]);
  assert.ok(findShortestRoute(graph, locations, "ENT_G0", "LIFT_G0"));
  assert.ok(findShortestRoute(firstFloorGraph, firstFloorLocations, "LIFT_F1", "MAIN_LIBRARY_F1"));
  assert.ok(findShortestRoute(secondFloorGraph, secondFloorLocations, "LIFT_F2", "AIML_HOD_F2"));
  assert.ok(findShortestRoute(firstFloorGraph, firstFloorLocations, "STAIR_NEXT_F1", "LIFT_F1"));
  assert.ok(findShortestRoute(secondFloorGraph, secondFloorLocations, "STAIR_TO_F1_F2", "LIFT_F2"));
  assert.equal(firstFloorData.navigationGraph.nodes.includes("EXIT_F1"), true);
  assert.equal(findShortestRoute(firstFloorGraph, firstFloorLocations, "LIFT_F1", "EXIT_F1"), null,
    "the college exit remains unroutable until its corridor access is verified");
});

test("nearby destinations use local corridor waypoints for the shortest route", () => {
  const route = findShortestRoute(graph, locations, "TOILET_M_G0", "HALL_SMV_G0");
  assert.ok(route, "Men's Toilet -> Sir M. Visvesvaraya Hall should be reachable");
  assert.equal(route.planDistance, 66);
  assert.deepEqual(route.nodeIds, [
    "TOILET_M_G0",
    "COR_TOP_TOILET_G0",
    "COR_TOP_RIGHT_G0",
    "HALL_SMV_G0"
  ]);
});

test("bidirectional routes work both ways, including the Hall of Dr. Homi J. Bhabha", () => {
  for (const edge of graph.edges.filter((candidate) => candidate.bidirectional)) {
    const forward = findShortestRoute(graph, locations, edge.from, edge.to);
    const reverse = findShortestRoute(graph, locations, edge.to, edge.from);
    assert.ok(forward, `${edge.from} -> ${edge.to} should be reachable`);
    assert.ok(reverse, `${edge.to} -> ${edge.from} should be reachable`);
    assert.ok(Math.abs(forward.planDistance - reverse.planDistance) < 0.01);
  }

  const entranceRoute = findShortestRoute(graph, locations, "ENT_G0", "HALL_HJB_G0");
  assert.ok(entranceRoute, "Main Entrance -> Dr. Homi J. Bhabha Hall should be reachable");
  assert.equal(entranceRoute.edges.at(-1).to, "HALL_HJB_G0");
});

test("unmapped and non-walkable locations are not offered as route nodes", () => {
  assert.equal(graph.nodes.includes("CENTRAL_OPEN_G0"), false);
  assert.equal(graph.nodes.includes("LIB_INFO_G0"), false);
  assert.equal(findShortestRoute(graph, locations, "ENT_G0", "LIB_INFO_G0"), null);
  assert.equal(findShortestRoute(graph, locations, "ENT_G0", "UNKNOWN"), null);
});
