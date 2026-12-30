// OpenShelf main app: Digital Library, Direct Cloudinary PDF Read/Download, E-Reader, P2P Exchange & Admin
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile, setPersistence, browserLocalPersistence, GoogleAuthProvider, signInWithPopup } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, runTransaction, serverTimestamp, arrayUnion, arrayRemove, increment } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { firebaseConfig, configured } from "./firebase-config.js";
import { $, el, toast, clean, safeImgUrl, colorFor, generateOtp, daysLeft, addDaysIso, haversineKm, compressImageFile, mapsUrl, PHONE_RE } from "./utils.js";
import { openReader, initReaderControls } from "./reader.js";
import { openClub } from "./club.js";
import { newCode, renderHandoff } from "./handoff.js";
import { showReviewer } from "./reviews.js";
import "./ui.js";
import { during } from "./busy.js";
import "./course.js";
import { showReports } from "./reports.js";
import { renderMine, initOwnerView } from "./owner.js";
import { askToBorrow, showRequests, withdraw } from "./requests.js";
import { initDiscover } from "./discover.js";
import { downloadOriginal } from "./scan.js";
import { openPickerMap, verifyPinWithGps, getPickedLocation, resetPickedLocation, renderExplorerMap, searchPlace } from "./map.js";
import { CATALOG, searchGutenberg } from "./catalog.js";

const CLOUDINARY_CLOUD_NAME = "lxpri716";
const CLOUDINARY_UPLOAD_PRESET = "openshelf_pdf";

let liveMod = null;
const live = () => liveMod || (liveMod = import("./live.js").catch(() => null));

let auth, db, demoMode = false;
let user = null, profile = null, role = "member";
let books = [], swaps = [], clubs = [], loans = [], reports = [], allActiveLoans = [];
let unsubs = [], chatUnsub = null, reviewUnsub = null;
let userCoords = null, activeChatSwap = null, ratingTarget = null;
let pendingSwapPhotos = [];
let pendingPdfFile = null;
let adminCoverDataUrl = "";
let mapViewOpen = true;
let quickFilter = "all";

window.__osLoaded = true;
initReaderControls();
document.addEventListener("pointermove", e => { const c = e.target.closest && e.target.closest(".card,.glass-panel"); if (c) { const r = c.getBoundingClientRect(); c.style.setProperty("--mx", (e.clientX - r.left) + "px"); c.style.setProperty("--my", (e.clientY - r.top) + "px"); } }, { passive: true });

if (!configured) {
  $("#cfgWarn").hidden = false;
  $("#demoModeBtn").onclick = startDemoMode;
} else {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  db = getFirestore(app);
  startFirebase();
}

function mapAnchor(label, url, cls = "btn alt sm") {
  const a = el("a", cls, label);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

// ---------- Navigation & Hero Actions ----------
function handleNavClick(e) {
  const b = e.target.closest("button[data-t]");
  if (!b) return;
  if ((b.dataset.t === "shelf" || b.dataset.t === "contribute") && !user) return openAuth();
  showTab(b.dataset.t);
}
$("#nav").addEventListener("click", handleNavClick);
$("#mobileNav").addEventListener("click", handleNavClick);

function showTab(t) {
  document.querySelectorAll("#nav button, #mobileNav button").forEach(b => {
    b.setAttribute("aria-selected", b.dataset.t === t);
  });
  document.querySelectorAll("main > section").forEach(s => { s.hidden = s.id !== t; });
  if (t === "exchange" && mapViewOpen) renderSwaps();
}

function setAdminVisibility(isAdmin) {
  document.querySelectorAll('[data-t="admin"]').forEach(node => { node.hidden = !isAdmin; });
}

if ($("#heroExploreBtn")) {
  $("#heroExploreBtn").onclick = () => {
    showTab("library");
    $("#bookGrid")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
}
if ($("#heroSwapBtn")) {
  $("#heroSwapBtn").onclick = () => {
    if (!user) return openAuth();
    showTab("exchange");
    $("#newSwap")?.click();
  };
}

function updateCommunityHud() {
  const completedSwaps = swaps.filter(s => ["swapped", "Exchanged"].includes(s.status)).length;
  const openSwaps = swaps.filter(s => s.status === "open").length;
  const co2Saved = Math.round((books.length * 1.2 + completedSwaps * 2.5) * 10) / 10;
  if ($("#hudBooks")) $("#hudBooks").textContent = String(books.length);
  if ($("#hudSwaps")) $("#hudSwaps").textContent = String(openSwaps);
  if ($("#hudExchanged")) $("#hudExchanged").textContent = String(completedSwaps);
  if ($("#hudCo2")) $("#hudCo2").textContent = `${co2Saved} kg`;
}

// ---------- Auth & Verification ----------
let signup = false;
const dlg = $("#authDlg");
function openAuth() { $("#authErr").textContent = ""; dlg.showModal(); }
function setMode(s) {
  signup = s;
  $("#authTitle").textContent = s ? "Create account" : "Sign in";
  $("#authGo").textContent = s ? "Create account" : "Sign in";
  $("#nameRow").hidden = !s;
  $("#cityRow").hidden = !s;
  $("#swapMode").textContent = s ? "Have an account? Sign in" : "New here? Create an account";
}

$("#authBtn").onclick = () => {
  if (demoMode) return toast("Running in Local Demo Mode");
  user ? signOut(auth) : openAuth();
};
$("#authClose").onclick = () => dlg.close();
$("#swapMode").onclick = () => setMode(!signup);

const authErr = e => ({
  "auth/invalid-credential": "Email or password is incorrect.",
  "auth/email-already-in-use": "That email already has an account. Try signing in.",
  "auth/weak-password": "Use at least 8 characters.",
  "auth/too-many-requests": "Too many attempts. Try again shortly.",
  "auth/popup-closed-by-user": "Google sign-in was cancelled.",
  "auth/popup-blocked": "Allow pop-ups for this site and try again.",
  "auth/unauthorized-domain": "Add this domain in Firebase Auth > Settings > Authorized domains.",
  "permission-denied": "Database rules blocked this action."
}[e.code] || `Could not sign in (${e.code || "error"}).`);

const makeHandle = (name, email) => "@" + (String(name || email || "reader").split("@")[0].toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 16) || "reader") + Math.floor(100 + Math.random() * 900);
const defaultProfile = (name, email, city = "") => ({
  handle: makeHandle(name, email),
  name: clean(name || "Reader", 60),
  email: email || "",
  city: clean(city, 60),
  role: "member",
  credits: 3,
  verified: false,
  verifiedInstitution: "",
  gpsVerified: false,
  trustScore: 5.0,
  ratingCount: 0,
  exchangesCompleted: 0,
  booksRead: 0,
  readingGoal: 12,
  wishlist: [],
  shelfStatus: {},
  createdAt: serverTimestamp()
});

$("#authForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!configured) return;
  const f = new FormData(e.target);
  const email = clean(f.get("email"), 120);
  const pw = f.get("password");
  try {
    if (signup) {
      const name = clean(f.get("name"), 60);
      if (!name) throw { code: "x" };
      const c = await createUserWithEmailAndPassword(auth, email, pw);
      await updateProfile(c.user, { displayName: name });
      await setDoc(doc(db, "users", c.user.uid), defaultProfile(name, email, f.get("city")));
    } else {
      await signInWithEmailAndPassword(auth, email, pw);
    }
    dlg.close();
    e.target.reset();
    toast("Welcome to OpenShelf");
  } catch (err) { $("#authErr").textContent = authErr(err); }
});

$("#verifyBadgeBtn").onclick = () => {
  if (!user) return openAuth();
  const p = profile || {};
  $("#verifyStatusBox").textContent = p.verified
    ? `Verified (${p.verifiedInstitution || "Community"})${p.gpsVerified ? " · Area verified" : ""}`
    : "Optional: verify an institutional email or current area.";
  $("#verifyDlg").showModal();
};
$("#verifyClose").onclick = () => $("#verifyDlg").close();

$("#verifyGpsProfileBtn").onclick = () => {
  if (!navigator.geolocation) return toast("Geolocation not supported.");
  navigator.geolocation.getCurrentPosition(async pos => {
    userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (demoMode) { profile.gpsVerified = true; renderAll(); return toast("Area verified"); }
    await updateDoc(doc(db, "users", user.uid), { gpsVerified: true });
    toast("Area verified");
  }, () => toast("Location permission declined."));
};

