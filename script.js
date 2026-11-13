/* ==========================================
   VCET CAMPUS NAVIGATION SYSTEM
   Walking route engine using Dijkstra's Algorithm
   Map display using Leaflet
========================================== */

/* ==========================================
   1. CAMPUS LOCATIONS (NODES)
========================================== */
const campusNodes = {
    "Canteen": { lat: 12.78102, lng: 75.18499 },
    "Student Parking": { lat: 12.78138, lng: 75.18512 },
    "Building 1 Shortcut to Building 2": { lat: 12.78141, lng: 75.18456 },
    "Professor Parking": { lat: 12.78126, lng: 75.18404 },
    "Building 2": { lat: 12.78163, lng: 75.18478 },
    "Material Testing Lab": { lat: 12.78172, lng: 75.18457 },
    "Building 3": { lat: 12.78178, lng: 75.18454 },
    "Building 1": { lat: 12.78102, lng: 75.18427 },
    "Main Gate": { lat: 12.78108, lng: 75.18379 },
    "Building 1 Shortcut to Canteen": { lat: 12.78101, lng: 75.18488 },
    "Main Entrance of VC": { lat: 12.77987, lng: 75.18492 }
};

/* ==========================================
   2. THE CONNECTIONS & DISTANCES (EDGES)
========================================== */
const campusGraph = {
    "Main Gate": { "Building 1": 60, "Canteen": 130 },
    "Building 1": { "Main Gate": 60, "Building 1 Shortcut to Building 2": 15, "Building 1 Shortcut to Canteen": 20, "Professor Parking": 45 },
    "Building 1 Shortcut to Building 2": { "Building 1": 15, "Building 2": 10 },
    "Building 1 Shortcut to Canteen": { "Building 1": 20, "Canteen": 15 },
    "Building 2": { "Building 1 Shortcut to Building 2": 10, "Building 3": 25 },
    "Building 3": { "Building 2": 25, "Canteen": 35, "Material Testing Lab": 12 },
    "Canteen": { "Main Gate": 130, "Building 1 Shortcut to Canteen": 15, "Building 3": 35, "Student Parking": 40, "Main Entrance of VC": 120 },
    "Professor Parking": { "Building 1": 45, "Student Parking": 110 },
    "Student Parking": { "Canteen": 40, "Professor Parking": 110 },
    "Material Testing Lab": { "Building 3": 12 },
    "Main Entrance of VC": { "Canteen": 120 }
};

/* ==========================================
   3. INITIALIZE MAP
========================================== */
const map = L.map("map",{
  centre:[12.7813,75.1845],
  zoom:18,
  minZoom:16,
  maxZoom:19});

/* ==========================================
   4. LOAD OPENSTREETMAP
========================================== */
L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        maxZoom: 19,
        maxNativeZoom: 19,
        attribution: "© OpenStreetMap contributors"
    }
).addTo(map);


/* ==========================================
   4. DISPLAY ALL CAMPUS MARKERS (WITH ALIGNMENT SHIFT)
========================================== */

const campusMarkers = {};

// 🎯 ADJUST THESE SHIFT VALUES TO SLIDE ALL PINS TOGETHER
const latOffset = 0.00010;  // Shifts all pins slightly North/South
const lngOffset = 0.00062;  // Shifts all pins East directly onto the buildings!

for (const name in campusNodes) {
    const location = campusNodes[name];

    // Add the alignment offsets directly to the markers before placing them
    const adjustedLat = location.lat + latOffset;
    const adjustedLng = location.lng + lngOffset;

    const marker = L.marker([
        adjustedLat,
        adjustedLng
    ]).addTo(map);

    marker.bindPopup(
        `<b>${name}</b>`
    );

    campusMarkers[name] = marker;
}
/* ==========================================
   6. GENERATE FROM AND TO OPTIONS
========================================== */
const startSelect = document.getElementById("startNode");
const endSelect = document.getElementById("endNode");

startSelect.innerHTML = "";
endSelect.innerHTML = "";

for (const name in campusNodes) {
    startSelect.add(new Option(name, name));
    endSelect.add(new Option(name, name));
}

