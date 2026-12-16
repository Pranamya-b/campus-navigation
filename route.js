/* ==========================================
   VCET CAMPUS NAVIGATION SYSTEM
   Walking route engine using Valhalla
   Map display using Leaflet
========================================== */


/* ==========================================
   1. CAMPUS LOCATIONS
========================================== */

const campusNodes = {

    "Canteen": {
        lat: 12.78102,
        lng: 75.18499
    },

    "Student Parking": {
        lat: 12.78138,
        lng: 75.18512
    },

    "Building 1 Shortcut to Building 2": {
        lat: 12.78141,
        lng: 75.18456
    },

    "Professor Parking": {
        lat: 12.78126,
        lng: 75.18404
    },

    "Building 2": {
        lat: 12.78163,
        lng: 75.18478
    },

    "Material Testing Lab": {
        lat: 12.78172,
        lng: 75.18457
    },

    "Building 3": {
        lat: 12.78178,
        lng: 75.18454
    },

    "Building 1": {
        lat: 12.78102,
        lng: 75.18427
    },

    "Main Gate": {
        lat: 12.78108,
        lng: 75.18379
    },

    "Building 1 Shortcut to Canteen": {
        lat: 12.78101,
        lng: 75.18488
    },

    "Main Entrance of VC": {
        lat: 12.77987,
        lng: 75.18492
    }

};


/* ==========================================
   2. INITIALIZE MAP
========================================== */

const map = L.map("map").setView(
    [12.7813, 75.1845],
    18
);


/* ==========================================
   3. LOAD OPENSTREETMAP
========================================== */

L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        maxZoom: 22,

        attribution:
        '&copy; OpenStreetMap contributors'

    }
).addTo(map);


/* ==========================================
   4. DISPLAY ALL CAMPUS MARKERS
========================================== */

const campusMarkers = {};

for (const name in campusNodes) {

    const location = campusNodes[name];

    const marker = L.marker([
        location.lat,
        location.lng
    ]).addTo(map);

    marker.bindPopup(
        `<b>${name}</b>`
    );

    campusMarkers[name] = marker;

}


/* ==========================================
   5. GENERATE FROM AND TO OPTIONS
========================================== */

const startSelect =
    document.getElementById("startNode");

const endSelect =
    document.getElementById("endNode");


startSelect.innerHTML = "";

endSelect.innerHTML = "";


for (const name in campusNodes) {

    startSelect.add(
        new Option(name, name)
    );

    endSelect.add(
        new Option(name, name)
    );

}


// Set different default locations

startSelect.selectedIndex = 0;

endSelect.selectedIndex = 1;


/* ==========================================
   6. ROUTE DISPLAY VARIABLES
========================================== */

let currentRoute = null;

let startMarker = null;

let endMarker = null;


/* ==========================================
   7. ROUTE INFORMATION PANEL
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


document.querySelector(".route-controls").appendChild(routeInfo);


/* ==========================================
   8. DECODE POLYLINE6
========================================== */

function decodePolyline(encoded) {

    let index = 0;

    let lat = 0;

    let lng = 0;

    const coordinates = [];


    while (index < encoded.length) {

        let result = 0;

        let shift = 0;

        let byte;


        do {

            byte = encoded.charCodeAt(index++) - 63;

            result |= (byte & 0x1f) << shift;

            shift += 5;

        } while (byte >= 0x20);


        const deltaLat =
            (result & 1)
            ? ~(result >> 1)
            : (result >> 1);


        lat += deltaLat;


        result = 0;

        shift = 0;


        do {

            byte = encoded.charCodeAt(index++) - 63;

            result |= (byte & 0x1f) << shift;

            shift += 5;

        } while (byte >= 0x20);


        const deltaLng =
            (result & 1)
            ? ~(result >> 1)
            : (result >> 1);


        lng += deltaLng;


        coordinates.push([
            lat / 1000000,
            lng / 1000000
        ]);

    }

    return coordinates;

}


/* ==========================================
   9. CALCULATE WALKING ROUTE
========================================== */

