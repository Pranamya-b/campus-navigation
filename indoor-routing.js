(function (root, factory) {
  const routing = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = routing;
  } else {
    root.IndoorRouting = routing;
  }
})(globalThis, function () {
  const EPSILON = 0.001;

  function getLocation(locationsById, id) {
    return locationsById instanceof Map
      ? locationsById.get(id)
      : locationsById[id];
  }

  function positionsMatch(first, second) {
    return Array.isArray(first)
      && Array.isArray(second)
      && first.length === 2
      && second.length === 2
      && Math.abs(first[0] - second[0]) <= EPSILON
      && Math.abs(first[1] - second[1]) <= EPSILON;
  }

  function measureMapPath(points) {
    if (!Array.isArray(points) || points.length < 2) return Infinity;
    let distance = 0;
    for (let index = 1; index < points.length; index += 1) {
      const previous = points[index - 1];
      const current = points[index];
      if (!Array.isArray(previous) || !Array.isArray(current)
        || previous.length !== 2 || current.length !== 2
        || !previous.every(Number.isFinite) || !current.every(Number.isFinite)) {
        return Infinity;
      }
      distance += Math.hypot(current[0] - previous[0], current[1] - previous[1]);
    }
    return distance > 0 ? distance : Infinity;
  }

  function segmentEntersArea(start, end, bounds) {
    const [left, top, right, bottom] = bounds;
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const parameters = [0, 1];

    if (Math.abs(dx) > EPSILON) {
      parameters.push((left - start[0]) / dx, (right - start[0]) / dx);
    }
    if (Math.abs(dy) > EPSILON) {
      parameters.push((top - start[1]) / dy, (bottom - start[1]) / dy);
    }

    parameters.sort((first, second) => first - second);
    for (let index = 1; index < parameters.length; index += 1) {
      const first = Math.max(0, parameters[index - 1]);
      const second = Math.min(1, parameters[index]);
      if (first >= second) continue;
      const middle = (first + second) / 2;
      const x = start[0] + dx * middle;
      const y = start[1] + dy * middle;
      if (x > left + EPSILON && x < right - EPSILON
        && y > top + EPSILON && y < bottom - EPSILON) {
        return true;
      }
    }
    return false;
  }

  function pathIsClear(points, blockedAreas) {
    return points.slice(1).every((point, index) =>
      blockedAreas.every((area) =>
        !segmentEntersArea(points[index], point, area.bounds)
      )
    );
  }

  function getValidEdgePath(edge, locationsById, blockedAreas) {
    const from = getLocation(locationsById, edge.from);
    const to = getLocation(locationsById, edge.to);
    const points = edge.mapPath;
    if (!from || !to
      || !positionsMatch(points && points[0], from.mapPosition)
      || !positionsMatch(points && points[points.length - 1], to.mapPosition)
      || !Number.isFinite(measureMapPath(points))
      || points.some((point) =>
        !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)
      )
      || !pathIsClear(points, blockedAreas)) {
      return null;
    }
    return points;
  }

  function findShortestRoute(navigationGraph, locationsById, startId, destinationId) {
    if (!navigationGraph
      || !Array.isArray(navigationGraph.nodes)
      || !Array.isArray(navigationGraph.edges)
      || !navigationGraph.nodes.includes(startId)
      || !navigationGraph.nodes.includes(destinationId)) {
      return null;
    }

    const blockedAreas = navigationGraph.blockedAreas || [];
    const usableEdges = navigationGraph.edges
      .filter((edge) => edge.status !== "unverified")
      .map((edge) => ({
        edge,
        points: getValidEdgePath(edge, locationsById, blockedAreas)
      }))
      .filter((entry) => entry.points);
    const distancesMeasured = navigationGraph.distancesMeasured === true
      && navigationGraph.edges.every((edge) =>
        Number.isFinite(edge.distanceMeters) && edge.distanceMeters >= 0
      );
    const distances = new Map(navigationGraph.nodes.map((nodeId) => [nodeId, Infinity]));
    const previous = new Map();
    const unvisited = new Set(navigationGraph.nodes);
    distances.set(startId, 0);

    while (unvisited.size > 0) {
      let currentId = null;
      let currentDistance = Infinity;
      for (const nodeId of unvisited) {
        const distance = distances.get(nodeId);
        if (distance < currentDistance) {
          currentId = nodeId;
          currentDistance = distance;
        }
      }

      if (currentId === null) break;
      if (currentId === destinationId) break;
      unvisited.delete(currentId);

      for (const entry of usableEdges) {
        const { edge, points } = entry;
        let nextId = null;
        let forward = true;
        if (edge.from === currentId) {
          nextId = edge.to;
        } else if (edge.bidirectional && edge.to === currentId) {
          nextId = edge.from;
          forward = false;
        }

        if (!nextId || !unvisited.has(nextId)) continue;
        const edgeDistance = distancesMeasured
          ? edge.distanceMeters
          : measureMapPath(points);
        const candidateDistance = currentDistance + edgeDistance;
        if (candidateDistance < distances.get(nextId)) {
          distances.set(nextId, candidateDistance);
          previous.set(nextId, {
            from: currentId,
            edge,
            points: forward ? points : [...points].reverse(),
            forward
          });
        }
      }
    }

    if (startId !== destinationId && !previous.has(destinationId)) return null;

    const edges = [];
    let nodeId = destinationId;
    while (nodeId !== startId) {
      const step = previous.get(nodeId);
      if (!step) return null;
      edges.unshift({
        ...step.edge,
        from: step.from,
        to: nodeId,
        forward: step.forward,
        mapPath: step.points
      });
      nodeId = step.from;
    }

    return {
      nodeIds: [startId, ...edges.map((edge) => edge.to)],
      edges,
      planDistance: edges.reduce((total, edge) => total + measureMapPath(edge.mapPath), 0),
      distanceMeters: distancesMeasured ? distances.get(destinationId) : null
    };
  }

  return { findShortestRoute, measureMapPath };
});