// Set different default locations
startSelect.selectedIndex = 8; // Main Gate
endSelect.selectedIndex = 0;   // Canteen

/* ==========================================
   7. ROUTE DISPLAY VARIABLES
========================================== */
let currentRoute = null;

/* ==========================================
   8. ROUTE INFORMATION PANEL
========================================== */
const routeInfo = document.createElement("div");
routeInfo.id = "routeInfo";
routeInfo.style.padding = "15px";
routeInfo.style.marginTop = "15px";
routeInfo.style.background = "#f5f8ff";
routeInfo.style.borderRadius = "10px";
routeInfo.style.fontSize = "14px";
routeInfo.style.lineHeight = "1.6";
routeInfo.style.display = "none";

// Dynamic check to append panel safely to your page layout
const mainContainer = document.querySelector("main") || document.querySelector(".page") || document.body;
mainContainer.appendChild(routeInfo);

/* ==========================================
   9. DIJKSTRA PATHFINDING MATHEMATICAL ENGINE
========================================== */
function dijkstraPathfinder(graph, start, end) {
    let distances = {};
    let previousNodes = {};
    let unvisited = new Set();

    for (let node in graph) {
        distances[node] = Infinity;
        previousNodes[node] = null;
        unvisited.add(node);
    }
    distances[start] = 0;

    while (unvisited.size > 0) {
        let currentNode = Array.from(unvisited).reduce((minNode, node) => 
            distances[node] < distances[minNode] ? node : minNode
        );

        if (currentNode === end || distances[currentNode] === Infinity) break;
        unvisited.delete(currentNode);

        for (let neighbor in graph[currentNode]) {
            let calculatedDistance = distances[currentNode] + graph[currentNode][neighbor];
            if (calculatedDistance < distances[neighbor]) {
                distances[neighbor] = calculatedDistance;
                previousNodes[neighbor] = currentNode;
            }
        }
    }

    let pathSequence = [];
    let current = end;
    while (current !== null) {
        pathSequence.unshift(current);
        current = previousNodes[current];
    }
    return {
        path: pathSequence,
        totalDistance: distances[end]
    };
}

/* ==========================================
   10. CALCULATE AND DRAW WALKING ROUTE
========================================== */
function calculateAndDrawRoute() {
    const startName = startSelect.value;
    const endName = endSelect.value;

    if (!startName || !endName) {
        alert("Please select both locations.");
        return;
    }

    if (startName === endName) {
        alert("You are already at your destination!");
        return;
    }

    // Run the Dijkstra offline network router
    const result = dijkstraPathfinder(campusGraph, startName, endName);
    const nodePath = result.path;

    // Error handling case check step
    if (nodePath.length <= 1 || nodePath[0] !== startName) {
        alert("No clear path found connecting these two points.");
        return;
    }

    // Convert landmark string names array into geographic coordinate pairs
    const lineCoordinates = nodePath.map(name => [
        campusNodes[name].lat+latOffset,
        campusNodes[name].lng+lngOffset
    ]);

    // Clear previous route polylines off your screen container canvas
    if (currentRoute !== null) {
        map.removeLayer(currentRoute);
    }

    // Draw the clean Google-style blue route line layout polyline
    currentRoute = L.polyline(lineCoordinates, {
        color: '#1a73e8',  // Crisp active navigation Google Blue
        weight: 6,         // Line Thickness profile scale
        opacity: 0.85,     // Visibility transparency tuning
        lineJoin: 'round'  // Rounded corners around walkways
    }).addTo(map);

    // Frame the camera window directly around the newly generated route path lines
    map.fitBounds(currentRoute.getBounds());

    // Update the route information panel layout text details
    routeInfo.style.display = "block";
    routeInfo.innerHTML = `
        <strong>🗺️ Navigation Details:</strong><br>
        <strong>Path:</strong> ${nodePath.join(" ➔ ")}<br>
        <strong>Est. Distance:</strong> ${result.totalDistance} meters<br>
        <strong>Walking Time:</strong> ~${Math.round(result.totalDistance / 1.4)} seconds
    `;
}

// Recalculates canvas layout box constraints after loading to prevent visual flattening
setTimeout(() => {
    map.invalidateSize();
}, 200);