async function calculateAndDrawRoute() {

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


    const start = campusNodes[startName];

    const end = campusNodes[endName];


    // Remove previous route

    if (currentRoute) {

        map.removeLayer(currentRoute);

        currentRoute = null;

    }


    if (startMarker) {

        map.removeLayer(startMarker);

    }


    if (endMarker) {

        map.removeLayer(endMarker);

    }


    routeInfo.style.display = "block";

    routeInfo.textContent =
        "Calculating walking route...";


    try {

        /* ==================================
           VALHALLA WALKING ROUTING API
        ================================== */

        const requestData = {

            locations: [

                {
                    lat: start.lat,
                    lon: start.lng,
                    type: "break",
                    name: startName,
                    radius: 80
                },

                {
                    lat: end.lat,
                    lon: end.lng,
                    type: "break",
                    name: endName,
                    radius: 80
                }

            ],

            costing: "pedestrian",

            costing_options: {

                pedestrian: {

                    walking_speed: 5.0

                }

            },

            units: "kilometers",

            language: "en-US"

        };


        const response = await fetch(
            "https://valhalla1.openstreetmap.de/route",
            {

                method: "POST",

                headers: {

                    "Content-Type": "application/json"

                },

                body: JSON.stringify(requestData)

            }
        );


        if (!response.ok) {

            throw new Error(
                "Routing server is unavailable."
            );

        }


        const data = await response.json();


        if (
            !data.trip ||
            !data.trip.legs ||
            !data.trip.legs.length
        ) {

            throw new Error(
                "No walking route was found."
            );

        }


        /* ==================================
           10. GET ROUTE GEOMETRY
        ================================== */

        const encodedShape =
            data.trip.legs
                .map(leg => leg.shape)
                .join("");


        const routeCoordinates =
            decodePolyline(encodedShape);


        if (routeCoordinates.length < 2) {

            throw new Error(
                "Route geometry is unavailable."
            );

        }


        /* ==================================
           11. DRAW BLUE ROUTE
        ================================== */

        currentRoute = L.polyline(
            routeCoordinates,

            {

                color: "#1a73e8",

                weight: 6,

                opacity: 0.9,

                lineJoin: "round",

                lineCap: "round"

            }

        ).addTo(map);


        /* ==================================
           12. START AND END MARKERS
        ================================== */

        startMarker = L.circleMarker(

            [start.lat, start.lng],

            {

                radius: 9,

                color: "#ffffff",

                weight: 3,

                fillColor: "#16a34a",

                fillOpacity: 1

            }

        ).addTo(map);


        startMarker.bindPopup(
            "START: " + startName
        );


        endMarker = L.circleMarker(

            [end.lat, end.lng],

            {

                radius: 9,

                color: "#ffffff",

                weight: 3,

                fillColor: "#dc2626",

                fillOpacity: 1

            }

        ).addTo(map);


        endMarker.bindPopup(
            "DESTINATION: " + endName
        );


        /* ==================================
           13. FIT MAP TO ROUTE
        ================================== */

        map.fitBounds(

            currentRoute.getBounds(),

            {

                padding: [50, 50],

                maxZoom: 19

            }

        );


        /* ==================================
           14. DISTANCE AND TIME
        ================================== */

        const distance =
            data.trip.summary.length;


        const timeSeconds =
            data.trip.summary.time;


        const minutes =
            Math.ceil(timeSeconds / 60);


        /* ==================================
           15. DISPLAY DIRECTIONS
        ================================== */

        routeInfo.innerHTML = "";


        const heading = document.createElement("h3");

        heading.textContent = "Route Details";

        routeInfo.appendChild(heading);


        const distanceText =
            document.createElement("p");

        distanceText.textContent =
            "From: " + startName +
            " | To: " + endName;

        routeInfo.appendChild(distanceText);


        const distanceInfo =
            document.createElement("p");

        distanceInfo.textContent =
            "Distance: " +
            distance.toFixed(2) +
            " km";

        routeInfo.appendChild(distanceInfo);


        const timeInfo =
            document.createElement("p");

        timeInfo.textContent =
            "Estimated walking time: " +
            minutes +
            " minutes";

        routeInfo.appendChild(timeInfo);


        const directionHeading =
            document.createElement("h4");

        directionHeading.textContent =
            "Walking Directions";

        routeInfo.appendChild(directionHeading);


        const instructionList =
            document.createElement("ol");


        data.trip.legs.forEach(leg => {

            if (!leg.maneuvers) return;


            leg.maneuvers.forEach(maneuver => {

                const item =
                    document.createElement("li");


                item.textContent =
                    maneuver.instruction ||
                    "Continue along the walking path";


                instructionList.appendChild(item);

            });

        });


        routeInfo.appendChild(instructionList);


        /* ==================================
           16. SUCCESS MESSAGE
        ================================== */

        console.log("Route calculated successfully");

        console.log("Distance:", distance);

        console.log("Walking time:", minutes);

        console.log("Route:", routeCoordinates);


    }

    catch (error) {

        console.error("Routing error:", error);


        routeInfo.textContent =
            "Unable to calculate this walking route. " +
            "The walking path may not be available in OpenStreetMap, " +
            "or the routing service may be unavailable.";

    }

}


