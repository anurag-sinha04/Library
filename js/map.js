// Interactive Leaflet + OpenStreetMap picker & Exchange Map Explorer
import { haversineKm, toast, mapsUrl } from "./utils.js";

const DEFAULT_CENTER = [12.9716, 77.5946]; // Bengaluru default fallback
let pickerMap = null;
let pickerMarker = null;
let pickedState = { lat: null, lng: null, gpsVerified: false };

let explorerMap = null;
let explorerLayer = null;

export function getPickedLocation() {
  return { ...pickedState };
}

export function resetPickedLocation() {
  pickedState = { lat: null, lng: null, gpsVerified: false };
  if (pickerMarker && pickerMap) {
    pickerMap.removeLayer(pickerMarker);
    pickerMarker = null;
  }
}

function setPickerPin(lat, lng, gpsVerified = false, statusEl = null) {
  if (!pickerMap || typeof window.L === "undefined") return;
  pickedState = {
    lat: Math.round(lat * 100000) / 100000,
    lng: Math.round(lng * 100000) / 100000,
    gpsVerified
  };
  if (!pickerMarker) {
    pickerMarker = window.L.marker([lat, lng], { draggable: true }).addTo(pickerMap);
    pickerMarker.on("dragend", () => {
      const pos = pickerMarker.getLatLng();
      setPickerPin(pos.lat, pos.lng, false, statusEl);
    });
  } else {
    pickerMarker.setLatLng([lat, lng]);
  }
  pickerMap.setView([lat, lng], Math.max(pickerMap.getZoom(), 15));
  if (statusEl) {
    statusEl.textContent = gpsVerified
      ? `GPS Location Verified (${pickedState.lat}, ${pickedState.lng})`
      : `Pin dropped at (${pickedState.lat}, ${pickedState.lng}) — click "Verify My GPS" to earn a verified location badge.`;
  }
}

export function openPickerMap(initialCoords, statusEl) {
  if (typeof window.L === "undefined") return;
  const center = initialCoords ? [initialCoords.lat, initialCoords.lng] : DEFAULT_CENTER;
  if (!pickerMap) {
    pickerMap = window.L.map("pickerMap").setView(center, 13);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap"
    }).addTo(pickerMap);

    pickerMap.on("click", e => {
      setPickerPin(e.latlng.lat, e.latlng.lng, false, statusEl);
    });
  }
  // Only centre the map. A pin is dropped when the user taps the map, searches, or uses GPS,
  // so nobody shares a location by accident.
  setTimeout(() => {
    pickerMap.invalidateSize();
    pickerMap.setView(center, initialCoords ? 14 : 13);
  }, 150);
}

export async function searchPlace(text, statusEl) {
  const q = String(text || "").trim();
  if (!q) return;
  if (statusEl) statusEl.textContent = "Searching...";
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
    const data = await r.json();
    if (!data[0]) {
      if (statusEl) statusEl.textContent = "Place not found. Try a nearby landmark or tap the map.";
      return;
    }
    setPickerPin(parseFloat(data[0].lat), parseFloat(data[0].lon), false, statusEl);
  } catch {
    toast("Place search failed. Tap the map to drop a pin instead.");
  }
}

export function verifyPinWithGps(statusEl, onVerifiedCoords) {
  if (!navigator.geolocation) return toast("Geolocation is not supported on this device.");
  if (statusEl) statusEl.textContent = "Verifying GPS signal...";
  navigator.geolocation.getCurrentPosition(
    pos => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      if (pickedState.lat != null) {
        const dist = haversineKm(lat, lng, pickedState.lat, pickedState.lng);
        if (dist != null && dist > 2.0) {
          toast(`Your GPS is ${dist} km from the pin. Moving pin to your verified GPS location.`);
        }
      }
      setPickerPin(lat, lng, true, statusEl);
      if (onVerifiedCoords) onVerifiedCoords({ lat, lng });
      toast("Location verified via GPS ");
    },
    () => {
      if (statusEl) statusEl.textContent = "GPS permission denied — you can still tap the map to pin manually.";
      toast("Location permission denied.");
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

export function renderExplorerMap(swaps, userCoords, onSelectSwap) {
  if (typeof window.L === "undefined") return;
  const center = userCoords ? [userCoords.lat, userCoords.lng] : DEFAULT_CENTER;
  if (!explorerMap) {
    explorerMap = window.L.map("exchangeMap").setView(center, 12);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap"
    }).addTo(explorerMap);
    explorerLayer = window.L.layerGroup().addTo(explorerMap);
  }
  setTimeout(() => explorerMap.invalidateSize(), 100);
  explorerLayer.clearLayers();

  if (userCoords) {
    window.L.circleMarker([userCoords.lat, userCoords.lng], {
      radius: 8,
      color: "#0f766e",
      fillColor: "#2dd4bf",
      fillOpacity: 0.9
    })
      .bindPopup("<strong>You are here</strong>")
      .addTo(explorerLayer);
  }

  const bounds = [];
  for (const s of swaps) {
    if (typeof s.lat !== "number" || typeof s.lng !== "number") continue;
    bounds.push([s.lat, s.lng]);
    const color = { Lend: "#2563eb", "Give Away": "#d97706" }[s.listingType] || "#0f766e";
    const marker = window.L.circleMarker([s.lat, s.lng], { radius: 11, color, fillColor: color, fillOpacity: 0.85 }).addTo(explorerLayer);
    const wrap = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = s.title;
    const sub = document.createElement("div");
    sub.textContent = `${s.listingType || "Swap"} · ${s.condition}${s.gpsVerified ? " · GPS Verified" : ""}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn sm";
    btn.style.marginTop = "6px";
    btn.textContent = "Inspect & Request";
    btn.onclick = () => onSelectSwap(s);
    const gm = document.createElement("a");
    gm.href = mapsUrl(s);
    gm.target = "_blank";
    gm.rel = "noopener";
    gm.textContent = "Open in Google Maps";
    gm.style.display = "block";
    gm.style.marginTop = "6px";
    wrap.append(title, sub, btn, gm);
    marker.bindPopup(wrap);
  }

  if (bounds.length) {
    explorerMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
  } else if (userCoords) {
    explorerMap.setView([userCoords.lat, userCoords.lng], 13);
  }
}