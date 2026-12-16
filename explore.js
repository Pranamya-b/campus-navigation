const resultsContainer = document.getElementById("results");
const resultsHeading = document.getElementById("results-heading");
const searchField = document.getElementById("search-field");
const dataStatus = document.getElementById("data-status");
const message = document.getElementById("message");

let campusData = null;
let activeFilter = "all";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function searchableText(item) {
  return Object.values(item).filter((value) => value !== null).join(" ").toLowerCase();
}

function renderCard(title, details, type, image = "") {
  const detailRows = details
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`)
    .join("");

  const imageMarkup = image
    ? `<div class="campus-card-image" style="background-image: url('${escapeHtml(image)}')">
         <span>${escapeHtml(type)}</span>
       </div>`
    : "";

  return `
    <article class="campus-card ${image ? "with-image" : "text-card"}">
      ${imageMarkup}
      <div class="campus-card-body">
        ${image ? "" : `<span class="campus-card-type">${escapeHtml(type)}</span>`}
        <h3>${escapeHtml(title)}</h3>
        ${detailRows}
      </div>
    </article>
  `;
}

function renderResults(query = "") {
  if (!campusData) return;

  const normalizedQuery = query.trim().toLowerCase();
  const cards = [];

  for (const building of campusData.buildings || []) {
    const isCanteen = building.type === "canteen";
    const matchesFilter = activeFilter === "all"
      || (activeFilter === "building" && !isCanteen)
      || (activeFilter === "canteen" && isCanteen);

    if (matchesFilter &&
        (!normalizedQuery || searchableText(building).includes(normalizedQuery))) {
      const photo = building.image
        || (building.id === "CANTEEN"
          ? "assets/canteen.jpg"
          : `assets/building-${building.id === "A" ? "1.jpeg" : building.id === "B" ? "2.jpeg" : "3.png"}`);
      cards.push(renderCard(building.name, [
        ["Building ID", building.id],
        ["Entrance", building.entranceNote],
        ["Hours", building.hours],
        ["Status", building.status || "Open"]
      ], building.type === "canteen" ? "Canteen" : "Building", photo));
    }
  }

  resultsHeading.textContent = normalizedQuery ? "Search Results" : "Places";
  message.textContent = cards.length ? "" : "No matching campus data found.";
  resultsContainer.innerHTML = cards.join("");
}

async function loadCampusData() {
  try {
    const response = await fetch("data/campus_data.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Could not load campus data (${response.status})`);
    }

    campusData = await response.json();
    dataStatus.textContent = "Campus data loaded.";
    const buildingCount = (campusData.buildings || [])
      .filter((building) => building.type !== "canteen").length;
    document.getElementById("building-count").textContent =
      `${buildingCount}+`;
    renderResults();
  } catch (error) {
    dataStatus.textContent = "";
    message.textContent =
      "Campus data could not be loaded. Open this project through a local web server.";
    console.error(error);
  }
}

searchField.addEventListener("input", (event) => renderResults(event.target.value));
document.querySelectorAll(".filter-pill").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".filter-pill").forEach((pill) => pill.classList.remove("active"));
    button.classList.add("active");
    activeFilter = button.dataset.filter;
    renderResults(searchField.value);
  });
});
loadCampusData();