$("#verifyForm").addEventListener("submit", async e => {
  e.preventDefault();
  const instEmail = clean(new FormData(e.target).get("instEmail"), 100).toLowerCase();
  const domain = instEmail.split("@")[1] || "";
  if (!/\.(edu|ac\.in|org|gov|edu\.in)$/.test(domain)) {
    return toast("Use a .edu, .ac.in, .org, or .gov email");
  }
  if (demoMode) {
    profile.verified = true;
    profile.verifiedInstitution = domain;
    $("#verifyDlg").close();
    renderAll();
    return toast(`Verified via ${domain}`);
  }
  await updateDoc(doc(db, "users", user.uid), { verified: true, verifiedInstitution: domain });
  $("#verifyDlg").close();
  toast(`Verified via ${domain}`);
});

$("#googleSignInBtn").onclick = async () => {
  if (!configured) { $("#authErr").textContent = "Firebase is not configured."; return; }
  try {
    const { user: u } = await signInWithPopup(auth, new GoogleAuthProvider());
    const ref = doc(db, "users", u.uid);
    if (!(await getDoc(ref)).exists()) await setDoc(ref, defaultProfile(u.displayName, u.email));
    dlg.close();
  } catch (e) { $("#authErr").textContent = authErr(e); }
};

// ---------- Firebase Realtime Sync ----------
function startFirebase() {
  onSnapshot(query(collection(db, "books"), orderBy("title")), s => {
    books = [...CATALOG, ...s.docs.map(d => ({ id: d.id, ...d.data() }))];
    renderAll();
  }, () => { books = [...CATALOG]; renderAll(); toast("Could not load shared books"); });

  onSnapshot(query(collection(db, "exchanges"), orderBy("createdAt", "desc")), s => {
    const before = new Map(swaps.map(x => [x.id, x.status]));
    swaps = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAll();
    syncHandover(before);
  }, () => toast("Could not load exchanges"));

  onSnapshot(query(collection(db, "clubs"), orderBy("createdAt", "desc")), s => {
    clubs = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderClubs();
  }, () => {});

  onAuthStateChanged(auth, u => {
    user = u;
    unsubs.forEach(fn => fn());
    unsubs = [];
    role = "member";
    profile = null;
    loans = [];

    $("#authBtn").textContent = u ? "Sign out" : "Sign in";
    $("#who").textContent = u ? (u.displayName || u.email) : "";
    if ($("#userChip")) $("#userChip").hidden = !u;
    const avatar = $("#userAvatar");
    if (avatar) {
      const photo = u?.photoURL ? safeImgUrl(u.photoURL) : "";
      avatar.src = photo;
      avatar.hidden = !photo;
    }
    $("#creditPill").hidden = !u;
    $("#verifyBadgeBtn").hidden = !u;

    if (u) {
      unsubs.push(onSnapshot(doc(db, "users", u.uid), snap => {
        if (snap.exists()) {
          profile = snap.data();
          role = profile.role || "member";
          updateHeaderBadges();
          setAdminVisibility(role === "admin");
          if (role !== "admin" && !$("#admin").hidden) showTab("library");
          renderAll();
        }
      }));
      unsubs.push(onSnapshot(query(collection(db, "loans"), where("uid", "==", u.uid)), s => {
        loans = s.docs.map(d => ({ id: d.id, ...d.data() }));
        renderAll();
      }));
      unsubs.push(onSnapshot(query(collection(db, "reports"), orderBy("createdAt", "desc")), s => {
        reports = s.docs.map(d => ({ id: d.id, ...d.data() }));
        if (role === "admin") renderAdmin();
      }, () => {}));
      unsubs.push(onSnapshot(query(collection(db, "loans"), where("status", "==", "active")), s => {
        allActiveLoans = s.docs.map(d => ({ id: d.id, ...d.data() }));
        if (role === "admin") renderAdmin();
      }, () => {}));
    } else {
      setAdminVisibility(false);
      if (!$("#admin").hidden) showTab("library");
      renderAll();
    }
  });
}

// Open or refresh the handover window the moment an exchange changes status.
function syncHandover(before) {
  if (!user) return;
  const dlg = $("#chatDlg");
  for (const s of swaps) {
    const old = before.get(s.id);
    if (!old || old === s.status) continue;
    const mine = s.ownerId === user.uid || s.requestedBy === user.uid;
    const viewing = dlg.open && activeChatSwap?.id === s.id;
    if (viewing && mine) openExchangeChat(s);
    else if (mine && s.status === "accepted") {
      toast(`Exchange accepted: ${s.title}`);
      if (!document.querySelector("dialog[open]")) openExchangeChat(s);
    }
  }
}

function updateHeaderBadges() {
  if (!profile) return;
  $("#creditPill").textContent = `${profile.credits ?? 0} cr`;
  const vBtn = $("#verifyBadgeBtn");
  vBtn.textContent = profile.verified ? "Verified" : "Verify";
  vBtn.className = `tag verify-pill ${profile.verified ? "ok" : "am"}`;
}

// ---------- Local Demo Mode ----------
function startDemoMode() {
  demoMode = true;
  $("#cfgWarn").hidden = true;
  user = { uid: "demo-user", displayName: "Anurag", email: "anurag@example.org" };
  role = "admin";
  profile = {
    handle: "@anurag01",
    name: "Anurag",
    email: "anurag@example.org",
    city: "Bengaluru",
    role: "admin",
    credits: 3,
    verified: true,
    verifiedInstitution: "example.org",
    gpsVerified: false,
    trustScore: 5.0,
    ratingCount: 4,
    exchangesCompleted: 3,
    booksRead: 4,
    readingGoal: 12,
    wishlist: [{ title: "Clean Code", isbn: "Clean Code" }],
    shelfStatus: {}
  };
  books = [
    ...CATALOG,
    { id: "b1", title: "Designing Data-Intensive Applications", author: "Martin Kleppmann", genre: "Technology", language: "English", format: "E-Book", unlimited: true, copies: 1, available: 1, avgRating: 4.9, reviewCount: 5, waitlist: [], synopsis: "Reliable, scalable, and maintainable data systems.", digitalText: "Chapter 1: Reliable, Scalable, and Maintainable Applications.\n\nData-intensive applications focus on data volume, complexity, and velocity." },
    { id: "b2", title: "Sapiens", author: "Yuval Noah Harari", genre: "History", language: "English", format: "E-Book", unlimited: true, copies: 1, available: 1, avgRating: 4.8, reviewCount: 4, waitlist: [], synopsis: "A brief history of humankind.", digitalText: "Part 1: The Cognitive Revolution.\n\nHow shared stories enabled large-scale human cooperation." }
  ];
  swaps = [
    { id: "s1", title: "Clean Code", author: "Robert C. Martin", language: "English", listingType: "Swap", condition: "Good", city: "", safeSpot: "", note: "Open to any programming or math book.", status: "open", ownerId: "u2", ownerName: "Riya", ownerVerified: true, ownerRating: 4.9, gpsVerified: false, lat: null, lng: null, photos: [], audit: [{ at: "Today", label: "Listed" }] },
    { id: "s2", title: "Atomic Habits", author: "James Clear", language: "English", listingType: "Give Away", condition: "Like New", city: "Bengaluru", safeSpot: "Campus library", note: "", status: "open", ownerId: "u3", ownerName: "Karthik", ownerVerified: false, ownerRating: 5.0, gpsVerified: true, lat: 12.9716, lng: 77.5946, photos: [], audit: [{ at: "Today", label: "Listed" }] }
  ];
  clubs = [
    { id: "c1", name: "Weekend Readers", bookTitle: "Sapiens", meetingInfo: "Sundays", description: "Casual chapter chats.", members: ["demo-user"], posts: [] }
  ];
  loans = [];
  $("#who").textContent = profile.name;
  if ($("#userChip")) $("#userChip").hidden = false;
  $("#authBtn").textContent = "Demo";
  $("#creditPill").hidden = false;
  $("#verifyBadgeBtn").hidden = false;
  updateHeaderBadges();
  setAdminVisibility(true);
  renderAll();
  toast("Demo mode ready");
}

function renderAll() {
  updateCommunityHud();
  checkSmartMatches();
  renderRecommendations();
  renderBooks();
  renderSwaps();
  renderClubs();
  renderShelf();
  renderUploads();
  if (role === "admin") renderAdmin();
}