/* ==========================================
   17. MAP RESIZE
========================================== */

setTimeout(() => {

    map.invalidateSize();

}, 300);
/* ==========================================
   LIVE CAMPUS NAVIGATION
========================================== */

let liveLocationMarker = null;
let liveAccuracyCircle = null;

let liveWatchId = null;

let liveNavigationActive = false;

let liveDestination = null;

let lastRoutePosition = null;

let isCalculatingRoute = false;

let lastRouteTime = 0;


/* ==========================================
   DISTANCE BETWEEN TWO GPS LOCATIONS
========================================== */

function getDistance(lat1, lon1, lat2, lon2) {

    const R = 6371000;

    const toRad = value => value * Math.PI / 180;

    const dLat = toRad(lat2 - lat1);

    const dLon = toRad(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) ** 2;

    return 2 * R * Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a)
    );
}


/* ==========================================
   START LIVE NAVIGATION
========================================== */

function startLiveNavigation() {

    if (!navigator.geolocation) {

        alert("Your browser does not support GPS location.");

        return;

    }

    liveDestination = endSelect.value;

    if (!liveDestination || !campusNodes[liveDestination]) {

        alert("Please select a destination.");

        return;

    }

    if (liveWatchId !== null) {

        navigator.geolocation.clearWatch(liveWatchId);

    }

    liveNavigationActive = true;

    lastRoutePosition = null;

    routeInfo.style.display = "block";

    routeInfo.textContent =
        "Getting your current location...";

    setTimeout(() => map.invalidateSize(), 50);

    liveWatchId = navigator.geolocation.watchPosition(

        function(position) {

            if (!liveNavigationActive) return;

            updateLivePosition(position);

        },

        function(error) {

            console.error(error);

            routeInfo.textContent =
                "Unable to access your location: " +
                error.message;

        },

        {

            enableHighAccuracy: true,

            maximumAge: 1000,

            timeout: 20000

        }

    );

}


/* ==========================================
   UPDATE LIVE LOCATION
========================================== */

function updateLivePosition(position) {

    const lat = position.coords.latitude;

    const lng = position.coords.longitude;

    const accuracy = position.coords.accuracy;

    const currentPosition = [lat, lng];


    // Create or move the blue location marker

    if (!liveLocationMarker) {

        liveLocationMarker = L.circleMarker(

            currentPosition,

            {

                radius: 9,

                color: "#ffffff",

                weight: 3,

                fillColor: "#4285F4",

                fillOpacity: 1

            }

        ).addTo(map);

        liveLocationMarker.bindPopup(
            "Your current location"
        );

    } else {

        liveLocationMarker.setLatLng(
            currentPosition
        );

    }


    // Display GPS accuracy

    if (!liveAccuracyCircle) {

        liveAccuracyCircle = L.circle(

            currentPosition,

            {

                radius: accuracy,

                color: "#4285F4",

                fillColor: "#4285F4",

                fillOpacity: 0.08

            }

        ).addTo(map);

    } else {

        liveAccuracyCircle.setLatLng(
            currentPosition
        );

        liveAccuracyCircle.setRadius(accuracy);

    }


    // Keep the map focused on the user

    map.panTo(currentPosition);


    // Check whether a new route is required

    const now = Date.now();

    let shouldRecalculate = false;


    if (!lastRoutePosition) {

        shouldRecalculate = true;

    } else {

        const movedDistance = getDistance(

            lastRoutePosition.lat,

            lastRoutePosition.lng,

            lat,

            lng

        );

        if (movedDistance >= 20) {

            shouldRecalculate = true;

        }

    }


    // Avoid sending too many routing requests

    if (

        shouldRecalculate &&

        !isCalculatingRoute &&

        now - lastRouteTime >= 5000

    ) {

        calculateLiveRoute(lat, lng);

    }

}


