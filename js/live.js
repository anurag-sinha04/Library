// Consent-based live location for an accepted exchange (Firestore: exchanges/{id}/live/{uid})
import { getFirestore, doc, setDoc, deleteDoc, onSnapshot, collection } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { $, toast, mapsUrl } from "./utils.js";
const TTL = 30 * 60000, EVERY = 10000;
let map, layer, watchId = null, unsub = null, timer = null, cur = null, lastWrite = 0, theirs = null, mine = null;
const approx = v => Math.round(v * 100) / 100; // ~1 km grid = "approximate area"

export async function clearLive(db, exId, uids) {
  for (const u of uids.filter(Boolean)) await deleteDoc(doc(db, "exchanges", exId, "live", u)).catch(() => {});
}
function draw() {
  if (!layer) return;
  layer.clearLayers();
  const pts = [];
  for (const [label, p] of [["You", mine], ["Partner", theirs]]) {
    if (!p || p.expiresAt < Date.now()) continue;
    pts.push([p.lat, p.lng]);
    const pop = document.createElement("div");
    pop.textContent = p.precise ? label : label + " (approximate area)";
    const a = document.createElement("a");
    a.href = mapsUrl({ lat: p.lat, lng: p.lng });
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Open in Google Maps";
    a.style.display = "block";
    pop.append(a);
    if (p.precise) window.L.marker([p.lat, p.lng]).bindPopup(pop).addTo(layer);
    else window.L.circle([p.lat, p.lng], { radius: 700, color: "#8c2f39" }).bindPopup(pop).addTo(layer);
  }
  if (pts.length) map.fitBounds(pts, { padding: [30, 30], maxZoom: 16 });
}
async function stopSharing(quiet) {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  clearTimeout(timer); watchId = null;
  if (cur) await deleteDoc(doc(cur.db, "exchanges", cur.s.id, "live", cur.user.uid)).catch(() => {});
  mine = null; draw();
  const b = $("#liveToggle"); if (b) b.textContent = "I agree, share my location for 30 min";
  if (!quiet) toast("Location sharing stopped and deleted");
}
export function closeLive() { if (unsub) unsub(); unsub = null; return stopSharing(true).then(() => { cur = null; theirs = null; }); }

export function initLive(db, user, s) {
  const panel = $("#livePanel"); panel.hidden = s.status !== "accepted";
  if (panel.hidden || typeof window.L === "undefined") return;
  cur = { db, user, s }; theirs = null; mine = null;
  if (!map) {
    map = window.L.map("liveMap").setView([12.9716, 77.5946], 12);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap" }).addTo(map);
    layer = window.L.layerGroup().addTo(map);
  }
  setTimeout(() => map.invalidateSize(), 150);
  if (unsub) unsub();
  unsub = onSnapshot(collection(db, "exchanges", s.id, "live"), snap => {
    theirs = null; mine = null;
    snap.forEach(d => { (d.id === user.uid ? (mine = d.data()) : (theirs = d.data())); });
    $("#liveStatus").textContent = theirs && theirs.expiresAt > Date.now()
      ? (theirs.precise ? "Partner is sharing live location." : "Partner is sharing an approximate area.")
      : "Your partner is not sharing yet.";
    draw();
  });
  $("#liveToggle").onclick = async () => {
    if (watchId != null) return stopSharing();
    if (!navigator.geolocation) return toast("Geolocation not supported.");
    const expiresAt = Date.now() + TTL;
    timer = setTimeout(() => stopSharing(), TTL);
    $("#liveToggle").textContent = "Stop sharing";
    watchId = navigator.geolocation.watchPosition(pos => {
      if (Date.now() - lastWrite < EVERY) return; lastWrite = Date.now();
      const precise = !!(theirs && theirs.expiresAt > Date.now());
      const { latitude: la, longitude: ln, accuracy } = pos.coords;
      setDoc(doc(db, "exchanges", s.id, "live", user.uid), {
        lat: precise ? la : approx(la), lng: precise ? ln : approx(ln), precise,
        accuracy: Math.round(accuracy), expiresAt, updatedAt: Date.now()
      }).catch(() => toast("Could not update location."));
    }, () => { toast("Location permission denied."); stopSharing(true); }, { enableHighAccuracy: true, maximumAge: 5000 });
  };
  $("#liveStop") && ($("#liveStop").onclick = () => stopSharing());
}