// ---------- Smart Wishlist & Recommendations ----------
function checkSmartMatches() {
  const banner = $("#matchBanner");
  const wish = profile?.wishlist || [];
  if (!user || !wish.length) { banner.hidden = true; return; }
  const matches = [];
  for (const w of wish) {
    const q = (w.title || "").toLowerCase();
    if (!q) continue;
    const libHit = books.find(b => (b.unlimited || b.available > 0) && (`${b.title} ${b.author}`).toLowerCase().includes(q));
    const swapHit = swaps.find(s => s.status === "open" && s.ownerId !== user.uid && (`${s.title} ${s.author}`).toLowerCase().includes(q));
    if (libHit) matches.push(`"${libHit.title}" is in Library`);
    if (swapHit) matches.push(`"${swapHit.title}" is up for exchange`);
  }
  if (!matches.length) { banner.hidden = true; return; }
  banner.hidden = false;
  banner.textContent = `Wishlist match: ${matches[0]}${matches.length > 1 ? ` (+${matches.length - 1} more)` : ""}`;
}

function renderRecommendations() {
  const wrap = $("#forYouWrap");
  if (!user || !books.length) { wrap.hidden = true; return; }
  const borrowedIds = new Set(loans.map(l => l.bookId));
  const favGenres = new Set(loans.map(l => books.find(b => b.id === l.bookId)?.genre).filter(Boolean));
  const favAuthors = new Set(loans.map(l => books.find(b => b.id === l.bookId)?.author).filter(Boolean));
  const recs = books
    .filter(b => !borrowedIds.has(b.id) && (b.unlimited || b.available > 0))
    .sort((a, b) => {
      const scoreA = (favGenres.has(a.genre) ? 2 : 0) + (favAuthors.has(a.author) ? 2 : 0) + (a.avgRating || 0);
      const scoreB = (favGenres.has(b.genre) ? 2 : 0) + (favAuthors.has(b.author) ? 2 : 0) + (b.avgRating || 0);
      return scoreB - scoreA;
    })
    .slice(0, 3);
  if (!recs.length) { wrap.hidden = true; return; }
  wrap.hidden = false;
  $("#forYouGrid").replaceChildren(...recs.map(bookCard));
}

// ---------- Cloudinary PDF Resolver & Direct Download ----------
async function resolvePdfDataUrl(b) {
  return b.pdfUrl || b.pdfDataUrl || "";
}
window.__osResolvePdf = resolvePdfDataUrl;