/* ==========================================
   CALCULATE LIVE WALKING ROUTE
========================================== */

async function calculateLiveRoute(lat, lng) {

    if (!liveNavigationActive || isCalculatingRoute) {
        return;
    }

    isCalculatingRoute = true;

    lastRouteTime = Date.now();

    const destination = campusNodes[liveDestination];

    try {

        const requestData = {

            locations: [

                {

                    lat: lat,

                    lon: lng,

                    type: "break",

                    name: "Current Location",

                    radius: 80

                },

                {

                    lat: destination.lat,

                    lon: destination.lng,

                    type: "break",

                    name: liveDestination,

                    radius: 80

                }

            ],

            costing: "pedestrian",

            units: "kilometers",

            language: "en-US"

        };


        const response = await fetch(

            "https://valhalla1.openstreetmap.de/route",

            {

                method: "POST",

                headers: {

                    "Content-Type": "application/json"

                },

                body: JSON.stringify(requestData)

            }

        );


        if (!response.ok) {

            throw new Error("Routing service unavailable.");

        }


        const data = await response.json();


        if (!data.trip || !data.trip.legs?.length) {

            throw new Error("No walking route found.");

        }


        if (!liveNavigationActive) return;


        // Decode walking route

        const coordinates = data.trip.legs.flatMap(

            leg => decodePolyline(leg.shape)

        );


        if (coordinates.length < 2) {

            throw new Error("Invalid route geometry.");

        }


        // Remove previous blue route

        if (currentRoute) {

            map.removeLayer(currentRoute);

        }


        // Draw updated blue route

        currentRoute = L.polyline(

            coordinates,

            {

                color: "#1a73e8",

                weight: 7,

                opacity: 0.9,

                lineJoin: "round",

                lineCap: "round"

            }

        ).addTo(map);


        // Save position used for this route

        lastRoutePosition = {

            lat: lat,

            lng: lng

        };


        // Display route information

        const distance = data.trip.summary.length;

        const minutes = Math.ceil(

            data.trip.summary.time / 60

        );


        routeInfo.innerHTML = "";


        const heading = document.createElement("h3");

        heading.textContent = "Live Navigation";

        routeInfo.appendChild(heading);


        const destinationText = document.createElement("p");

        destinationText.textContent =
            "Destination: " + liveDestination;

        routeInfo.appendChild(destinationText);


        const distanceText = document.createElement("p");

        distanceText.textContent =
            "Remaining route distance: " +
            distance.toFixed(2) + " km";

        routeInfo.appendChild(distanceText);


        const timeText = document.createElement("p");

        timeText.textContent =
            "Estimated walking time: " +
            minutes + " minutes";

        routeInfo.appendChild(timeText);


        const instructionsHeading =
            document.createElement("h4");

        instructionsHeading.textContent =
            "Next walking instructions";

        routeInfo.appendChild(instructionsHeading);


        const list = document.createElement("ol");


        data.trip.legs.forEach(leg => {

            leg.maneuvers?.forEach(maneuver => {

                const item = document.createElement("li");

                item.textContent = maneuver.instruction;

                list.appendChild(item);

            });

        });


        routeInfo.appendChild(list);


    }

    catch (error) {

        console.error("Live routing error:", error);

        routeInfo.textContent =
            "Unable to update route. Checking your location...";

    }

    finally {

        isCalculatingRoute = false;

    }

}


/* ==========================================
   STOP LIVE NAVIGATION
========================================== */

function stopLiveNavigation() {

    liveNavigationActive = false;

    if (liveWatchId !== null) {

        navigator.geolocation.clearWatch(liveWatchId);

        liveWatchId = null;

    }

    if (liveLocationMarker) {

        map.removeLayer(liveLocationMarker);

        liveLocationMarker = null;

    }

    if (liveAccuracyCircle) {

        map.removeLayer(liveAccuracyCircle);

        liveAccuracyCircle = null;

    }

    if (currentRoute) {

        map.removeLayer(currentRoute);

        currentRoute = null;

    }

    lastRoutePosition = null;

    routeInfo.textContent = "Navigation stopped.";

}