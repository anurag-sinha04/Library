// Two-way live location for an accepted exchange (exchanges/{id}/live/{uid}).
import { doc, setDoc, deleteDoc, onSnapshot, collection } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { $, toast, mapsUrl } from "./utils.js";
const TTL = 30 * 60000;
let map, layer, watchId = null, unsub = null, tick = null, cur = null, pos = null, endsAt = 0, lastWrite = 0, theirs = null, mine = null;
const approx = v => Math.round(v * 100) / 100;
const active = p => p && p.expiresAt > Date.now();

export async function clearLive(db, exId, uids) {
  for (const u of uids.filter(Boolean)) await deleteDoc(doc(db, "exchanges", exId, "live", u)).catch(() => {});
}
function status() {
  const on = watchId != null, left = Math.max(0, Math.ceil((endsAt - Date.now()) / 60000));
  const you = !on ? "off" : !pos ? "finding your location..." : `sharing, ${left} min left`;
  const other = !active(theirs) ? "not sharing yet" : theirs.precise ? "sharing exact location" : "sharing approximate area";
  const next = on && active(theirs) ? "Both are sharing. Exact pins are shown."
    : on ? "Ask your partner to tap Start in this window." : "Tap Start to share. It becomes exact once you both share.";
  $("#liveStatus").textContent = `You: ${you}\nPartner: ${other}\n${next}`;
  $("#liveStatus").style.whiteSpace = "pre-line";
  $("#liveToggle").hidden = on; $("#liveStop").hidden = !on;
}
function draw() {
  if (!layer) return;
  layer.clearLayers();
  const pts = [];
  for (const [label, p, color] of [["You", mine, "#0f766e"], ["Partner", theirs, "#b45309"]]) {
    if (!active(p)) continue;
    pts.push([p.lat, p.lng]);
    const a = document.createElement("a");
    a.href = mapsUrl({ lat: p.lat, lng: p.lng }); a.target = "_blank"; a.rel = "noopener";
    a.textContent = `${label}: open in Google Maps`;
    const mark = p.precise ? window.L.circleMarker([p.lat, p.lng], { radius: 9, color, fillOpacity: 0.9 })
      : window.L.circle([p.lat, p.lng], { radius: 700, color });
    mark.bindTooltip(label, { permanent: true }).bindPopup(a).addTo(layer);
  }
  if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
}
function send() {
  if (watchId == null || !pos || !cur) return;
  lastWrite = Date.now();
  const precise = !!active(theirs), { latitude: la, longitude: ln, accuracy } = pos.coords;
  setDoc(doc(cur.db, "exchanges", cur.s.id, "live", cur.user.uid), {
    lat: precise ? la : approx(la), lng: precise ? ln : approx(ln), precise,
    accuracy: Math.round(accuracy), expiresAt: endsAt, updatedAt: Date.now()
  }).catch(() => toast("Could not send your location."));
}
async function stopSharing(quiet) {
  if (watchId != null) navigator.geolocation.clearWatch(watchId);
  clearInterval(tick); watchId = null; pos = null; mine = null;
  if (cur) await deleteDoc(doc(cur.db, "exchanges", cur.s.id, "live", cur.user.uid)).catch(() => {});
  if (cur) { draw(); status(); }
  if (!quiet) toast("Location sharing stopped");
}
export async function closeLive() {
  if (unsub) unsub();
  unsub = null;
  await stopSharing(true);
  cur = null; theirs = null;
}
function start() {
  if (!navigator.geolocation) return toast("This device has no location support.");
  endsAt = Date.now() + TTL; lastWrite = 0;
  watchId = navigator.geolocation.watchPosition(p => {
    const first = !pos;
    pos = p;
    if (first || Date.now() - lastWrite > 10000) send();
    status();
  }, err => {
    toast(err.code === 1 ? "Location is blocked. Allow it in your browser's site settings." : "Could not find your location. Turn on GPS and try again.");
    stopSharing(true);
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  tick = setInterval(() => { if (Date.now() >= endsAt) stopSharing(); else { send(); status(); } }, 15000);
  status();
}
export async function initLive(db, user, s) {
  const panel = $("#livePanel"); panel.hidden = s.status !== "accepted";
  if (panel.hidden || typeof window.L === "undefined") return;
  if (cur && cur.s.id !== s.id) await closeLive();
  cur = { db, user, s };
  if (!map) {
    map = window.L.map("liveMap").setView([12.9716, 77.5946], 12);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "&copy; OpenStreetMap" }).addTo(map);
    layer = window.L.layerGroup().addTo(map);
  }
  setTimeout(() => map.invalidateSize(), 150);
  if (unsub) unsub();
  unsub = onSnapshot(collection(db, "exchanges", s.id, "live"), snap => {
    const wasActive = !!active(theirs);
    theirs = null; mine = null;
    snap.forEach(d => { if (d.id === user.uid) mine = d.data(); else theirs = d.data(); });
    if (!!active(theirs) !== wasActive) send(); // upgrade to exact straight away
    draw(); status();
  });
  $("#liveToggle").textContent = "Start sharing for 30 min";
  $("#liveToggle").onclick = start;
  $("#liveStop").onclick = () => stopSharing();
  status();
}