async function downloadBook(b) {
  if (!b.pdfUrl && !b.pdfDataUrl && (b.preinstalled || String(b.id).startsWith("starter-"))) {
    if (!(await downloadOriginal(b))) toast("No original PDF found for this book.");
    return;
  }
  const filename = (b.title || "book").replace(/[^a-z0-9_\- ]/gi, "").trim() || "book";
  const rawPdf = await resolvePdfDataUrl(b);
  if (rawPdf) {
    toast("Downloading PDF...");
    try {
      const res = await fetch(rawPdf);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filename}.pdf`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast("PDF downloaded");
      return;
    } catch {
      window.open(rawPdf, "_blank", "noopener");
      return;
    }
  }

  toast("Preparing PDF...");
  try {
    const { jsPDF } = await loadScript("https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js", "jspdf");
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 48;
    const maxW = pageW - margin * 2;
    pdf.setFontSize(18);
    const titleLines = pdf.splitTextToSize(b.title || "Untitled", maxW);
    pdf.text(titleLines, margin, 64);
    let y = 64 + titleLines.length * 22;

    if (b.author) {
      pdf.setFontSize(12);
      pdf.text(`by ${b.author}`, margin, y);
      y += 28;
    }

    pdf.setFontSize(11);
    const body = (b.digitalText || b.synopsis || "").trim() || `${b.title} by ${b.author}`;
    const lines = pdf.splitTextToSize(body, maxW);
    for (const line of lines) {
      if (y > pageH - margin) {
        pdf.addPage();
        y = margin;
      }
      pdf.text(line, margin, y);
      y += 16;
    }
    pdf.save(`${filename}.pdf`);
    toast("PDF downloaded");
  } catch (err) {
    console.error(err);
    const blob = new Blob([`${b.title}\nby ${b.author}\n\n${b.digitalText || b.synopsis || ""}`], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${filename}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
window.__osDownloadBook = downloadBook;

// ---------- Library Catalog (Direct Read & Download — No Borrowing) ----------
function bookCard(b) {
  const c = el("article", "card");
  const cv = el("div", "cover");
  cv.style.backgroundColor = colorFor(b.title);
  const safeCover = safeImgUrl(b.coverUrl);
  if (safeCover) cv.style.backgroundImage = `linear-gradient(to top, rgba(0,0,0,.78), rgba(0,0,0,.15)), url("${safeCover}")`;
  const hasPdf = Boolean(b.pdfUrl || b.pdfDataUrl);
  cv.append(el("span", "", b.title), el("span", "cover-badge", hasPdf ? "PDF" : (b.language || "English")));

  const body = el("div", "body");
  body.append(
    el("h3", "", b.title),
    el("div", "meta", `${b.author}${b.genre ? ` · ${b.genre}` : ""}`),
    el("div", "meta", b.addedByHandle ? `Shared by ${b.addedByHandle}` : "")
  );

  const row = el("div", "row");
  const isDirectDigital = Boolean(b.unlimited || b.format === "E-Book" || hasPdf || b.digitalText);
  const out = !isDirectDigital && b.available < 1;
  row.append(el("span", "tag " + (out ? "rd" : "ok"), out ? "Waitlist" : isDirectDigital ? "Free to read" : `${b.available}/${b.copies} free`));

  const mine = loans.find(l => l.bookId === b.id && l.status === "active");
  if (isDirectDigital) {
    const readBtn = el("button", "btn sm", "Read");
    readBtn.onclick = () => openReader(b, mine?.progress || 0, mine ? saveReadingProgress : null);
    const dlBtn = el("button", "btn alt sm", "Download");
    dlBtn.onclick = () => downloadBook(b);
    row.append(readBtn, dlBtn);
  } else if (mine) {
    const readBtn = el("button", "btn sm", "Read");
    readBtn.onclick = () => openReader(b, mine.progress || 0, saveReadingProgress);
    const retBtn = el("button", "btn alt sm", "Return");
    retBtn.onclick = () => giveBack(mine);
    row.append(readBtn, retBtn);
  } else if (out) {
    const onWait = user && (b.waitlist || []).some(w => w.uid === user.uid);
    const wBtn = el("button", "btn alt sm", onWait ? "Waitlisted" : "Waitlist");
    wBtn.disabled = onWait;
    wBtn.onclick = () => joinWaitlist(b);
    row.append(wBtn);
  } else {
    const bBtn = el("button", "btn sm", "Borrow");
    bBtn.onclick = () => borrow(b);
    row.append(bBtn);
  }

  const infoBtn = el("button", "btn alt sm", "Details");
  infoBtn.onclick = () => openBookDetails(b);
  row.append(infoBtn);
  if (!user || b.addedBy !== user.uid) {
    const flag = el("button", "btn warn sm", "Report");
    flag.onclick = () => (user ? reportItem("book", b.id, b.title) : openAuth());
    row.append(flag);
  }

  if (role === "admin" || (user && b.addedBy === user.uid)) {
    const delBtn = el("button", "btn warn sm", "Remove");
    delBtn.onclick = () => removeBook(b);
    row.append(delBtn);
  }

  body.append(row);
  c.append(cv, body);
  return c;
}

const STARTER = [["Pride and Prejudice", "Jane Austen"], ["Frankenstein", "Mary Shelley"], ["The Art of War", "Sun Tzu"], ["Meditations", "Marcus Aurelius"], ["Alice's Adventures in Wonderland", "Lewis Carroll"], ["The Adventures of Sherlock Holmes", "Arthur Conan Doyle"]];
function starterShelf() {
  const intro = el("div", "empty", "The library is empty. Be the first to share a book! Meanwhile, try the reader with these public-domain classics.");
  const add = el("button", "btn glow", "Upload a book");
  add.onclick = () => (user ? showTab("contribute") : openAuth());
  intro.append(document.createElement("br"), add);
  return [intro, ...STARTER.map(([title, author]) => {
    const starterBook = { id: "starter-" + title, title, author, synopsis: `${title} by ${author}. A public-domain classic.` };
    const c = el("article", "card"), cv = el("div", "cover", title), body = el("div", "body"), row = el("div", "row");
    cv.style.backgroundColor = colorFor(title);
    const rd = el("button", "btn sm", "Read");
    rd.onclick = () => openReader(starterBook, 0, null);
    const dl = el("button", "btn alt sm", "Download");
    dl.onclick = () => downloadBook(starterBook);
    row.append(el("span", "tag ok", "Starter"), rd, dl);
    body.append(el("h3", "", title), el("div", "meta", author), row);
    c.append(cv, body); return c;
  })];
}

function renderBooks() {
  const q = $("#q").value.toLowerCase();
  const g = $("#genre").value;
  const fmt = $("#formatFilter").value;
  const av = $("#availFilter").value;

  const gs = [...new Set(books.map(b => b.genre).filter(Boolean))].sort();
  const sel = $("#genre");
  if (sel.options.length - 1 !== gs.length) {
    sel.replaceChildren(new Option("All genres", ""), ...gs.map(x => new Option(x, x)));
    sel.value = g;
  }

  let list = books.filter(b => {
    const isAvail = Boolean(b.unlimited || b.available > 0);
    const bookFmt = b.format || "Digital + Print";
    const matchQuick =
      quickFilter === "all" ||
      (quickFilter === "available" && isAvail) ||
      (quickFilter === "ebook" && (bookFmt === "E-Book" || bookFmt === "Audiobook" || bookFmt === "Digital + Print")) ||
      (quickFilter === "top" && (b.avgRating || 0) >= 4.0);

    return matchQuick &&
      (!g || b.genre === g) &&
      (!fmt || bookFmt === fmt) &&
      (!av || isAvail) &&
      (`${b.title} ${b.author} ${b.language || ""} ${b.genre || ""}`).toLowerCase().includes(q);
  });

  if (quickFilter === "top") {
    list = [...list].sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0));
  }

  $("#bookGrid").replaceChildren(
    ...(list.length ? list.map(bookCard) : books.length ? [el("div", "empty", "No books match your search.")] : starterShelf())
  );
}

if ($("#quickFilterChips")) {
  $("#quickFilterChips").addEventListener("click", e => {
    const chip = e.target.closest("button[data-qf]");
    if (!chip) return;
    quickFilter = chip.dataset.qf;
    document.querySelectorAll("#quickFilterChips .chip").forEach(c => {
      c.classList.toggle("active", c === chip);
    });
    renderBooks();
  });
}

initDiscover($("#bookGrid"), $("#q"));

$("#q").oninput = renderBooks;
$("#genre").onchange = renderBooks;
$("#formatFilter").onchange = renderBooks;
$("#availFilter").onchange = renderBooks;

async function borrow(b) {
  if (!user) return openAuth();
  if (loans.filter(l => l.status === "active").length >= 5) return toast("Return a book first (max 5 active).");
  const dueAt = addDaysIso(14);
  if (demoMode) {
    if (!b.unlimited) b.available--;
    loans.push({ id: "l" + Date.now(), uid: user.uid, bookId: b.id, title: b.title, author: b.author, status: "active", dueAt, progress: 0 });
    renderAll();
    return toast(`Borrowed "${b.title}"`);
  }
  try {
    await runTransaction(db, async tx => {
      const ref = doc(db, "books", b.id), s = await tx.get(ref);
      if (!s.exists()) throw new Error("gone");
      if (!s.data().unlimited) {
        if (s.data().available < 1) throw new Error("out");
        tx.update(ref, { available: s.data().available - 1 });
      }
      tx.set(doc(collection(db, "loans")), {
        uid: user.uid, userName: profile?.name || user.displayName || "Reader",
        bookId: b.id, title: b.title, author: b.author,
        status: "active", dueAt, progress: 0, borrowedAt: serverTimestamp()
      });
    });
    toast(`Borrowed "${b.title}"`);
  } catch { toast("No copies available."); }
}

async function joinWaitlist(b) {
  if (!user) return openAuth();
  const entry = { uid: user.uid, name: profile?.name || "Reader", at: new Date().toISOString() };
  if (demoMode) { b.waitlist = [...(b.waitlist || []), entry]; renderBooks(); return toast("Added to waitlist"); }
  await updateDoc(doc(db, "books", b.id), { waitlist: arrayUnion(entry) });
  toast("Added to waitlist");
}

async function giveBack(l) {
  if (demoMode) {
    l.status = "returned";
    const b = books.find(x => x.id === l.bookId);
    if (b && !b.unlimited) b.available = Math.min(b.copies, b.available + 1);
    if (profile) profile.booksRead = (profile.booksRead || 0) + 1;
    renderAll();
    return toast("Returned");
  }
  await runTransaction(db, async tx => {
    const ref = doc(db, "books", l.bookId), s = await tx.get(ref);
    if (s.exists() && !s.data().unlimited) tx.update(ref, { available: Math.min(s.data().copies, s.data().available + 1) });
    tx.update(doc(db, "loans", l.id), { status: "returned", returnedAt: serverTimestamp() });
    tx.update(doc(db, "users", user.uid), { booksRead: increment(1) });
  });
  toast("Returned");
}

async function extendLoan(l) {
  const nextDue = addDaysIso(daysLeft(l.dueAt) + 7);
  if (demoMode) { l.dueAt = nextDue; renderShelf(); return toast("+7 days added"); }
  await updateDoc(doc(db, "loans", l.id), { dueAt: nextDue });
  toast("+7 days added");
}

async function saveReadingProgress(bookId, pct) {
  const active = loans.find(l => l.bookId === bookId && l.status === "active");
  if (!active || (active.progress || 0) >= pct) return;
  if (demoMode) { active.progress = pct; renderShelf(); return; }
  try { await updateDoc(doc(db, "loans", active.id), { progress: pct }); } catch {}
}

async function removeBook(b) {
  if (!confirm(`Remove "${b.title}"?`)) return;
  if (demoMode || b.preinstalled) { books = books.filter(x => x.id !== b.id); renderAll(); return toast(b.preinstalled ? "Hidden until you reload" : "Removed"); }
  await deleteDoc(doc(db, "books", b.id));
  toast("Removed");
}

// ---------- Book Details & Reviews ----------
function openBookDetails(b) {
  if (reviewUnsub) { reviewUnsub(); reviewUnsub = null; }
  const wrap = $("#bookDlgBody");
  wrap.replaceChildren();
  const status = profile?.shelfStatus?.[b.id] || "";

  wrap.append(
    el("h3", "", b.title),
    el("div", "meta", `${b.author} · ${b.language || "English"}${b.genre ? ` · ${b.genre}` : ""}`),
    el("p", "", b.synopsis || "Shared community book.")
  );

  const actionRow = el("div", "row-gap");
  const readBtn = el("button", "btn sm", "Read");
  readBtn.onclick = () => { $("#bookDlg").close(); openReader(b, 0, null); };
  const dlBtn = el("button", "btn alt sm", "Download PDF");
  dlBtn.onclick = () => downloadBook(b);
  actionRow.append(readBtn, dlBtn);
  wrap.append(actionRow);

  if (user) {
    const shelfBar = el("div", "row-gap");
    for (const [val, label] of [["reading", "Reading"], ["want", "Want to read"], ["finished", "Finished"]]) {
      const btn = el("button", `btn sm ${status === val ? "" : "alt"}`, label);
      btn.onclick = () => setShelfStatus(b.id, val);
      shelfBar.append(btn);
    }
    wrap.append(shelfBar);
  }

  const revList = el("div", "stack");
  revList.classList.add("row-gap");
  wrap.append(revList);

  const renderRevItems = items => {
    revList.replaceChildren(...(items.length
      ? items.map(r => {
          const item = el("div", "mini-item");
          item.append(el("div", "", `${r.userName} (${r.rating}/5): ${r.comment}`));
          if (r.uid && !demoMode) {
            const all = el("button", "btn alt sm", "All their reviews"); all.type = "button";
            all.onclick = () => showReviewer(db, r.uid, r.userName);
            item.append(all);
          }
          return item;
        })
      : [el("div", "meta", "No reviews yet.")]));
  };

  if (demoMode) {
    renderRevItems(b._reviews || []);
  } else {
    reviewUnsub = onSnapshot(query(collection(db, "books", b.id, "reviews"), orderBy("createdAt", "desc")), snap => {
      renderRevItems(snap.docs.map(d => d.data()));
    });
  }

  if (user) {
    const form = el("form", "inline-form row-gap");
    const sel = el("select");
    [5, 4, 3, 2, 1].forEach(n => sel.append(new Option(`${n}★`, String(n))));
    const inp = el("input");
    inp.placeholder = "Add a short note...";
    inp.required = true;
    inp.maxLength = 200;
    const sub = el("button", "btn sm", "Post");
    form.append(sel, inp, sub);
    form.onsubmit = async e => {
      e.preventDefault();
      const rating = parseInt(sel.value, 10) || 5;
      const comment = clean(inp.value, 200);
      if (demoMode) {
        b._reviews = [{ userName: profile.name, rating, comment }, ...(b._reviews || [])];
        renderRevItems(b._reviews);
        inp.value = "";
        return toast("Posted");
      }
      await addDoc(collection(db, "books", b.id, "reviews"), {
        uid: user.uid, userName: profile?.name || "Reader", bookTitle: b.title, rating, comment, createdAt: serverTimestamp()
      });
      await runTransaction(db, async tx => {
        const bRef = doc(db, "books", b.id);
        const snap = await tx.get(bRef);
        if (!snap.exists()) return;
        const d = snap.data();
        const nextCount = (d.reviewCount || 0) + 1;
        const nextAvg = Math.round((((d.avgRating || 0) * (d.reviewCount || 0) + rating) / nextCount) * 10) / 10;
        tx.update(bRef, { reviewCount: nextCount, avgRating: nextAvg });
      });
      inp.value = "";
      toast("Posted");
    };
    wrap.append(form);
  }

  $("#bookDlg").showModal();
}
$("#bookDlgClose").onclick = () => {
  if (reviewUnsub) { reviewUnsub(); reviewUnsub = null; }
  $("#bookDlg").close();
};

async function setShelfStatus(bookId, val) {
  if (!user) return;
  if (demoMode) {
    profile.shelfStatus = { ...(profile.shelfStatus || {}), [bookId]: val };
    renderShelf();
    return toast(`Marked as ${val}`);
  }
  await updateDoc(doc(db, "users", user.uid), { [`shelfStatus.${bookId}`]: val });
  toast(`Marked as ${val}`);
}

// ---------- Simplified P2P Book Exchange ----------
$("#geoBtn").onclick = () => {
  if (!navigator.geolocation) return toast("Geolocation not supported.");
  navigator.geolocation.getCurrentPosition(
    pos => {
      userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      $("#radiusFilter").value = "15";
      renderSwaps();
      toast("Showing nearby books");
    },
    () => toast("Location permission declined.")
  );
};

$("#toggleMapViewBtn").onclick = () => {
  mapViewOpen = !mapViewOpen;
  $("#exchangeMapWrap").hidden = !mapViewOpen;
  $("#toggleMapViewBtn").textContent = mapViewOpen ? "Hide Map" : "Map";
  if (mapViewOpen) renderSwaps();
};

$("#newSwap").onclick = () => {
  if (!user) return openAuth();
  pendingSwapPhotos = [];
  renderSwapPhotoPreviews();
  resetPickedLocation();
  if ($("#pinStatusText")) $("#pinStatusText").textContent = "No pin set — optional.";
  $("#locBox").open = false;
  $("#placeSearch").value = "";
  $("#swapDlg").showModal();
};

$("#locBox").addEventListener("toggle", () => {
  if ($("#locBox").open) openPickerMap(userCoords, $("#pinStatusText"));
});
const runPlaceSearch = () => searchPlace($("#placeSearch").value, $("#pinStatusText"));
$("#placeSearchBtn").onclick = runPlaceSearch;
$("#placeSearch").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); runPlaceSearch(); } });
$("#swapClose").onclick = () => $("#swapDlg").close();

$("#verifyPinGpsBtn").onclick = () => {
  verifyPinWithGps($("#pinStatusText"), coords => { userCoords = coords; });
};

$("#swapPhotosInput").addEventListener("change", async e => {
  const files = [...(e.target.files || [])].slice(0, 3 - pendingSwapPhotos.length);
  for (const file of files) {
    try {
      const dataUrl = await compressImageFile(file, 720, 0.72);
      pendingSwapPhotos.push(dataUrl);
    } catch { toast("Skipped invalid image."); }
  }
  e.target.value = "";
  renderSwapPhotoPreviews();
});

function renderSwapPhotoPreviews() {
  const box = $("#swapPhotoPreviews");
  box.replaceChildren(...pendingSwapPhotos.map((src, idx) => {
    const wrap = el("div", "thumb-wrap");
    const img = el("img");
    img.src = src;
    img.alt = `Book photo ${idx + 1}`;
    const rm = el("button", "", "×");
    rm.type = "button";
    rm.onclick = () => {
      pendingSwapPhotos.splice(idx, 1);
      renderSwapPhotoPreviews();
    };
    wrap.append(img, rm);
    return wrap;
  }));
}

$("#swapForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const pin = getPickedLocation();
  const docData = {
    title: clean(f.get("title"), 120),
    author: clean(f.get("author"), 80),
    listingType: clean(f.get("listingType"), 20) || "Swap",
    condition: clean(f.get("condition"), 30) || "Good",
    language: clean(f.get("language"), 30) || "English",
    city: clean(f.get("city"), 60),
    safeSpot: clean(f.get("safeSpot"), 80),
    photos: pendingSwapPhotos.map(safeImgUrl).filter(Boolean).slice(0, 3),
    coverUrl: safeImgUrl(f.get("coverUrl")),
    note: clean(f.get("note"), 250),
    status: "open",
    ownerId: user.uid,
    ownerName: clean(profile?.name || user.displayName || "Reader", 60),
    ownerVerified: Boolean(profile?.verified),
    ownerRating: profile?.trustScore || 5.0,
    gpsVerified: Boolean(pin.gpsVerified),
    lat: pin.lat ?? null,
    lng: pin.lng ?? null,
    audit: [{ at: new Date().toLocaleDateString(), label: "Listed" }],
    createdAt: serverTimestamp()
  };

  if (demoMode) {
    swaps.unshift({ id: "s" + Date.now(), ...docData });
    renderAll();
  } else {
    await addDoc(collection(db, "exchanges"), docData);
  }
  $("#swapDlg").close();
  e.target.reset();
  pendingSwapPhotos = [];
  renderSwapPhotoPreviews();
  toast("Book listed");
});

function swapCard(s, showOwnerTools) {
  const c = el("article", "card");
  const cv = el("div", "cover");
  cv.style.backgroundColor = colorFor(s.title + s.author);
  const heroPhoto = safeImgUrl(s.photos?.[0] || s.coverUrl);
  if (heroPhoto) cv.style.backgroundImage = `linear-gradient(to top, rgba(0,0,0,.78), rgba(0,0,0,.15)), url("${heroPhoto}")`;
  cv.append(
    el("span", "", s.title),
    el("span", "cover-badge", s.listingType || "Swap")
  );

  const dist = (userCoords && typeof s.lat === "number" && typeof s.lng === "number")
    ? haversineKm(userCoords.lat, userCoords.lng, s.lat, s.lng)
    : null;
  const locText = [s.city, dist != null ? `${dist} km` : ""].filter(Boolean).join(" · ");

  const body = el("div", "body");
  body.append(
    el("h3", "", s.title),
    el("div", "meta", `${s.author} · ${s.language || "English"}${locText ? ` · ${locText}` : ""}`)
  );

  const row = el("div", "row");
  row.append(
    el("span", "tag", s.condition || "Good"),
    el("span", "tag " + (s.status === "open" ? "am" : "ok"), s.status.toUpperCase())
  );

  const mine = user && s.ownerId === user.uid;
  const isRequester = user && s.requestedBy === user.uid;

  const inspectBtn = el("button", "btn alt sm", "View");
  inspectBtn.onclick = () => openExchangeDetail(s);
  row.append(inspectBtn);
  const cardMap = mapsUrl(s);
  if (cardMap) row.append(mapAnchor("Map", cardMap));

  const asked = user && s.status === "open" && (s.requesterIds || []).includes(user.uid);
  if (asked) row.append(el("span", "tag am", "Request sent"), button2("Withdraw", () => withdraw(db, user.uid, s).catch(() => toast("Could not withdraw."))));
  if (!mine && !asked && s.status === "open") {
    const reqBtn = el("button", "btn sm", "Request");
    reqBtn.onclick = () => requestSwap(s);
    row.append(reqBtn);
  }

  if ((mine || isRequester) && ["accepted", "swapped", "Exchanged", "Lent", "Returning", "Returned"].includes(s.status)) {
    const chatBtn = el("button", "btn alt sm", "Chat & Handover");
    chatBtn.onclick = () => openExchangeChat(s);
    row.append(chatBtn);
  }

  if (mine && showOwnerTools) {
    const del = el("button", "btn warn sm", "Delete");
    del.onclick = () => deleteSwap(s);
    row.append(del);
  }

  if (user && !mine) {
    const flagBtn = el("button", "btn warn sm", "Report");
    flagBtn.onclick = () => reportItem("exchange", s.id, s.title);
    row.append(flagBtn);
  }

  body.append(row);
  c.append(cv, body);
  return c;
}

function getFilteredSwaps() {
  const q = $("#xq").value.toLowerCase();
  const typeF = $("#xTypeFilter").value;
  const radF = parseFloat($("#radiusFilter").value) || 0;
  const verOnly = $("#verifiedOnlyFilter").checked;

  return swaps.filter(s => {
    const matchText = (`${s.title} ${s.author} ${s.language || ""} ${s.city || ""}`).toLowerCase().includes(q);
    const matchType = !typeF || (s.listingType || "Swap") === typeF;
    const matchVer = !verOnly || Boolean(s.ownerVerified || s.gpsVerified);
    let matchRad = true;
    if (radF && userCoords && typeof s.lat === "number" && typeof s.lng === "number") {
      const d = haversineKm(userCoords.lat, userCoords.lng, s.lat, s.lng);
      matchRad = d != null && d <= radF;
    }
    return s.ownerId !== user?.uid && s.status === "open" && matchText && matchType && matchVer && matchRad;
  });
}

function renderSwaps() {
  renderMine($("#myListings"), user ? swaps.filter(s => s.ownerId === user.uid) : [], ownerActions());
  const list = getFilteredSwaps();
  $("#swapGrid").replaceChildren(
    ...(list.length ? list.map(s => swapCard(s, false)) : [el("div", "empty", "No exchange books found.")])
  );
  if (mapViewOpen && $("#exchangeMap").offsetParent) renderExplorerMap(list, userCoords, openExchangeDetail);
}

{
  const wrap = $("#exchangeMapWrap"), split = el("div", "x-split"), tabs = el("div", "chip-row");
  wrap.before(tabs, split); split.append(wrap, $("#swapGrid")); wrap.hidden = false;
  $("#toggleMapViewBtn").textContent = "Hide Map";
  for (const [label, value] of [["All", ""], ["Swap", "Swap"], ["Lend", "Lend"], ["Give Away", "Give Away"]]) {
    const chip = el("button", value ? "chip" : "chip active", label); chip.type = "button";
    chip.onclick = () => {
      $("#xTypeFilter").value = value;
      tabs.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === chip));
      renderSwaps();
    };
    tabs.append(chip);
  }
}
initOwnerView();
$("#xq").oninput = renderSwaps;
$("#xTypeFilter").onchange = renderSwaps;
$("#radiusFilter").onchange = renderSwaps;
$("#verifiedOnlyFilter").onchange = renderSwaps;

function openExchangeDetail(s) {
  const box = $("#exchangeDetailBody");
  box.replaceChildren();
  box.append(
    el("h3", "", s.title),
    el("div", "meta", `${s.author} · ${s.language || "English"} · ${s.condition || "Good"} · Owner: ${s.ownerName}`)
  );
  const photos = (s.photos || []).map(safeImgUrl).filter(Boolean);
  if (!photos.length && safeImgUrl(s.coverUrl)) photos.push(safeImgUrl(s.coverUrl));
  if (photos.length) {
    const strip = el("div", "gallery-strip");
    photos.forEach(src => {
      const img = el("img");
      img.src = src;
      img.alt = s.title;
      strip.append(img);
    });
    box.append(strip);
  }
  if (s.note) box.append(el("p", "", s.note));
  const locInfo = [s.city, s.safeSpot].filter(Boolean).join(" · ");
  if (locInfo) box.append(el("div", "meta", `Area: ${locInfo}`));
  const gmUrl = mapsUrl(s);
  if (gmUrl) {
    const mapRow = el("div", "row-gap");
    mapRow.append(mapAnchor("Open in Google Maps", gmUrl), mapAnchor("Directions", mapsUrl(s, true)));
    box.append(mapRow);
  }

  const mine = user && s.ownerId === user.uid;
  if (!mine && s.status === "open") {
    const btn = el("button", "btn sm row-gap", "Request Exchange");
    btn.onclick = () => { $("#exchangeDetailDlg").close(); requestSwap(s); };
    box.append(btn);
  }
  $("#exchangeDetailDlg").showModal();
}
$("#exchangeDetailClose").onclick = () => $("#exchangeDetailDlg").close();

async function requestSwap(s) {
  if (!user) return openAuth();
  if (demoMode) return toast("Sign in with Firebase to request books.");
  askToBorrow(db, user, profile?.name || user.displayName || "Reader", s);
}

async function acceptSwap(s, r) {
  await newCode(db, s.id);
  await updateDoc(doc(db, "exchanges", s.id), { status: "accepted", requestedBy: r.uid, requestedByName: r.name });
}

async function deleteSwap(s) {
  if (!confirm("Delete this listing?")) return;
  if (demoMode) { swaps = swaps.filter(x => x.id !== s.id); renderAll(); return; }
  await deleteDoc(doc(db, "exchanges", s.id));
}

// ---------- Chat, Handover & Consent-Based Live Location ----------
function renderChatMessages(msgs) {
  $("#chatMessages").replaceChildren(...(msgs.length
    ? msgs.map(m => {
        const d = el("div", `msg ${m.senderId === user.uid ? "me" : ""}`);
        d.append(el("span", "who", m.senderName), el("span", "", m.text));
        const imgSrc = safeImgUrl(m.photoUrl);
        if (imgSrc) {
          const img = el("img");
          img.src = imgSrc;
          img.alt = "Photo";
          d.append(img);
        }
        if (m.phone && PHONE_RE.test(m.phone)) {
          const call = el("a", "btn sm", `Call ${m.phone}`);
          call.href = "tel:" + m.phone.replace(/[^\d+]/g, "");
          call.style.marginTop = ".35rem";
          d.append(call);
        }
        return d;
      })
    : [el("div", "meta", "Coordinate your book exchange here.")]));
  $("#chatMessages").scrollTop = $("#chatMessages").scrollHeight;
}

function openExchangeChat(s) {
  activeChatSwap = s;
  $("#phoneWrap").hidden = true;
  const chatMap = mapsUrl(s);
  $("#chatMapLink").hidden = !chatMap;
  if (chatMap) $("#chatMapLink").href = chatMap;
  $("#chatTitle").textContent = s.title;
  $("#chatMeta").textContent = `Owner: ${s.ownerName} · Requester: ${s.requestedByName || "—"} · Status: ${s.status}`;

  renderHandoff($("#otpBox"), db, s, user.uid === s.ownerId, async code => {
    await completeExchangeHandoff(s, code);
    $("#chatDlg").close();
  });

  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  if (demoMode) {
    renderChatMessages(s._messages || []);
  } else {
    chatUnsub = onSnapshot(query(collection(db, "exchanges", s.id, "messages"), orderBy("createdAt")), snap => {
      renderChatMessages(snap.docs.map(d => d.data()));
    });
  }

  $("#chatDlg").showModal();
  if (!demoMode && s.status === "accepted") {
    live().then(m => m ? m.initLive(db, user, s) : toast("live.js unavailable"));
  } else {
    $("#livePanel").hidden = true;
  }
}

$("#chatPhotoInput").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file || !activeChatSwap || !user) return;
  try {
    const photoUrl = await compressImageFile(file, 640, 0.7);
    await sendChatMessage({ text: "Photo", photoUrl });
  } catch { toast("Could not send photo."); }
  e.target.value = "";
});

async function sendChatMessage(extra) {
  const msg = { senderId: user.uid, senderName: profile?.name || "Reader", createdAt: serverTimestamp(), ...extra };
  try {
    if (demoMode) {
      activeChatSwap._messages = [...(activeChatSwap._messages || []), msg];
      renderChatMessages(activeChatSwap._messages);
    } else {
      await addDoc(collection(db, "exchanges", activeChatSwap.id, "messages"), msg);
    }
    return true;
  } catch { toast("Could not send message."); return false; }
}

$("#chatForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!activeChatSwap || !user) return;
  const text = clean($("#chatInput").value, 300);
  if (!text) return;
  if (await sendChatMessage({ text })) $("#chatInput").value = "";
});

$("#phoneToggle").onclick = () => {
  const w = $("#phoneWrap");
  w.hidden = !w.hidden;
  if (!w.hidden) $("#phoneInput").focus();
};
$("#phoneForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!activeChatSwap || !user) return;
  const phone = clean($("#phoneInput").value, 18);
  if (!PHONE_RE.test(phone)) return toast("Enter a valid phone number.");
  if (await sendChatMessage({ text: "Shared a phone number", phone })) {
    $("#phoneInput").value = "";
    $("#phoneWrap").hidden = true;
    toast("Number shared with your partner");
  }
});

$("#chatClose").onclick = () => {
  if (liveMod) live().then(m => m && m.closeLive());
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  $("#chatDlg").close();
};

async function completeExchangeHandoff(s, code) {
  if (!demoMode) {
  }
  if (demoMode) {
    s.status = "Exchanged";
    if (profile) profile.exchangesCompleted = (profile.exchangesCompleted || 0) + 1;
    renderAll();
    openRatingModal(s);
    return toast("Exchanged!");
  }
  // A transaction waits for the server, so a wrong code never shows as success.
  await runTransaction(db, async tx => {
    tx.update(doc(db, "exchanges", s.id), { status: s.listingType === "Lend" ? "Lent" : "Exchanged", completedAt: serverTimestamp(), code });
  });
  await updateDoc(doc(db, "users", user.uid), { exchangesCompleted: increment(1) }).catch(() => {});
  live().then(m => m && m.closeLive().then(() => m.clearLive(db, s.id, [s.ownerId, s.requestedBy])));
  toast("Exchange completed");
  openRatingModal(s);
}

// ---------- Ratings, Clubs, Shelf & Admin ----------
function openRatingModal(s) {
  ratingTarget = s;
  $("#rateSub").textContent = `${s.title} · ${s.ownerName}`;
  $("#rateDlg").showModal();
}
$("#rateClose").onclick = () => $("#rateDlg").close();
$("#rateForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!ratingTarget) return;
  const stars = parseInt(new FormData(e.target).get("stars"), 10) || 5;
  if (!demoMode) {
    const ownerRef = doc(db, "users", ratingTarget.ownerId);
    const snap = await getDoc(ownerRef);
    if (snap.exists()) {
      const d = snap.data();
      const cnt = (d.ratingCount || 0) + 1;
      const next = Math.round((((d.trustScore || 5) * (d.ratingCount || 0) + stars) / cnt) * 10) / 10;
      await updateDoc(ownerRef, { ratingCount: cnt, trustScore: next });
    }
  }
  $("#rateDlg").close();
  toast("Rating saved");
});

$("#newClubBtn").onclick = () => (user ? $("#clubDlg").showModal() : openAuth());
$("#clubClose").onclick = () => $("#clubDlg").close();
$("#clubForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const club = {
    name: clean(f.get("name"), 80),
    bookTitle: clean(f.get("bookTitle"), 120),
    meetingInfo: clean(f.get("meetingInfo"), 80),
    description: clean(f.get("description"), 250),
    createdBy: user.uid,
    members: [user.uid],
    posts: [],
    createdAt: serverTimestamp()
  };
  if (demoMode) { clubs.unshift({ id: "c" + Date.now(), ...club }); renderClubs(); }
  else { await addDoc(collection(db, "clubs"), club); }
  $("#clubDlg").close();
  e.target.reset();
  toast("Club created");
});

function renderClubs() {
  $("#clubGrid").replaceChildren(...(clubs.length
    ? clubs.map(c => {
        const card = el("article", "card");
        const cv = el("div", "cover");
        cv.style.backgroundColor = colorFor(c.name);
        cv.append(el("span", "", c.name), el("span", "cover-badge", `${(c.members || []).length}`));
        const body = el("div", "body");
        body.append(el("h3", "", c.bookTitle), el("div", "meta", c.meetingInfo || "Open club"));
        if (c.description) body.append(el("p", "", c.description));
        const row = el("div", "row");
        const joined = user && (c.members || []).includes(user.uid);
        if (!joined) {
          const jBtn = el("button", "btn sm", "Join");
          jBtn.onclick = async () => {
            if (!user) return openAuth();
            if (demoMode) { c.members.push(user.uid); renderClubs(); return toast("Joined"); }
            await updateDoc(doc(db, "clubs", c.id), { members: arrayUnion(user.uid) });
            toast("Joined");
          };
          row.append(jBtn);
        } else {
          row.append(el("span", "tag ok", "Joined"));
          const open = el("button", "btn sm", "Open club");
          open.onclick = () => demoMode ? toast("Sign-in with Firebase is needed for club features.") : openClub(db, user, profile?.handle || profile?.name || "Member", c);
          row.append(open);
        }
        body.append(row);
        card.append(cv, body);
        return card;
      })
    : [el("div", "empty", "No clubs yet.")]));
}

$("#wishForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!user) return openAuth();
  const q = clean(new FormData(e.target).get("wishQuery"), 100);
  if (!q) return;
  const item = { title: q, isbn: q };
  if (demoMode) { profile.wishlist = [...(profile.wishlist || []), item]; e.target.reset(); renderAll(); return toast("Added"); }
  await updateDoc(doc(db, "users", user.uid), { wishlist: arrayUnion(item) });
  e.target.reset();
  toast("Added");
});

if ($("#saveGoalBtn")) {
  $("#saveGoalBtn").onclick = async () => {
    if (!user) return openAuth();
    const val = Math.min(200, Math.max(1, parseInt($("#goalInput").value, 10) || 12));
    if (demoMode) {
      profile.readingGoal = val;
      renderShelf();
      return toast("Reading goal updated");
    }
    await updateDoc(doc(db, "users", user.uid), { readingGoal: val });
    toast("Reading goal updated");
  };
}

function renderShelf() {
  if (!user) return;
  const p = profile || {};
  const readCount = p.booksRead || 0;
  const goalTarget = p.readingGoal || 12;

  $("#userStats").replaceChildren(
    statTile(String(p.exchangesCompleted || 0), "Exchanges"),
    statTile(String(readCount), "Books Read"),
    statTile(`${p.trustScore ?? 5.0}`, "Rating")
  );

  if ($("#goalInput")) $("#goalInput").value = String(goalTarget);
  if ($("#goalLabel")) $("#goalLabel").textContent = `${readCount} of ${goalTarget} books completed`;
  if ($("#goalProgressFill")) {
    const pct = Math.min(100, Math.round((readCount / Math.max(1, goalTarget)) * 100));
    $("#goalProgressFill").style.width = `${pct}%`;
  }

  const wish = p.wishlist || [];
  $("#wishList").replaceChildren(...(wish.length
    ? wish.map(w => {
        const chip = el("span", "chip", w.title);
        const rm = el("button", "", "×");
        rm.onclick = async () => {
          if (demoMode) { p.wishlist = p.wishlist.filter(x => x !== w); renderAll(); return; }
          await updateDoc(doc(db, "users", user.uid), { wishlist: arrayRemove(w) });
        };
        chip.append(rm);
        return chip;
      })
    : [el("span", "meta", "No watched titles.")]));

  const act = loans.filter(l => l.status === "active");
  $("#myLoans").replaceChildren(...(act.length
    ? act.map(l => {
        const book = books.find(b => b.id === l.bookId) || { id: l.bookId, title: l.title, author: l.author };
        const left = daysLeft(l.dueAt);
        const c = el("article", "card");
        const cv = el("div", "cover");
        cv.style.backgroundColor = colorFor(l.title);
        cv.append(el("span", "", l.title), el("span", "cover-badge", `${left}d left`));
        const body = el("div", "body");
        body.append(el("div", "meta", l.author));
        const row = el("div", "row");
        const readBtn = el("button", "btn sm", "Read");
        readBtn.onclick = () => openReader(book, l.progress || 0, saveReadingProgress);
        const extBtn = el("button", "btn alt sm", "+7d");
        extBtn.onclick = () => extendLoan(l);
        const retBtn = el("button", "btn alt sm", "Return");
        retBtn.onclick = () => giveBack(l);
        row.append(readBtn, extBtn, retBtn);
        body.append(row);
        c.append(cv, body);
        return c;
      })
    : [el("div", "empty", "No borrowed books.")]));

  const mine = swaps.filter(s => s.ownerId === user.uid);
  renderMine($("#mySwaps"), mine, ownerActions());

  const reqs = swaps.filter(s => s.requestedBy === user.uid || (s.requesterIds || []).includes(user.uid));
  $("#myRequests").replaceChildren(...(reqs.length ? reqs.map(s => swapCard(s, false)) : [el("div", "empty", "No requests.")]));

  const filter = $("#listStatusFilter").value;
  const map = p.shelfStatus || {};
  const shelved = books.filter(b => map[b.id] && (filter === "all" || map[b.id] === filter));
  $("#personalLists").replaceChildren(...(shelved.length ? shelved.map(bookCard) : [el("div", "empty", "No shelved books.")]));
}

$("#listStatusFilter").onchange = renderShelf;

function button2(label, fn) { const b = el("button", "btn alt sm", label); b.onclick = fn; return b; }

async function relistSwap(s) {
  await updateDoc(doc(db, "exchanges", s.id), { status: "open", requesterIds: [], requestedBy: null, requestedByName: null })
    .catch(() => toast("Could not list again."));
}

function ownerActions() {
  return {
    requests: s => showRequests(db, s, acceptSwap, id => { const x = swaps.find(w => w.id === id); if (x) openExchangeChat(x); }), relist: relistSwap, remove: deleteSwap, chat: openExchangeChat,
    save: async (s, patch) => {
      if (demoMode) { Object.assign(s, patch); return renderAll(); }
      await updateDoc(doc(db, "exchanges", s.id), patch);
    }
  };
}

// "Add book" tab: everything this person has uploaded.
function renderUploads() {
  let box = $("#myUploads");
  if (!box) { box = el("div"); box.id = "myUploads"; $("#contribute").append(box); }
  const mine = user ? books.filter(b => b.addedBy === user.uid) : [];
  const grid = el("div", "grid");
  grid.append(...(mine.length ? mine.map(bookCard) : [el("div", "empty", "You haven't uploaded a book yet. Add one with the form above.")]));
  box.replaceChildren(el("h2", "", `Books you uploaded (${mine.length})`), grid);
}

function statTile(val, lbl) {
  const d = el("div", "stat-card");
  d.append(el("div", "stat-val", val), el("div", "stat-lbl", lbl));
  return d;
}

async function reportItem(targetType, targetId, targetTitle) {
  if (!user) return openAuth();
  if (!demoMode) return showReports(db, user, targetType, targetId, targetTitle);
  const reason = clean(prompt(`Reason for reporting "${targetTitle}":`) || "", 200);
  if (!reason) return;
  const rep = { targetType, targetId, targetTitle, reason, reportedBy: user.uid, status: "open", createdAt: serverTimestamp() };
  if (demoMode) { reports.unshift({ id: "r" + Date.now(), ...rep }); if (role === "admin") renderAdmin(); return toast("Reported"); }
}

// ---------- Book Upload: Cloudinary Original PDF + EPUB/TXT ----------
$("#adminCoverFile").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try { adminCoverDataUrl = await compressImageFile(file, 480, 0.78); toast("Photo attached"); }
  catch { toast("Invalid image"); }
});

const MAX_TEXT = 240000;

function loadScript(src, globalName) {
  return new Promise((res, rej) => {
    if (window[globalName]) return res(window[globalName]);
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => res(window[globalName]);
    s.onerror = () => rej(new Error("Could not load " + globalName));
    document.head.append(s);
  });
}

async function uploadPdfToCloudinary(file) {
  if (!CLOUDINARY_CLOUD_NAME || CLOUDINARY_CLOUD_NAME === "YOUR_CLOUD_NAME") {
    throw new Error("Set CLOUDINARY_CLOUD_NAME in js/app.js first.");
  }
  const fd = new FormData();
  fd.append("file", file);
  fd.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
  fd.append("folder", "openshelf_books");

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/raw/upload`,
    { method: "POST", body: fd }
  );
  const data = await res.json();
  if (!res.ok || !data.secure_url) {
    throw new Error(data.error?.message || "Cloudinary upload failed");
  }
  return data.secure_url;
}

