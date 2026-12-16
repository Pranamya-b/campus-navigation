(() => {
  const startSelect = document.getElementById("indoor-start");
  const startSearch = document.getElementById("indoor-start-search");
  const startSuggestions = document.getElementById("indoor-start-suggestions");
  const startSearchStatus = document.getElementById("indoor-start-search-status");
  const destinationSelect = document.getElementById("indoor-destination");
  const destinationSearch = document.getElementById("indoor-destination-search");
  const destinationSuggestions = document.getElementById("indoor-destination-suggestions");
  const destinationSearchStatus = document.getElementById("indoor-destination-search-status");
  const findButton = document.getElementById("find-indoor-route");
  const pauseButton = document.getElementById("pause-indoor-route");
  const resumeButton = document.getElementById("resume-indoor-route");
  const restartButton = document.getElementById("restart-indoor-route");
  const clearButton = document.getElementById("clear-indoor-route");
  const result = document.getElementById("indoor-route-result");
  const animationStatus = document.getElementById("indoor-animation-status");
  const missingList = document.getElementById("indoor-missing-list");
  const mapDistance = document.getElementById("indoor-map-distance");
  const secondFloorRouteOverlay = document.getElementById("indoor-route-overlay-second-floor");
  const secondFloorRouteHalo = document.getElementById("indoor-route-halo-second-floor");
  const secondFloorRouteLine = document.getElementById("indoor-route-line-second-floor");
  const secondFloorStartMarker = document.getElementById("indoor-start-marker-second-floor");
  const secondFloorDestinationMarker = document.getElementById("indoor-destination-marker-second-floor");
  const firstFloorRouteOverlay = document.getElementById("indoor-route-overlay-first-floor");
  const firstFloorRouteHalo = document.getElementById("indoor-route-halo-first-floor");
  const firstFloorRouteLine = document.getElementById("indoor-route-line-first-floor");
  const firstFloorStartMarker = document.getElementById("indoor-start-marker-first-floor");
  const firstFloorDestinationMarker = document.getElementById("indoor-destination-marker-first-floor");
  const routeOverlay = document.getElementById("indoor-route-overlay");
  const routeHalo = document.getElementById("indoor-route-halo");
  const routeLine = document.getElementById("indoor-route-line");
  const startMarker = document.getElementById("indoor-start-marker");
  const destinationMarker = document.getElementById("indoor-destination-marker");
  const travelerDot = document.getElementById("indoor-traveler-dot");
  const { findShortestRoute } = window.IndoorRouting;
  const floorOverlays = new Map([
    ["second-floor", secondFloorRouteOverlay],
    ["first-floor", firstFloorRouteOverlay],
    ["ground-floor", routeOverlay],
  ]);
  const floorPaths = new Map([
    ["second-floor", { line: secondFloorRouteLine, halo: secondFloorRouteHalo }],
    ["first-floor", { line: firstFloorRouteLine, halo: firstFloorRouteHalo }],
    ["ground-floor", { line: routeLine, halo: routeHalo }]
  ]);
  const floorMarkers = new Map([
    ["second-floor", { start: secondFloorStartMarker, destination: secondFloorDestinationMarker }],
    ["first-floor", { start: firstFloorStartMarker, destination: firstFloorDestinationMarker }],
    ["ground-floor", { start: startMarker, destination: destinationMarker }],
  ]);

  const floorsById = new Map();
  const locationsById = new Map();
  const travelerDotBaseRadius = Number(travelerDot.getAttribute("r"));
  const travelerDotReferenceViewBoxWidth = routeOverlay.viewBox.baseVal.width;
  const floorTransitionAnimationLength = 280;
  let floorDataSets = [];
  let floorDataReady = false;
  let pendingSearchCount = 0;
  let activeRouteParts = [];
  let routeAnimationFrame = null;
  let activeRouteLength = 0;
  let activePartIndex = -1;
  let animationDuration = 0;
  let animationElapsed = 0;
  let animationStartedAt = null;
  let animationState = "idle";

  function getLocationLabel(location) {
    return `${location.name} · ${location.floor} · ${location.type} · ${location.status}`;
  }

  function addOption(select, location) {
    const option = new Option(getLocationLabel(location), location.id);
    option.dataset.searchName = location.name;
    option.dataset.searchText = `${location.name} ${location.floor} ${location.type}`.toLocaleLowerCase();
    option.dataset.floor = location.floor;
    select.add(option);
  }

  function updateFindButtonState() {
    findButton.disabled = !floorDataReady || pendingSearchCount > 0;
  }

  function createLocationPicker(select, search, suggestions, searchStatus, label) {
    let searchPending = false;
    let suppressSearchFocus = false;

    function setSearchPending(isPending) {
      if (searchPending === isPending) return;
      searchPending = isPending;
      pendingSearchCount += isPending ? 1 : -1;
      updateFindButtonState();
    }

    function closeSuggestions() {
      suggestions.replaceChildren();
      suggestions.hidden = true;
      search.setAttribute("aria-expanded", "false");
    }

    function focusSearchWithoutOpening() {
      if (document.activeElement !== search) {
        suppressSearchFocus = true;
        search.focus();
      }
    }

    function restoreSelection() {
      const wasSearchPending = searchPending;
      const selectedOption = select.selectedOptions[0];
      search.value = selectedOption?.dataset.searchName || "";
      setSearchPending(false);
      closeSuggestions();
      searchStatus.textContent = selectedOption
        ? `Selected ${selectedOption.dataset.searchName} · ${selectedOption.dataset.floor}.`
        : `Choose a ${label}.`;
      if (wasSearchPending) {
        result.textContent = `Click Find Route to show the selected ${label} route.`;
        mapDistance.textContent = `${label} selected`;
      }
    }

    function selectSuggestion(option) {
      const previousValue = select.value;
      const wasSearchPending = searchPending;
      select.value = option.value;
      search.value = option.dataset.searchName;
      setSearchPending(false);
      closeSuggestions();
      searchStatus.textContent =
        `Selected ${option.dataset.searchName} · ${option.dataset.floor}.`;

      if (previousValue !== option.value) {
        select.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (wasSearchPending) {
        clearRouteForSelectionChange();
      }
      focusSearchWithoutOpening();
    }

    function populateSuggestions(options) {
      suggestions.replaceChildren();
      for (const option of options) {
        const suggestion = document.createElement("li");
        suggestion.setAttribute("role", "option");
        suggestion.setAttribute("aria-selected", String(option.value === select.value));
        suggestion.tabIndex = 0;
        suggestion.textContent = `${option.dataset.searchName} · ${option.dataset.floor}`;
        suggestion.addEventListener("click", () => selectSuggestion(option));
        suggestion.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selectSuggestion(option);
          } else if (event.key === "ArrowDown" && suggestion.nextElementSibling) {
            event.preventDefault();
            suggestion.nextElementSibling.focus();
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            if (suggestion.previousElementSibling) suggestion.previousElementSibling.focus();
            else search.focus();
          } else if (event.key === "Escape") {
            restoreSelection();
            focusSearchWithoutOpening();
          }
        });
        suggestions.appendChild(suggestion);
      }

      suggestions.hidden = options.length === 0;
      search.setAttribute("aria-expanded", String(options.length > 0));
    }

    function showAllSuggestions() {
      const options = Array.from(select.options);
      const selectedIndex = options.findIndex((option) => option.value === select.value);
      if (selectedIndex > 0) options.unshift(options.splice(selectedIndex, 1)[0]);
      populateSuggestions(options);
      searchStatus.textContent = `Choose a ${label} or type to search.`;
    }

    function updateSuggestions() {
      const query = search.value.trim().toLocaleLowerCase();
      const options = Array.from(select.options);
      const matches = options
        .filter((option) => !query || option.dataset.searchText.includes(query))
        .sort((first, second) => {
          const firstRank = first.dataset.searchName.toLocaleLowerCase().startsWith(query) ? 0 : 1;
          const secondRank = second.dataset.searchName.toLocaleLowerCase().startsWith(query) ? 0 : 1;
          return firstRank - secondRank;
        });

      if (!searchPending) {
        setSearchPending(true);
        hideMapRoute();
        result.textContent = `Choose a ${label} from the matching results.`;
        mapDistance.textContent = `Choose a ${label}`;
      }

      populateSuggestions(matches);
      searchStatus.textContent = matches.length
        ? query
          ? `${matches.length} matching ${label}${matches.length === 1 ? "" : "s"}. Choose one to use it.`
          : `Choose a ${label} or type to search.`
        : `No ${label}s match "${search.value.trim()}". Try another name.`;
    }

    function syncSelection() {
      const selectedOption = select.selectedOptions[0];
      search.value = selectedOption?.dataset.searchName || "";
      searchStatus.textContent = selectedOption
        ? `Selected ${selectedOption.dataset.searchName} · ${selectedOption.dataset.floor}.`
        : `Choose a ${label}.`;
    }

    select.addEventListener("change", () => {
      syncSelection();
      setSearchPending(false);
      closeSuggestions();
      updateFindButtonState();
      clearRouteForSelectionChange();
    });
    search.addEventListener("input", updateSuggestions);
    search.addEventListener("focus", () => {
      if (suppressSearchFocus) {
        suppressSearchFocus = false;
        return;
      }

      const selectedOption = select.selectedOptions[0];
      if (!searchPending && search.value === selectedOption?.dataset.searchName) {
        search.select();
        showAllSuggestions();
      } else {
        updateSuggestions();
      }
    });
    search.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" && !suggestions.hidden) {
        event.preventDefault();
        suggestions.firstElementChild?.focus();
      } else if (event.key === "Enter" && !suggestions.hidden) {
        event.preventDefault();
        const selectedOption = select.selectedOptions[0];
        if (!searchPending && search.value === selectedOption?.dataset.searchName) {
          closeSuggestions();
        } else {
          suggestions.firstElementChild?.click();
        }
      } else if (event.key === "Escape" && (searchPending || !suggestions.hidden)) {
        event.preventDefault();
        restoreSelection();
      }
    });

    return { syncSelection };
  }

  const startPicker = createLocationPicker(
    startSelect,
    startSearch,
    startSuggestions,
    startSearchStatus,
    "starting location"
  );
  const destinationPicker = createLocationPicker(
    destinationSelect,
    destinationSearch,
    destinationSuggestions,
    destinationSearchStatus,
    "destination"
  );

  function setMarkerPosition(marker, position) {
    marker.setAttribute("cx", position[0]);
    marker.setAttribute("cy", position[1]);
    marker.setAttribute("visibility", "visible");
  }

  function updateAnimationControls() {
    const routeAvailable = activeRouteLength > 0;
    pauseButton.disabled = animationState !== "running";
    resumeButton.disabled = animationState !== "paused";
    restartButton.disabled = !routeAvailable;
    clearButton.disabled = !routeAvailable;
  }

  function setActiveFloor(floorId) {
    const overlay = floorOverlays.get(floorId);
    if (!overlay) throw new Error(`Map overlay is unavailable for ${floorId}.`);
    travelerDot.setAttribute(
      "r",
      String(travelerDotBaseRadius * overlay.viewBox.baseVal.width / travelerDotReferenceViewBoxWidth)
    );
    if (travelerDot.parentNode !== overlay) overlay.appendChild(travelerDot);
  }

  function updateEndpointVisibility(floorId) {
    const startLocation = locationsById.get(startSelect.value);
    const destinationLocation = locationsById.get(destinationSelect.value);
    for (const [mapFloorId, markers] of floorMarkers) {
      markers.start.setAttribute("visibility",
        startLocation.floor === floorsById.get(mapFloorId).building.floor ? "visible" : "hidden");
      markers.destination.setAttribute("visibility",
        destinationLocation.floor === floorsById.get(mapFloorId).building.floor
          && startLocation.id !== destinationLocation.id ? "visible" : "hidden");
    }
  }

  function setTravelerProgress(progress) {
    let remainingDistance = activeRouteLength * progress;
    let partIndex = activeRouteParts.length - 1;
    for (let index = 0; index < activeRouteParts.length; index += 1) {
      if (remainingDistance <= activeRouteParts[index].animationLength
        || index === activeRouteParts.length - 1) {
        partIndex = index;
        break;
      }
      remainingDistance -= activeRouteParts[index].animationLength;
    }

    const part = activeRouteParts[partIndex];
    if (activePartIndex !== partIndex) {
      activePartIndex = partIndex;
      setActiveFloor(part.floorId);
      for (const [floorId, overlay] of floorOverlays) {
        overlay.classList.toggle("is-visible", activeRouteParts.some((routePart) =>
          routePart.floorId === floorId));
      }
      updateEndpointVisibility(part.floorId);
    }

    const partDistance = Math.min(remainingDistance, part.length);
    const position = part.line.getPointAtLength(partDistance);
    travelerDot.setAttribute("cx", position.x);
    travelerDot.setAttribute("cy", position.y);
    const distanceFromStart = activeRouteParts
      .slice(0, partIndex)
      .reduce((total, previousPart) => total + previousPart.animationLength, 0) + partDistance;
    const distanceToDestination = activeRouteLength - distanceFromStart;
    const activeMarkers = floorMarkers.get(part.floorId);
    const startClearance = Number(activeMarkers.start.getAttribute("r"))
      + Number(travelerDot.getAttribute("r"));
    const destinationClearance = Number(activeMarkers.destination.getAttribute("r"))
      + Number(travelerDot.getAttribute("r"));
    const overlapsEndpoint = distanceFromStart <= startClearance
      || distanceToDestination <= destinationClearance;
    travelerDot.setAttribute("visibility", overlapsEndpoint ? "hidden" : "visible");
  }

  function animateTraveler(timestamp) {
    if (animationStartedAt === null) animationStartedAt = timestamp;
    const elapsed = animationElapsed + timestamp - animationStartedAt;
    const progress = Math.min(elapsed / animationDuration, 1);
    setTravelerProgress(progress);

    if (progress === 1) {
      animationElapsed = animationDuration;
      animationStartedAt = null;
      routeAnimationFrame = null;
      animationState = "completed";
      animationStatus.textContent = "The direction dot reached the destination.";
      updateAnimationControls();
      return;
    }

    routeAnimationFrame = requestAnimationFrame(animateTraveler);
  }

  function startAnimation(restart) {
    if (!activeRouteLength) return;
    if (routeAnimationFrame !== null) cancelAnimationFrame(routeAnimationFrame);
    routeAnimationFrame = null;
    animationElapsed = restart ? 0 : animationElapsed;
    animationStartedAt = null;
    animationState = "running";
    if (restart) setTravelerProgress(0);
    animationStatus.textContent = "The direction dot is following the selected corridor route.";
    routeAnimationFrame = requestAnimationFrame(animateTraveler);
    updateAnimationControls();
  }

  function pauseAnimation() {
    if (animationState !== "running") return;
    if (animationStartedAt !== null) {
      animationElapsed += performance.now() - animationStartedAt;
    }
    if (routeAnimationFrame !== null) cancelAnimationFrame(routeAnimationFrame);
    routeAnimationFrame = null;
    animationStartedAt = null;
    animationState = "paused";
    animationStatus.textContent = "Route animation paused.";
    updateAnimationControls();
  }

  function hideMapRoute() {
    if (routeAnimationFrame !== null) {
      cancelAnimationFrame(routeAnimationFrame);
      routeAnimationFrame = null;
    }
    activeRouteLength = 0;
    activePartIndex = -1;
    activeRouteParts = [];
    animationDuration = 0;
    animationElapsed = 0;
    animationStartedAt = null;
    animationState = "idle";
    for (const [floorId, overlay] of floorOverlays) {
      overlay.classList.remove("is-visible");
      const { line, halo } = floorPaths.get(floorId);
      halo.setAttribute("d", "");
      line.setAttribute("d", "");
    }
    for (const markers of floorMarkers.values()) {
      for (const marker of [markers.start, markers.destination]) {
        marker.removeAttribute("cx");
        marker.removeAttribute("cy");
        marker.setAttribute("visibility", "hidden");
      }
    }
    travelerDot.removeAttribute("cx");
    travelerDot.removeAttribute("cy");
    travelerDot.setAttribute("visibility", "hidden");
    if (startSelect.value && locationsById.has(startSelect.value)) {
      const startFloor = [...floorsById.values()].find((floor) =>
        floor.building.floor === locationsById.get(startSelect.value).floor
      );
      if (startFloor) setActiveFloor(startFloor.building.floorId);
    }
    animationStatus.textContent = "";
    updateAnimationControls();
  }

  function drawMapRoute(routePlan) {
    activeRouteParts = [];
    activeRouteLength = 0;
    activePartIndex = -1;

    for (const segment of routePlan.segments) {
      const { line, halo } = floorPaths.get(segment.floorId);
      const points = [];
      for (const edge of segment.route.edges) {
        if (!Array.isArray(edge.mapPath) || edge.mapPath.length < 2) return false;
        if (points.length > 0) {
          const previousPoint = points[points.length - 1];
          const nextPoint = edge.mapPath[0];
          if (previousPoint[0] !== nextPoint[0] || previousPoint[1] !== nextPoint[1]) {
            return false;
          }
        }
        points.push(...edge.mapPath.slice(points.length > 0 ? 1 : 0));
      }

      if (points.length === 0) {
        points.push(locationsById.get(segment.route.nodeIds[0]).mapPosition);
      }
      const pathData = points
        .map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x} ${y}`)
        .join(" ");
      line.setAttribute("d", pathData);
      halo.setAttribute("d", pathData);
      const length = line.getTotalLength();
      const animationLength = length || floorTransitionAnimationLength;
      activeRouteParts.push({ floorId: segment.floorId, pathData, length, animationLength, line });
      activeRouteLength += animationLength;
    }

    const startPosition = locationsById.get(routePlan.startId).mapPosition;
    const destinationPosition = locationsById.get(routePlan.destinationId).mapPosition;
    if (!startPosition || !destinationPosition) return false;
    setActiveFloor(routePlan.startFloorId);
    for (const [floorId, overlay] of floorOverlays) {
      overlay.classList.toggle("is-visible", activeRouteParts.some((part) =>
        part.floorId === floorId));
    }
    for (const [floorId, markers] of floorMarkers) {
      if (floorId === routePlan.startFloorId) {
        setMarkerPosition(markers.start, startPosition);
      }
      if (floorId === routePlan.destinationFloorId) {
        setMarkerPosition(markers.destination, destinationPosition);
      }
    }
    updateEndpointVisibility(routePlan.startFloorId);

    if (!activeRouteLength) {
      travelerDot.setAttribute("visibility", "hidden");
      animationState = "idle";
      updateAnimationControls();
      return true;
    }

    setTravelerProgress(0);
    animationDuration = Math.max(4000, activeRouteLength / 70 * 1000);
    const prefersReducedMotion = window.matchMedia
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      animationState = "paused";
      animationStatus.textContent = "Route ready. Resume to animate the direction dot.";
      updateAnimationControls();
    } else {
      startAnimation(true);
    }
    return true;
  }

  function findRoutePlan(startId, destinationId) {
    const startLocation = locationsById.get(startId);
    const destinationLocation = locationsById.get(destinationId);
    const startFloor = [...floorsById.values()]
      .find((floor) => floor.building.floor === startLocation.floor);
    const destinationFloor = [...floorsById.values()]
      .find((floor) => floor.building.floor === destinationLocation.floor);
    if (!startFloor || !destinationFloor) return null;

    if (startFloor.building.floorId === destinationFloor.building.floorId) {
      const route = findShortestRoute(
        startFloor.navigationGraph,
        locationsById,
        startId,
        destinationId
      );
      return route && {
        startId,
        destinationId,
        startFloorId: startFloor.building.floorId,
        destinationFloorId: destinationFloor.building.floorId,
        segments: [{ floorId: startFloor.building.floorId, route }],
        transitions: []
      };
    }

    const candidates = [];
    const connections = floorDataSets.flatMap((floor) => floor.floorConnections || []);

    function extendRoute(currentFloor, currentNodeId, visitedFloorIds, segments, transitions) {
      for (const connection of connections) {
        if (connection.status === "unverified") continue;
        const from = locationsById.get(connection.from);
        const to = locationsById.get(connection.to);
        if (!from || !to) continue;

        const directions = [[from, to]];
        if (connection.bidirectional) directions.push([to, from]);
        for (const [startConnector, nextConnector] of directions) {
          const connectorFloor = [...floorsById.values()].find((floor) =>
            floor.building.floor === startConnector.floor
          );
          const nextFloor = [...floorsById.values()].find((floor) =>
            floor.building.floor === nextConnector.floor
          );
          if (!connectorFloor || !nextFloor
            || connectorFloor.building.floorId !== currentFloor.building.floorId
            || visitedFloorIds.has(nextFloor.building.floorId)) continue;

          const routeToConnector = findShortestRoute(
            currentFloor.navigationGraph,
            locationsById,
            currentNodeId,
            startConnector.id
          );
          if (!routeToConnector) continue;

          const nextSegments = [
            ...segments,
            { floorId: currentFloor.building.floorId, route: routeToConnector }
          ];
          const nextTransitions = [...transitions, connection];
          const visitedNextFloors = new Set(visitedFloorIds);
          visitedNextFloors.add(nextFloor.building.floorId);

          if (nextFloor.building.floorId === destinationFloor.building.floorId) {
            const finalRoute = findShortestRoute(
              nextFloor.navigationGraph,
              locationsById,
              nextConnector.id,
              destinationId
            );
            if (finalRoute) {
              const completeSegments = [
                ...nextSegments,
                { floorId: nextFloor.building.floorId, route: finalRoute }
              ];
              candidates.push({
                startId,
                destinationId,
                startFloorId: startFloor.building.floorId,
                destinationFloorId: destinationFloor.building.floorId,
                segments: completeSegments,
                transitions: nextTransitions,
                estimatedLength: completeSegments.reduce(
                  (total, segment) => total + segment.route.planDistance,
                  0
                )
              });
            }
          } else {
            extendRoute(
              nextFloor,
              nextConnector.id,
              visitedNextFloors,
              nextSegments,
              nextTransitions
            );
          }
        }
      }
    }

    extendRoute(startFloor, startId, new Set([startFloor.building.floorId]), [], []);
    candidates.sort((first, second) =>
      first.transitions.length - second.transitions.length
      || first.estimatedLength - second.estimatedLength
    );
    return candidates[0] || null;
  }

  function renderRoute() {
    const startId = startSelect.value;
    const destinationId = destinationSelect.value;
    result.replaceChildren();
    hideMapRoute();

    if (!startId || !destinationId) {
      mapDistance.textContent = "Select a start and destination";
      result.textContent = "Choose both a starting location and a destination.";
      return;
    }

    const routePlan = findRoutePlan(startId, destinationId);
    if (!routePlan) {
      mapDistance.textContent = "No mapped route available";
      result.textContent = locationsById.get(startId).floor !== locationsById.get(destinationId).floor
        ? "No mapped lift or staircase connection links these floors yet."
        : "No valid connected route is available. The location may be unmapped, unreachable, or connected only by an unverified passage.";
      return;
    }

    if (!drawMapRoute(routePlan)) {
      hideMapRoute();
      mapDistance.textContent = "Route unavailable";
      result.textContent =
        "The route could not be drawn because its map coordinates or corridor connections are incomplete.";
      return;
    }

    if (startId === destinationId) {
      mapDistance.textContent = "You are already at this location";
      result.textContent = "You are already at this location.";
      return;
    }

    const destination = locationsById.get(destinationId);
    const title = document.createElement("h3");
    title.textContent = `Route to ${destination.name} · ${destination.floor}`;
    result.appendChild(title);

    const provisional = routePlan.transitions.some((connection) => connection.status !== "measured")
      || routePlan.segments.some((segment) =>
        segment.route.edges.some((edge) => edge.status !== "measured")
      );
    if (provisional) {
      const warning = document.createElement("p");
      warning.className = "indoor-route-warning";
      warning.textContent =
        "Route follows the supplied floor plans. Building connections and exact room entrances still need on-site verification.";
      result.appendChild(warning);
    }

    const distance = document.createElement("p");
    const distanceSummary = routePlan.segments.map((segment) => {
      const floorName = floorsById.get(segment.floorId).building.floor;
      return segment.route.planDistance > 0
        ? `${floorName}: ~${Math.round(segment.route.planDistance)} plan units`
        : `${floorName}: at the floor connector`;
    });
    distance.textContent = routePlan.segments.length > 1
      ? `Shortest mapped route estimate: ${distanceSummary.join(" · ")}. Drawing units from different floor plans are shown separately and are not metres.`
      : `Shortest route estimate: ${Math.round(routePlan.segments[0].route.planDistance)} map units. The plan has no real-world scale.`;
    result.appendChild(distance);
    const mapDistanceParts = [];
    distanceSummary.forEach((summary, index) => {
      mapDistanceParts.push(summary);
      if (index < routePlan.transitions.length) {
        mapDistanceParts.push(routePlan.transitions[index].type);
      }
    });
    mapDistance.textContent = routePlan.segments.length > 1
      ? mapDistanceParts.join(" · ")
      : `Shortest route · ~${Math.round(routePlan.segments[0].route.planDistance)} plan units`;

    const steps = document.createElement("ol");
    routePlan.segments.forEach((segment, index) => {
      if (index > 0) {
        const transition = document.createElement("li");
        const connection = routePlan.transitions[index - 1];
        transition.textContent =
          `Take the ${connection.type} from ${floorsById.get(routePlan.segments[index - 1].floorId).building.floor} to ${floorsById.get(segment.floorId).building.floor}. The blue dot continues on the ${floorsById.get(segment.floorId).building.floor} map.`;
        steps.appendChild(transition);
      }
      for (const edge of segment.route.edges) {
        const item = document.createElement("li");
        const instruction = document.createElement("strong");
        instruction.textContent = `${locationsById.get(edge.to).name}: `;
        item.append(instruction, document.createTextNode(edge.instruction));
        steps.appendChild(item);
      }
    });
    result.appendChild(steps);
  }

  function clearRouteForSelectionChange() {
    hideMapRoute();
    result.textContent = "Click Find Route to show the updated route.";
    mapDistance.textContent = "Route selection changed";
  }

  async function loadFloorData() {
    try {
      const responses = await Promise.all([
        fetch("data/indoor_ground_floor.json", { cache: "no-store" }),
        fetch("data/indoor_first_floor.json", { cache: "no-store" }),
        fetch("data/indoor_second_floor.json", { cache: "no-store" })
      ]);
      if (responses.some((response) => !response.ok)) {
        throw new Error("Could not load one or more indoor floor maps.");
      }
      floorDataSets = await Promise.all(responses.map((response) => response.json()));
      for (const floor of floorDataSets) {
        floorsById.set(floor.building.floorId, floor);
        for (const location of floor.locations) {
          if (locationsById.has(location.id)) {
            throw new Error(`Duplicate indoor location ID: ${location.id}.`);
          }
          locationsById.set(location.id, location);
        }
      }

      for (const floor of floorsById.values()) {
        for (const nodeId of floor.navigationGraph.nodes) {
          const location = locationsById.get(nodeId);
          if (!location || !Array.isArray(location.mapPosition)
            || location.mapPosition.length !== 2
            || !location.mapPosition.every(Number.isFinite)) {
            throw new Error(`Indoor map data is incomplete for ${nodeId}.`);
          }
          if (location.type !== "corridor" && location.mapPositionType !== "corridor-waypoint") {
            addOption(startSelect, location);
            addOption(destinationSelect, location);
          }
        }
      }

      floorDataReady = true;
      startSelect.value = "ENT_G0";
      destinationSelect.value = "LAB_EC_G0";
      startPicker.syncSelection();
      destinationPicker.syncSelection();
      updateFindButtonState();
      for (const item of floorDataSets.flatMap((floor) => floor.missingInformation || [])) {
        const listItem = document.createElement("li");
        listItem.textContent = item;
        missingList.appendChild(listItem);
      }
      setActiveFloor("ground-floor");
      renderRoute();
    } catch (error) {
      result.textContent = error.message;
      findButton.disabled = true;
    }
  }

  findButton.addEventListener("click", renderRoute);
  pauseButton.addEventListener("click", pauseAnimation);
  resumeButton.addEventListener("click", () => startAnimation(false));
  restartButton.addEventListener("click", () => startAnimation(true));
  clearButton.addEventListener("click", () => {
    hideMapRoute();
    result.replaceChildren();
    mapDistance.textContent = "Route cleared";
  });
  loadFloorData();
})();