async function epubToText(file, onPage) {
  const JSZip = await loadScript("https://unpkg.com/jszip@3.10.1/dist/jszip.min.js", "JSZip");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = s => new DOMParser().parseFromString(s, "application/xml");
  const opfPath = xml(await zip.file("META-INF/container.xml").async("string")).querySelector("rootfile").getAttribute("full-path");
  const opf = xml(await zip.file(opfPath).async("string"));
  const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
  const manifest = {};
  opf.querySelectorAll("manifest > item").forEach(i => { manifest[i.getAttribute("id")] = i.getAttribute("href"); });
  const order = [...opf.querySelectorAll("spine > itemref")].map(r => manifest[r.getAttribute("idref")]).filter(Boolean);
  let out = "";
  for (let i = 0; i < order.length && out.length < MAX_TEXT; i++) {
    const entry = zip.file(base + order[i]) || zip.file(decodeURIComponent(base + order[i]));
    if (!entry) continue;
    const page = new DOMParser().parseFromString(await entry.async("string"), "text/html");
    out += (page.body ? page.body.textContent : "").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim() + "\n\n";
    onPage(i + 1, order.length);
  }
  return out;
}

$("#adminTextFile").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const status = $("#adminFileStatus"), form = $("#bookForm").elements;
  pendingPdfFile = null;
  try {
    if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
      if (file.size > 10 * 1024 * 1024) return toast("PDF is too large (max 10 MB on Cloudinary free plan).");
      pendingPdfFile = file;
      form.digitalText.value = "";
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      status.textContent = `${file.name} (${sizeMb} MB) ready — will upload original PDF as-is`;
    } else if (/\.epub$/i.test(file.name) || file.type === "application/epub+zip") {
      if (file.size > 30 * 1024 * 1024) return toast("EPUB is too large (max 30 MB).");
      status.textContent = "Reading EPUB...";
      let text = await epubToText(file, (i, n) => { status.textContent = `Reading EPUB... part ${i}/${n}`; });
      if (text.trim().length < 20) text = `[EPUB: ${file.name}]\n\nUploaded to OpenShelf.`;
      form.digitalText.value = clean(text, MAX_TEXT);
      status.textContent = `${file.name} ready (${form.digitalText.value.length.toLocaleString()} characters)`;
    } else {
      const text = await file.text();
      form.digitalText.value = clean(text, MAX_TEXT);
      status.textContent = `${file.name} ready (${form.digitalText.value.length.toLocaleString()} characters)`;
    }
    if (!form.title.value) form.title.value = clean(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "), 120);
  } catch (err) {
    console.error(err);
    pendingPdfFile = null;
    status.textContent = "";
    toast("Could not read that file.");
  }
});

$("#bookForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!user) return openAuth();
  const f = new FormData(e.target);
  const text = clean(f.get("digitalText"), MAX_TEXT);
  if (!pendingPdfFile && !text) return toast("Please choose a PDF, EPUB or TXT file first.");

  const status = $("#adminFileStatus");
  let pdfUrl = "";

  try {
    if (pendingPdfFile) {
      if (demoMode) {
        pdfUrl = URL.createObjectURL(pendingPdfFile);
      } else {
        status.textContent = "Uploading PDF to Cloudinary...";
        pdfUrl = await uploadPdfToCloudinary(pendingPdfFile);
      }
    }

    const bookObj = {
      title: clean(f.get("title"), 120),
      author: clean(f.get("author"), 80),
      genre: clean(f.get("genre"), 40),
      language: "English",
      format: "E-Book",
      coverUrl: safeImgUrl(adminCoverDataUrl),
      synopsis: "",
      digitalText: text,
      pdfUrl,
      fileName: pendingPdfFile ? pendingPdfFile.name : "",
      copies: 1,
      available: 1,
      unlimited: true,
      addedBy: user.uid,
      addedByName: profile?.name || "Member",
      addedByHandle: profile?.handle || "@member",
      waitlist: [],
      avgRating: 0,
      reviewCount: 0,
      createdAt: serverTimestamp()
    };

    if (demoMode) {
      books.unshift({ id: "b" + Date.now(), ...bookObj });
      renderAll();
    } else {
      await addDoc(collection(db, "books"), bookObj);
    }

    e.target.reset();
    adminCoverDataUrl = "";
    pendingPdfFile = null;
    status.textContent = "";
    toast("Book added. It is listed below.");
    renderUploads();
    $("#myUploads")?.scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    console.error(err);
    status.textContent = "";
    toast(err.message || "Could not upload PDF.");
  }
});

function renderAdmin() {
  const activeCount = demoMode ? loans.filter(l => l.status === "active").length : allActiveLoans.length;
  const completedSwaps = swaps.filter(s => ["swapped", "Exchanged"].includes(s.status)).length;
  const openReports = reports.filter(r => r.status === "open");

  $("#adminStats").replaceChildren(
    statTile(String(books.length), "Books"),
    statTile(String(activeCount), "Active Loans"),
    statTile(String(completedSwaps), "Exchanged"),
    statTile(String(openReports.length), "Reports")
  );

  $("#reportQueue").replaceChildren(...(openReports.length
    ? openReports.map(r => {
        const item = el("div", "mini-item");
        item.append(el("div", "", `${r.targetTitle}: ${r.reason}`));
        const btn = el("button", "btn sm", "Resolve");
        btn.onclick = async () => {
          if (demoMode) { r.status = "resolved"; renderAdmin(); return; }
          await updateDoc(doc(db, "reports", r.id), { status: "resolved" });
        };
        item.append(btn);
        return item;
      })
    : [el("div", "empty", "No open reports.")]));

  const loanList = demoMode ? loans.filter(l => l.status === "active") : allActiveLoans;
  $("#adminLoans").replaceChildren(...(loanList.length
    ? loanList.map(l => el("div", "mini-item", `${l.title} — ${l.userName || l.uid}`))
    : [el("div", "empty", "No active loans.")]));
}