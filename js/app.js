// LibroLoop main app: Digital Library, E-Reader, P2P Exchange with Real Photos & Map Verification, Credits, OTP & Librarian Admin
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, runTransaction, serverTimestamp, arrayUnion, arrayRemove, increment } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { firebaseConfig, configured } from "./firebase-config.js";
import { $, el, toast, clean, safeImgUrl, colorFor, generateOtp, daysLeft, addDaysIso, haversineKm, compressImageFile, lookupBookMetadata, lookupGutenbergBook } from "./utils.js";
import { openReader, initReaderControls } from "./reader.js";
import { openPickerMap, verifyPinWithGps, getPickedLocation, resetPickedLocation, renderExplorerMap } from "./map.js";

let auth, db, demoMode = false;
let user = null, profile = null, role = "member";
let books = [], swaps = [], clubs = [], loans = [], reports = [], allActiveLoans = [];
let unsubs = [], chatUnsub = null;
let userCoords = null, activeChatSwap = null, ratingTarget = null;
let pendingSwapPhotos = [];
let adminCoverDataUrl = "";
let mapViewOpen = false;

initReaderControls();

if (!configured) {
  $("#cfgWarn").hidden = false;
  $("#demoModeBtn").onclick = startDemoMode;
} else {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  startFirebase();
}

// ---------- Synchronized Desktop & Mobile Tabs ----------
function handleNavClick(e) {
  const b = e.target.closest("button[data-t]");
  if (!b) return;
  if (b.dataset.t === "shelf" && !user) return openAuth();
  showTab(b.dataset.t);
}
$("#nav").addEventListener("click", handleNavClick);
$("#mobileNav").addEventListener("click", handleNavClick);

function showTab(t) {
  document.querySelectorAll("#nav button, #mobileNav button").forEach(b => {
    b.setAttribute("aria-selected", b.dataset.t === t);
  });
  document.querySelectorAll("main > section").forEach(s => s.hidden = s.id !== t);
  if (t === "exchange" && mapViewOpen) renderSwaps();
}

function setAdminVisibility(isAdmin) {
  document.querySelectorAll('[data-t="admin"]').forEach(el => { el.hidden = !isAdmin; });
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
  "auth/too-many-requests": "Too many attempts. Wait a minute and try again.",
  "auth/popup-closed-by-user": "Google sign-in was cancelled.",
  "auth/unauthorized-domain": "Add this domain in Firebase Console > Authentication > Settings > Authorized domains.",
  "permission-denied": "Database rules blocked saving your profile. Publish firebase/firestore.rules."
}[e.code] || `Something went wrong (${e.code || "unknown"}).`);

const defaultProfile = (name, email, city = "") => ({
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
  badges: ["Welcome Reader"],
  createdAt: serverTimestamp()
});

$("#authForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!configured) return;
  const f = new FormData(e.target), email = clean(f.get("email"), 120), pw = f.get("password");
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
    toast("Welcome to LibroLoop (+3 Loop Credits)");
  } catch (err) { $("#authErr").textContent = authErr(err); }
});

$("#googleBtn").onclick = async () => {
  if (!configured) return;
  try {
    const c = await signInWithPopup(auth, new GoogleAuthProvider());
    const ref = doc(db, "users", c.user.uid);
    if (!(await getDoc(ref)).exists()) {
      await setDoc(ref, defaultProfile(c.user.displayName, c.user.email));
    }
    dlg.close();
    toast("Welcome to LibroLoop");
  } catch (err) { $("#authErr").textContent = authErr(err); }
};

// Trust & Verification Modal
$("#verifyBadgeBtn").onclick = () => {
  if (!user) return openAuth();
  const p = profile || {};
  $("#verifyStatusBox").textContent = p.verified
    ? `✅ Verified Member (${p.verifiedInstitution || "Community ID"})${p.gpsVerified ? " · 📍 GPS Neighborhood Verified" : ""}`
    : "⚠️ Unverified Account — Verify an institutional/campus email (.edu, .ac.in, .org) or GPS neighborhood to earn your Trust Shield.";
  $("#verifyDlg").showModal();
};
$("#verifyClose").onclick = () => $("#verifyDlg").close();

$("#verifyGpsProfileBtn").onclick = () => {
  if (!navigator.geolocation) return toast("Geolocation not supported.");
  navigator.geolocation.getCurrentPosition(async pos => {
    userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (demoMode) {
      profile.gpsVerified = true;
      renderAll();
      return toast("GPS Neighborhood Verified ✓");
    }
    await updateDoc(doc(db, "users", user.uid), { gpsVerified: true });
    toast("GPS Neighborhood Verified ✓");
  }, () => toast("Location permission denied."));
};

$("#verifyForm").addEventListener("submit", async e => {
  e.preventDefault();
  const instEmail = clean(new FormData(e.target).get("instEmail"), 100).toLowerCase();
  const domain = instEmail.split("@")[1] || "";
  const trustedDomain = /\.(edu|ac\.in|org|gov|edu\.in)$/.test(domain);
  if (!trustedDomain) {
    return toast("Use a valid academic/institutional domain (.edu, .ac.in, .org, .gov)");
  }
  if (demoMode) {
    profile.verified = true;
    profile.verifiedInstitution = domain;
    $("#verifyDlg").close();
    renderAll();
    return toast(`Verified via ${domain} ✓`);
  }
  await updateDoc(doc(db, "users", user.uid), { verified: true, verifiedInstitution: domain });
  $("#verifyDlg").close();
  toast(`Verified via ${domain} ✓`);
});

// ---------- Firebase Realtime Sync ----------
function startFirebase() {
  onSnapshot(query(collection(db, "books"), orderBy("title")), s => {
    books = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAll();
  }, () => toast("Could not load catalogue"));

  onSnapshot(query(collection(db, "exchanges"), orderBy("createdAt", "desc")), s => {
    swaps = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderAll();
  }, () => toast("Could not load swaps"));

  onSnapshot(query(collection(db, "clubs"), orderBy("createdAt", "desc")), s => {
    clubs = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderClubs();
  }, () => {});

  onAuthStateChanged(auth, async u => {
    user = u;
    unsubs.forEach(f => f());
    unsubs = [];
    role = "member";
    profile = null;
    loans = [];

    $("#authBtn").textContent = u ? "Sign out" : "Sign in";
    $("#who").textContent = u ? (u.displayName || u.email) : "";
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

function updateHeaderBadges() {
  if (!profile) return;
  $("#creditPill").textContent = `🪙 ${profile.credits ?? 0}`;
  const vBtn = $("#verifyBadgeBtn");
  vBtn.textContent = profile.verified ? "✓ Verified" : "Verify ID";
  vBtn.className = `tag verify-pill ${profile.verified ? "ok" : "am"}`;
}

// ---------- Local Demo Mode ----------
function startDemoMode() {
  demoMode = true;
  $("#cfgWarn").hidden = true;
  user = { uid: "demo-user", displayName: "Anurag (Demo)", email: "anurag@bit-bangalore.edu.in" };
  role = "admin";
  profile = {
    name: "Anurag (Demo)",
    email: "anurag@bit-bangalore.edu.in",
    city: "Bengaluru",
    role: "admin",
    credits: 4,
    verified: true,
    verifiedInstitution: "bit-bangalore.edu.in",
    gpsVerified: true,
    trustScore: 4.9,
    ratingCount: 8,
    exchangesCompleted: 6,
    booksRead: 5,
    readingGoal: 12,
    wishlist: [{ title: "Clean Code", isbn: "9780132350884" }],
    shelfStatus: { b1: "reading" }
  };
  books = [
    { id: "b1", title: "Designing Data-Intensive Applications", author: "Martin Kleppmann", genre: "Technology", format: "Digital + Print", publisher: "O'Reilly Media, 2017", pages: 616, language: "English", isbn: "9781449373320", copies: 4, available: 3, avgRating: 4.9, reviewCount: 12, waitlist: [], synopsis: "The big ideas behind reliable, scalable, and maintainable systems.", digitalText: "Chapter 1: Reliable, Scalable, and Maintainable Applications.\n\nMany applications today are data-intensive rather than compute-intensive. Raw CPU power is rarely a limiting factor for these applications; bigger problems are usually the amount of data, the complexity of data, and the speed at which it is changing.\n\nReliability means making systems work correctly, even when faults occur. Scalability means having strategies for keeping performance good, even when load increases. Maintainability means making life better for the engineering and operations teams who need to work with the system." },
    { id: "b2", title: "The Pragmatic Programmer", author: "Andrew Hunt & David Thomas", genre: "Technology", format: "E-Book", publisher: "Addison-Wesley, 2019", pages: 352, language: "English", isbn: "9780135957059", copies: 2, available: 0, avgRating: 4.8, reviewCount: 9, waitlist: [{ uid: "u2", name: "Riya" }], synopsis: "Your journey to mastery in modern software craftsmanship.", digitalText: "Topic 1: It's Your Life.\nYou have agency over your career and craft. Kaizen—continuous small improvements every day—compounds into mastery over time." },
    { id: "b3", title: "Sapiens: A Brief History of Humankind", author: "Yuval Noah Harari", genre: "History", format: "Audiobook", publisher: "Harper, 2015", pages: 443, language: "English", isbn: "9780062316097", copies: 3, available: 2, avgRating: 4.7, reviewCount: 15, waitlist: [], synopsis: "From hunter-gatherers to the cognitive and scientific revolutions.", digitalText: "Part One: The Cognitive Revolution.\nAbout 70,000 years ago, organisms belonging to the species Homo sapiens started to form even more elaborate structures called cultures." }
  ];
  swaps = [
    { id: "s1", title: "Clean Code", author: "Robert C. Martin", isbn: "9780132350884", binding: "Paperback", language: "English", listingType: "Swap", condition: "Like New", city: "Koramangala, Bengaluru", safeSpot: "Cubbon Park Metro / Central Library", note: "Looking for Algorithms or System Design books", status: "open", ownerId: "u2", ownerName: "Riya Sharma", ownerVerified: true, ownerRating: 4.9, gpsVerified: true, lat: 12.9716, lng: 77.5946, photos: [], audit: [{ at: "Today, 10:15 AM", label: "Listed with GPS Location Verified" }] },
    { id: "s2", title: "Atomic Habits", author: "James Clear", isbn: "9780735211292", binding: "Hardcover", language: "English", listingType: "Give Away", condition: "Good", city: "Indiranagar, Bengaluru", safeSpot: "Indiranagar Third Wave Coffee", note: "Free to pass forward!", status: "open", ownerId: "u3", ownerName: "Karthik R", ownerVerified: true, ownerRating: 5.0, gpsVerified: true, lat: 12.9784, lng: 77.6408, photos: [], audit: [{ at: "Today, 11:40 AM", label: "Listed as Give Away (+1 Credit)" }] }
  ];
  clubs = [
    { id: "c1", name: "Systems & AI Reading Circle", bookTitle: "Designing Data-Intensive Applications", meetingInfo: "Sundays 6:00 PM · Online & Bengaluru", description: "Weekly chapter breakdowns on distributed systems and ML infrastructure.", members: ["demo-user", "u2"], posts: [{ author: "Riya", text: "Chapter 1 replication trade-offs discussion was super clear!" }] }
  ];
  loans = [
    { id: "l1", uid: "demo-user", bookId: "b1", title: "Designing Data-Intensive Applications", author: "Martin Kleppmann", status: "active", dueAt: addDaysIso(11), progress: 35 }
  ];
  $("#who").textContent = profile.name;
  $("#authBtn").textContent = "Demo Active";
  $("#creditPill").hidden = false;
  $("#verifyBadgeBtn").hidden = false;
  updateHeaderBadges();
  setAdminVisibility(true);
  renderAll();
  toast("Local Demo Mode active — explore all features!");
}

function renderAll() {
  checkSmartMatches();
  renderRecommendations();
  renderBooks();
  renderSwaps();
  renderClubs();
  renderShelf();
  if (role === "admin") renderAdmin();
}

// ---------- Smart Match Wishlist Alerts ----------
function checkSmartMatches() {
  const banner = $("#matchBanner");
  const wish = profile?.wishlist || [];
  if (!user || !wish.length) { banner.hidden = true; return; }
  const matches = [];
  for (const w of wish) {
    const q = (w.title || w.isbn || "").toLowerCase();
    if (!q) continue;
    const libHit = books.find(b => b.available > 0 && (`${b.title} ${b.isbn || ""}`).toLowerCase().includes(q));
    const swapHit = swaps.find(s => s.status === "open" && s.ownerId !== user.uid && (`${s.title} ${s.isbn || ""}`).toLowerCase().includes(q));
    if (libHit) matches.push(`"${libHit.title}" is available in the Library`);
    if (swapHit) matches.push(`"${swapHit.title}" was listed on Exchange in ${swapHit.city}`);
  }
  if (!matches.length) { banner.hidden = true; return; }
  banner.hidden = false;
  banner.textContent = `🔔 Smart Match Alert: ${matches[0]}${matches.length > 1 ? ` (+${matches.length - 1} more)` : ""}`;
}

// ---------- Hybrid Recommendations ----------
function renderRecommendations() {
  const wrap = $("#forYouWrap");
  if (!user || !books.length) { wrap.hidden = true; return; }
  const borrowedIds = new Set(loans.map(l => l.bookId));
  const favGenres = new Set(loans.map(l => books.find(b => b.id === l.bookId)?.genre).filter(Boolean));
  const recs = books
    .filter(b => !borrowedIds.has(b.id) && b.available > 0)
    .sort((a, b) => (favGenres.has(b.genre) ? 2 : 0) + (b.avgRating || 0) - ((favGenres.has(a.genre) ? 2 : 0) + (a.avgRating || 0)))
    .slice(0, 3);
  if (!recs.length) { wrap.hidden = true; return; }
  wrap.hidden = false;
  $("#forYouGrid").replaceChildren(...recs.map(bookCard));
}

// ---------- Library Catalog ----------
function bookCard(b) {
  const c = el("article", "card");
  const cv = el("div", "cover");
  cv.style.backgroundColor = colorFor(b.title);
  const safeCover = safeImgUrl(b.coverUrl);
  if (safeCover) cv.style.backgroundImage = `linear-gradient(to top, rgba(0,0,0,.8), rgba(0,0,0,.15)), url("${safeCover}")`;
  cv.append(el("span", "", b.title), el("span", "cover-badge", b.format || "Digital + Print"));

  const body = el("div", "body");
  body.append(
    el("h3", "", b.title),
    el("div", "meta", `by ${b.author}${b.pages ? ` · ${b.pages}p` : ""}${b.avgRating ? ` · ★ ${b.avgRating}` : ""}`)
  );

  const row = el("div", "row");
  row.append(el("span", "tag", b.genre || "General"));
  const out = b.available < 1;
  row.append(el("span", "tag " + (out ? "rd" : "am"), out ? `Waitlist (${(b.waitlist || []).length})` : `${b.available}/${b.copies} free`));

  const mine = loans.find(l => l.bookId === b.id && l.status === "active");
  if (mine) {
    const readBtn = el("button", "btn sm", "Read / Listen");
    readBtn.onclick = () => openReader(b, mine.progress || 0, saveReadingProgress);
    const retBtn = el("button", "btn alt sm", "Return");
    retBtn.onclick = () => giveBack(mine);
    row.append(readBtn, retBtn);
  } else if (out) {
    const onWait = user && (b.waitlist || []).some(w => w.uid === user.uid);
    const wBtn = el("button", "btn alt sm", onWait ? "On Waitlist" : "Join Waitlist");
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

  if (role === "admin") {
    const delBtn = el("button", "btn warn sm", "Remove");
    delBtn.onclick = () => removeBook(b);
    row.append(delBtn);
  }

  body.append(row);
  c.append(cv, body);
  return c;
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

  const list = books.filter(b =>
    (!g || b.genre === g) &&
    (!fmt || (b.format || "Digital + Print") === fmt) &&
    (!av || b.available > 0) &&
    (`${b.title} ${b.author} ${b.isbn || ""} ${b.genre || ""}`).toLowerCase().includes(q)
  );

  $("#bookGrid").replaceChildren(
    ...(list.length ? list.map(bookCard) : [el("div", "empty", books.length ? "No books match your filters." : "The catalogue is empty. A librarian can add the first books.")])
  );
}

$("#q").oninput = renderBooks;
$("#genre").onchange = renderBooks;
$("#formatFilter").onchange = renderBooks;
$("#availFilter").onchange = renderBooks;

async function borrow(b) {
  if (!user) return openAuth();
  if (loans.filter(l => l.status === "active").length >= 5) return toast("Limit reached: return a book first (max 5).");
  const dueAt = addDaysIso(14);
  if (demoMode) {
    b.available--;
    loans.push({ id: "l" + Date.now(), uid: user.uid, bookId: b.id, title: b.title, author: b.author, status: "active", dueAt, progress: 0 });
    renderAll();
    return toast(`Borrowed "${b.title}" for 14 days`);
  }
  try {
    await runTransaction(db, async tx => {
      const ref = doc(db, "books", b.id), s = await tx.get(ref);
      if (!s.exists() || s.data().available < 1) throw new Error("out");
      tx.update(ref, { available: s.data().available - 1 });
      tx.set(doc(collection(db, "loans")), {
        uid: user.uid, userName: profile?.name || user.displayName || "Reader",
        bookId: b.id, title: b.title, author: b.author,
        status: "active", dueAt, progress: 0, borrowedAt: serverTimestamp()
      });
    });
    toast(`Borrowed "${b.title}" (14-day loan)`);
  } catch { toast("Sorry, no copies are available right now."); }
}

async function joinWaitlist(b) {
  if (!user) return openAuth();
  const entry = { uid: user.uid, name: profile?.name || user.displayName || "Reader", at: new Date().toISOString() };
  if (demoMode) { b.waitlist = [...(b.waitlist || []), entry]; renderBooks(); return toast("Added to waitlist"); }
  try {
    await updateDoc(doc(db, "books", b.id), { waitlist: arrayUnion(entry) });
    toast("Added to waitlist queue");
  } catch { toast("Could not join waitlist."); }
}

async function giveBack(l) {
  if (demoMode) {
    l.status = "returned";
    const b = books.find(x => x.id === l.bookId);
    if (b) b.available = Math.min(b.copies, b.available + 1);
    if (profile) profile.booksRead = (profile.booksRead || 0) + 1;
    renderAll();
    return toast("Returned. Thanks!");
  }
  try {
    await runTransaction(db, async tx => {
      const ref = doc(db, "books", l.bookId), s = await tx.get(ref);
      if (s.exists()) tx.update(ref, { available: Math.min(s.data().copies, s.data().available + 1) });
      tx.update(doc(db, "loans", l.id), { status: "returned", returnedAt: serverTimestamp() });
      tx.update(doc(db, "users", user.uid), { booksRead: increment(1) });
    });
    toast("Returned. Thanks!");
  } catch { toast("Could not return the book."); }
}

async function extendLoan(l) {
  const nextDue = addDaysIso(daysLeft(l.dueAt) + 7);
  if (demoMode) { l.dueAt = nextDue; renderShelf(); return toast("Extended by 7 days"); }
  try { await updateDoc(doc(db, "loans", l.id), { dueAt: nextDue }); toast("Loan extended by 7 days"); }
  catch { toast("Could not extend loan."); }
}

async function saveReadingProgress(bookId, pct) {
  const active = loans.find(l => l.bookId === bookId && l.status === "active");
  if (!active || (active.progress || 0) >= pct) return;
  if (demoMode) { active.progress = pct; renderShelf(); return; }
  try { await updateDoc(doc(db, "loans", active.id), { progress: pct }); } catch {}
}

async function removeBook(b) {
  if (!confirm(`Remove "${b.title}" from the catalogue?`)) return;
  if (demoMode) { books = books.filter(x => x.id !== b.id); renderAll(); return; }
  try { await deleteDoc(doc(db, "books", b.id)); toast("Book removed"); } catch { toast("Not allowed"); }
}

// ---------- Book Details, Shelf Tagging & Community Reviews ----------
function openBookDetails(b) {
  const wrap = $("#bookDlgBody");
  wrap.replaceChildren();
  const status = profile?.shelfStatus?.[b.id] || "";

  wrap.append(
    el("h3", "", b.title),
    el("div", "meta", `by ${b.author} · ${b.genre || "General"} · ${b.format || "Digital + Print"}${b.publisher ? ` · ${b.publisher}` : ""}${b.pages ? ` · ${b.pages} pages` : ""}${b.isbn ? ` · ISBN ${b.isbn}` : ""}`),
    el("p", "", b.synopsis || "Available for community borrowing and reading.")
  );

  if (user) {
    const shelfBar = el("div", "row-gap");
    shelfBar.append(el("strong", "meta", "Personal Shelf:"));
    for (const [val, label] of [["reading", "Currently Reading"], ["want", "Want to Read"], ["finished", "Finished"]]) {
      const btn = el("button", `btn sm ${status === val ? "" : "alt"}`, label);
      btn.onclick = () => setShelfStatus(b.id, val);
      shelfBar.append(btn);
    }
    wrap.append(shelfBar);
  }

  const revTitle = el("h4", "", "Community Reviews");
  revTitle.className = "row-gap";
  wrap.append(revTitle);

  const revList = el("div", "stack");
  wrap.append(revList);

  const renderRevItems = items => {
    revList.replaceChildren(...(items.length
      ? items.map(r => {
          const item = el("div", "mini-item");
          const left = el("div");
          left.append(el("strong", "", `${"★".repeat(r.rating || 5)} ${r.userName}`), el("div", "meta", r.comment));
          item.append(left);
          return item;
        })
      : [el("div", "meta", "No reviews yet. Be the first to share your thoughts!")]));
  };

  if (demoMode) {
    renderRevItems(b._reviews || [{ userName: "Riya", rating: 5, comment: "Essential reading for every engineer." }]);
  } else {
    onSnapshot(query(collection(db, "books", b.id, "reviews"), orderBy("createdAt", "desc")), snap => {
      renderRevItems(snap.docs.map(d => d.data()));
    });
  }

  if (user) {
    const form = el("form", "inline-form row-gap");
    const sel = el("select");
    [5, 4, 3, 2, 1].forEach(n => sel.append(new Option(`${n} ★`, String(n))));
    const inp = el("input");
    inp.placeholder = "Write a short review...";
    inp.required = true;
    inp.maxLength = 220;
    const sub = el("button", "btn sm", "Post");
    form.append(sel, inp, sub);
    form.onsubmit = async e => {
      e.preventDefault();
      const rating = parseInt(sel.value, 10) || 5;
      const comment = clean(inp.value, 220);
      if (demoMode) {
        b._reviews = [{ userName: profile.name, rating, comment }, ...(b._reviews || [])];
        renderRevItems(b._reviews);
        inp.value = "";
        return toast("Review posted");
      }
      await addDoc(collection(db, "books", b.id, "reviews"), {
        uid: user.uid, userName: profile?.name || "Reader", rating, comment, createdAt: serverTimestamp()
      });
      const nextCount = (b.reviewCount || 0) + 1;
      const nextAvg = Math.round((((b.avgRating || 0) * (b.reviewCount || 0) + rating) / nextCount) * 10) / 10;
      await updateDoc(doc(db, "books", b.id), { reviewCount: nextCount, avgRating: nextAvg });
      inp.value = "";
      toast("Review posted");
    };
    wrap.append(form);
  }

  $("#bookDlg").showModal();
}
$("#bookDlgClose").onclick = () => $("#bookDlg").close();

async function setShelfStatus(bookId, val) {
  if (!user) return;
  if (demoMode) {
    profile.shelfStatus = { ...(profile.shelfStatus || {}), [bookId]: val };
    renderShelf();
    return toast(`Shelved as "${val}"`);
  }
  await updateDoc(doc(db, "users", user.uid), { [`shelfStatus.${bookId}`]: val });
  toast("Updated personal shelf");
}

// ---------- P2P Book Exchange: Map View, Multi-Photo Upload, GPS Verification & OTP ----------
$("#geoBtn").onclick = () => {
  if (!navigator.geolocation) return toast("Geolocation not supported.");
  navigator.geolocation.getCurrentPosition(
    pos => {
      userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      $("#radiusFilter").value = "15";
      renderSwaps();
      toast("Location enabled — showing distances near you");
    },
    () => toast("Could not access location permission.")
  );
};

$("#toggleMapViewBtn").onclick = () => {
  mapViewOpen = !mapViewOpen;
  $("#exchangeMapWrap").hidden = !mapViewOpen;
  $("#toggleMapViewBtn").textContent = mapViewOpen ? "▦ Hide Map" : "🗺️ Map View";
  if (mapViewOpen) renderSwaps();
};

$("#newSwap").onclick = () => {
  if (!user) return openAuth();
  pendingSwapPhotos = [];
  renderSwapPhotoPreviews();
  resetPickedLocation();
  if (profile?.city) $("#swapForm").elements.city.value = profile.city;
  $("#swapDlg").showModal();
  openPickerMap(userCoords, $("#pinStatusText"));
};
$("#swapClose").onclick = () => $("#swapDlg").close();

$("#verifyPinGpsBtn").onclick = () => {
  verifyPinWithGps($("#pinStatusText"), coords => { userCoords = coords; });
};

// Multi-Photo Book Upload & Compression
$("#swapPhotosInput").addEventListener("change", async e => {
  const files = [...(e.target.files || [])].slice(0, 3 - pendingSwapPhotos.length);
  if (!files.length) return;
  toast("Compressing book photos...");
  for (const file of files) {
    try {
      const dataUrl = await compressImageFile(file, 720, 0.72);
      pendingSwapPhotos.push(dataUrl);
    } catch { toast("Skipped an unreadable image."); }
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

$("#swapLookupBtn").onclick = async () => {
  const q = $("#swapIsbn").value;
  if (!q) return toast("Enter an ISBN or title first");
  toast("Looking up book metadata...");
  try {
    const meta = await lookupBookMetadata(q);
    if (!meta) return toast("No book found for that query.");
    const f = $("#swapForm").elements;
    f.title.value = meta.title;
    f.author.value = meta.author;
    f.coverUrl.value = meta.coverUrl;
    toast("Auto-filled from Open Library!");
  } catch { toast("Lookup failed — enter details manually."); }
};

$("#bulkAddBtn").onclick = async () => {
  const lines = $("#bulkBooksInput").value.split("\n").map(l => l.trim()).filter(Boolean);
  if (!lines.length) return toast("Paste at least one line (Title - Author)");
  const pin = getPickedLocation();
  for (const line of lines.slice(0, 15)) {
    const [t, a] = line.split("-").map(s => s.trim());
    await createSwapListing({
      title: clean(t, 120),
      author: clean(a || "Unknown Author", 80),
      listingType: "Swap",
      condition: "Good",
      binding: "Paperback",
      language: "English",
      city: clean($("#swapForm").elements.city.value || profile?.city || "Local", 60),
      safeSpot: "",
      note: "Bulk shelf upload",
      coverUrl: "",
      isbn: "",
      photos: [],
      pin
    });
  }
  $("#bulkBooksInput").value = "";
  $("#swapDlg").close();
  toast(`Listed ${Math.min(lines.length, 15)} books from your shelf!`);
};

async function createSwapListing(payload) {
  const pin = payload.pin || getPickedLocation();
  const docData = {
    isbn: payload.isbn || "",
    title: payload.title,
    author: payload.author,
    listingType: payload.listingType,
    condition: payload.condition,
    binding: payload.binding || "Paperback",
    language: payload.language || "English",
    city: payload.city,
    safeSpot: payload.safeSpot || "",
    coverUrl: safeImgUrl(payload.coverUrl),
    photos: (payload.photos || []).map(safeImgUrl).filter(Boolean).slice(0, 3),
    note: payload.note || "",
    creditCost: payload.listingType === "Swap" ? 0 : 1,
    status: "open",
    ownerId: user.uid,
    ownerName: clean(profile?.name || user.displayName || "A reader", 60),
    ownerVerified: Boolean(profile?.verified),
    ownerRating: profile?.trustScore || 5.0,
    gpsVerified: Boolean(pin.gpsVerified),
    lat: pin.lat ?? userCoords?.lat ?? null,
    lng: pin.lng ?? userCoords?.lng ?? null,
    audit: [{ at: new Date().toLocaleString(), label: `Listed (${payload.condition})${pin.gpsVerified ? " · GPS Verified" : ""}` }],
    createdAt: serverTimestamp()
  };
  if (demoMode) {
    swaps.unshift({ id: "s" + Date.now() + Math.random(), ...docData });
    renderAll();
    return;
  }
  await addDoc(collection(db, "exchanges"), docData);
}

$("#swapForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await createSwapListing({
      isbn: clean(f.get("isbn"), 20),
      title: clean(f.get("title"), 120),
      author: clean(f.get("author"), 80),
      listingType: clean(f.get("listingType"), 20),
      condition: clean(f.get("condition"), 30),
      binding: clean(f.get("binding"), 30),
      language: clean(f.get("language"), 30),
      city: clean(f.get("city"), 60),
      safeSpot: clean(f.get("safeSpot"), 80),
      coverUrl: clean(f.get("coverUrl"), 250),
      note: clean(f.get("note"), 300),
      photos: pendingSwapPhotos,
      pin: getPickedLocation()
    });
    $("#swapDlg").close();
    e.target.reset();
    pendingSwapPhotos = [];
    toast("Verified book listing posted!");
  } catch { toast("Could not post listing."); }
});

function swapCard(s, showOwnerTools) {
  const c = el("article", "card");
  const cv = el("div", "cover");
  cv.style.backgroundColor = colorFor(s.title + s.author);
  const heroPhoto = safeImgUrl(s.photos?.[0] || s.coverUrl);
  if (heroPhoto) cv.style.backgroundImage = `linear-gradient(to top, rgba(0,0,0,.82), rgba(0,0,0,.15)), url("${heroPhoto}")`;
  cv.append(
    el("span", "", s.title),
    el("span", "cover-badge", `${s.listingType || "Swap"}${s.photos?.length ? ` · 📷 ${s.photos.length}` : ""}`)
  );

  const dist = userCoords ? haversineKm(userCoords.lat, userCoords.lng, s.lat, s.lng) : null;
  const body = el("div", "body");
  body.append(
    el("h3", "", s.title),
    el("div", "meta", `by ${s.author} · ${s.city}${dist != null ? ` (${dist} km)` : ""}`)
  );
  if (s.safeSpot) body.append(el("div", "meta", `📍 Meetup: ${s.safeSpot}`));

  const row = el("div", "row");
  row.append(
    el("span", "tag", s.condition),
    el("span", "tag " + (s.status === "open" ? "am" : "rd"), s.status.toUpperCase())
  );
  if (s.gpsVerified) row.append(el("span", "tag ok", "📍 GPS Verified"));
  if (s.listingType && s.listingType !== "Swap") row.append(el("span", "tag", "🪙 1 Credit"));

  const mine = user && s.ownerId === user.uid;
  const isRequester = user && s.requestedBy === user.uid;

  const inspectBtn = el("button", "btn alt sm", "Inspect");
  inspectBtn.onclick = () => openExchangeDetail(s);
  row.append(inspectBtn);

  if (!mine && s.status === "open") {
    const reqBtn = el("button", "btn sm", s.listingType === "Swap" ? "Request" : "Claim");
    reqBtn.onclick = () => requestSwap(s);
    row.append(reqBtn);
  }

  if (!mine) {
    row.append(el("span", "meta", `${s.ownerName}${s.ownerVerified ? " ✓" : ""} · ★ ${s.ownerRating || 5.0}`));
  }

  if ((mine || isRequester) && (s.status === "requested" || s.status === "accepted" || s.status === "swapped")) {
    const chatBtn = el("button", "btn alt sm", "💬 Chat & OTP");
    chatBtn.onclick = () => openExchangeChat(s);
    row.append(chatBtn);
  }

  if (mine && showOwnerTools) {
    if (s.status === "requested") {
      body.append(el("div", "meta", `Requested by ${s.requestedByName}${s.offeredBookTitle ? ` (Offers: "${s.offeredBookTitle}")` : ""}`));
      const acc = el("button", "btn sm", "Accept & Gen OTP");
      const dec = el("button", "btn alt sm", "Decline");
      acc.onclick = () => acceptSwap(s);
      dec.onclick = () => declineSwap(s);
      row.append(acc, dec);
    }
    const del = el("button", "btn warn sm", "Delete");
    del.onclick = () => deleteSwap(s);
    row.append(del);
  }

  if (user && !mine) {
    const flagBtn = el("button", "btn warn sm", "Flag");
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
    const matchText = (`${s.title} ${s.author} ${s.city} ${s.isbn || ""} ${s.safeSpot || ""}`).toLowerCase().includes(q);
    const matchType = !typeF || (s.listingType || "Swap") === typeF;
    const matchVer = !verOnly || Boolean(s.ownerVerified || s.gpsVerified);
    let matchRad = true;
    if (radF && userCoords) {
      const d = haversineKm(userCoords.lat, userCoords.lng, s.lat, s.lng);
      matchRad = d != null && d <= radF;
    }
    return matchText && matchType && matchVer && matchRad;
  });
}

function renderSwaps() {
  const list = getFilteredSwaps();
  $("#swapGrid").replaceChildren(
    ...(list.length ? list.map(s => swapCard(s, false)) : [el("div", "empty", "No matching book exchanges found.")])
  );
  if (mapViewOpen) {
    renderExplorerMap(list, userCoords, openExchangeDetail);
  }
}

$("#xq").oninput = renderSwaps;
$("#xTypeFilter").onchange = renderSwaps;
$("#radiusFilter").onchange = renderSwaps;
$("#verifiedOnlyFilter").onchange = renderSwaps;

// Detailed Exchange Inspection Modal
function openExchangeDetail(s) {
  const box = $("#exchangeDetailBody");
  box.replaceChildren();

  box.append(
    el("h3", "", s.title),
    el("div", "meta", `by ${s.author} · ${s.binding || "Paperback"} · ${s.language || "English"}${s.isbn ? ` · ISBN ${s.isbn}` : ""}`)
  );

  const badges = el("div", "row-gap");
  badges.append(
    el("span", "tag", s.listingType || "Swap"),
    el("span", "tag am", s.condition),
    el("span", s.ownerVerified ? "tag ok" : "tag", s.ownerVerified ? `✓ Verified Owner (${s.ownerName})` : `Owner: ${s.ownerName}`),
    el("span", "tag", `★ ${s.ownerRating || 5.0} Trust`)
  );
  if (s.gpsVerified) badges.append(el("span", "tag ok", "📍 GPS Location Verified"));
  box.append(badges);

  // Uploaded Photos Gallery
  const photos = (s.photos || []).map(safeImgUrl).filter(Boolean);
  if (!photos.length && safeImgUrl(s.coverUrl)) photos.push(safeImgUrl(s.coverUrl));
  if (photos.length) {
    const strip = el("div", "gallery-strip");
    photos.forEach((src, i) => {
      const img = el("img");
      img.src = src;
      img.alt = `${s.title} photo ${i + 1}`;
      strip.append(img);
    });
    box.append(strip);
  }

  box.append(
    el("p", "", s.note || "Available for peer-to-peer exchange in good condition."),
    el("div", "meta", `📍 Neighborhood: ${s.city}${s.safeSpot ? ` · Recommended Meetup: ${s.safeSpot}` : ""}`)
  );

  // Audit Trail Timeline
  const audit = s.audit || [];
  if (audit.length) {
    const tlTitle = el("h4", "", "Authenticity & Activity Log");
    tlTitle.className = "row-gap";
    const tl = el("div", "timeline");
    audit.forEach(item => {
      tl.append(el("div", "tl-step", `${item.at} — ${item.label}`));
    });
    box.append(tlTitle, tl);
  }

  const actions = el("div", "row-gap");
  const mine = user && s.ownerId === user.uid;
  if (!mine && s.status === "open") {
    const btn = el("button", "btn", s.listingType === "Swap" ? "Request This Swap" : "Claim with 1 Loop Credit");
    btn.onclick = () => {
      $("#exchangeDetailDlg").close();
      requestSwap(s);
    };
    actions.append(btn);
  }
  box.append(actions);
  $("#exchangeDetailDlg").showModal();
}
$("#exchangeDetailClose").onclick = () => $("#exchangeDetailDlg").close();

async function requestSwap(s) {
  if (!user) return openAuth();
  const needsCredit = s.listingType && s.listingType !== "Swap";
  if (needsCredit && (profile?.credits ?? 0) < 1) {
    return toast("You need at least 1 Loop Credit. List a book to Lend or Give Away to earn credits!");
  }
  const offeredBookTitle = s.listingType === "Swap"
    ? clean(prompt("Which book from your shelf are you offering in return? (Optional)") || "", 100)
    : "";

  const auditEntry = { at: new Date().toLocaleString(), label: `Requested by ${profile?.name || "Reader"}` };
  const patch = {
    status: "requested",
    requestedBy: user.uid,
    requestedByName: clean(profile?.name || user.displayName || "Reader", 60),
    requestedByEmail: user.email || "",
    offeredBookTitle
  };

  if (demoMode) {
    Object.assign(s, patch, { audit: [...(s.audit || []), auditEntry] });
    renderAll();
    return toast("Request sent! Open Chat & OTP to coordinate.");
  }
  try {
    await updateDoc(doc(db, "exchanges", s.id), { ...patch, audit: arrayUnion(auditEntry) });
    toast("Request sent to owner!");
  } catch { toast("Could not send request."); }
}

async function acceptSwap(s) {
  const otp = generateOtp();
  const auditEntry = { at: new Date().toLocaleString(), label: "Accepted by owner · 4-digit Handoff OTP generated" };
  if (demoMode) {
    s.status = "accepted";
    s.handoffOtp = otp;
    s.audit = [...(s.audit || []), auditEntry];
    renderAll();
    return toast(`Accepted! Handoff OTP is ${otp}`);
  }
  await updateDoc(doc(db, "exchanges", s.id), { status: "accepted", handoffOtp: otp, audit: arrayUnion(auditEntry) });
  toast(`Accepted! Share OTP ${otp} at meetup.`);
}

async function declineSwap(s) {
  const reset = { status: "open", requestedBy: null, requestedByName: null, requestedByEmail: null, offeredBookTitle: null, handoffOtp: null };
  if (demoMode) { Object.assign(s, reset); renderAll(); return; }
  await updateDoc(doc(db, "exchanges", s.id), reset);
}

async function deleteSwap(s) {
  if (!confirm("Delete this listing?")) return;
  if (demoMode) { swaps = swaps.filter(x => x.id !== s.id); renderAll(); return; }
  await deleteDoc(doc(db, "exchanges", s.id));
}

// ---------- In-App Exchange Chat, Condition Photo Proof & 4-Digit OTP Handoff ----------
function openExchangeChat(s) {
  activeChatSwap = s;
  $("#chatTitle").textContent = `${s.title} (${s.listingType || "Swap"})`;
  $("#chatMeta").textContent = `Owner: ${s.ownerName} · Requester: ${s.requestedByName || "Pending"}`;

  const otpBox = $("#otpBox");
  const isOwner = user.uid === s.ownerId;
  if (s.status === "accepted") {
    otpBox.hidden = false;
    otpBox.replaceChildren();
    if (isOwner) {
      otpBox.append(
        el("strong", "", `🔑 Your Handoff PIN: ${s.handoffOtp}`),
        el("div", "meta", "Share this 4-digit PIN only after inspecting & handing over the book in person.")
      );
    } else {
      otpBox.append(
        el("strong", "", "Verify Book Handoff"),
        el("div", "meta", "Inspect the book condition, optionally snap a photo below, and enter the owner's 4-digit PIN:")
      );
      const f = el("form", "inline-form row-gap");
      const inp = el("input");
      inp.placeholder = "4-digit PIN";
      inp.maxLength = 4;
      inp.required = true;
      const btn = el("button", "btn sm", "Confirm Handoff");
      f.append(inp, btn);
      f.onsubmit = async e => {
        e.preventDefault();
        if (inp.value.trim() !== s.handoffOtp) return toast("Incorrect PIN — check with the owner.");
        await completeExchangeHandoff(s);
        $("#chatDlg").close();
      };
      otpBox.append(f);
    }
  } else if (s.status === "swapped") {
    otpBox.hidden = false;
    otpBox.textContent = "✅ Exchange verified & completed!";
  } else {
    otpBox.hidden = true;
  }

  const presets = ["Public Library Lobby", "Campus Main Cafeteria", "Metro Station Concourse", "Community Bookstore"];
  $("#safeSpotChips").replaceChildren(...presets.map(p => {
    const b = el("button", "chip", `📍 ${p}`);
    b.type = "button";
    b.onclick = () => { $("#chatInput").value = `Let's meet at ${p} at 5:30 PM?`; };
    return b;
  }));

  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  const renderMsgs = msgs => {
    $("#chatMessages").replaceChildren(...(msgs.length
      ? msgs.map(m => {
          const d = el("div", `msg ${m.senderId === user.uid ? "me" : ""}`);
          d.append(el("span", "who", m.senderName), el("span", "", m.text));
          const imgSrc = safeImgUrl(m.photoUrl);
          if (imgSrc) {
            const img = el("img");
            img.src = imgSrc;
            img.alt = "Condition proof";
            d.append(img);
          }
          return d;
        })
      : [el("div", "meta", "No messages yet. Coordinate a safe public meetup spot below!")]));
    $("#chatMessages").scrollTop = $("#chatMessages").scrollHeight;
  };

  if (demoMode) {
    renderMsgs(s._messages || []);
  } else {
    chatUnsub = onSnapshot(query(collection(db, "exchanges", s.id, "messages"), orderBy("createdAt")), snap => {
      renderMsgs(snap.docs.map(d => d.data()));
    });
  }

  $("#chatDlg").showModal();
}

$("#chatPhotoInput").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file || !activeChatSwap || !user) return;
  try {
    const photoUrl = await compressImageFile(file, 640, 0.7);
    const msg = { senderId: user.uid, senderName: profile?.name || "Reader", text: "📷 Shared book condition photo proof", photoUrl, createdAt: serverTimestamp() };
    if (demoMode) {
      activeChatSwap._messages = [...(activeChatSwap._messages || []), msg];
      openExchangeChat(activeChatSwap);
    } else {
      await addDoc(collection(db, "exchanges", activeChatSwap.id, "messages"), msg);
    }
    toast("Condition photo sent!");
  } catch { toast("Could not attach photo."); }
  e.target.value = "";
});

$("#chatForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!activeChatSwap || !user) return;
  const text = clean($("#chatInput").value, 300);
  if (!text) return;
  const msg = { senderId: user.uid, senderName: profile?.name || "Reader", text, createdAt: serverTimestamp() };
  if (demoMode) {
    activeChatSwap._messages = [...(activeChatSwap._messages || []), msg];
    openExchangeChat(activeChatSwap);
  } else {
    await addDoc(collection(db, "exchanges", activeChatSwap.id, "messages"), msg);
  }
  $("#chatInput").value = "";
});

$("#chatClose").onclick = () => {
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  $("#chatDlg").close();
};

async function completeExchangeHandoff(s) {
  const creditDelta = s.listingType && s.listingType !== "Swap" ? 1 : 0;
  const auditEntry = { at: new Date().toLocaleString(), label: "OTP verified · Physical handoff completed" };
  if (demoMode) {
    s.status = "swapped";
    s.audit = [...(s.audit || []), auditEntry];
    if (profile) {
      profile.credits = Math.max(0, (profile.credits || 0) - creditDelta);
      profile.exchangesCompleted = (profile.exchangesCompleted || 0) + 1;
    }
    renderAll();
    openRatingModal(s);
    return toast("Handoff confirmed! +1 Eco-Exchange recorded.");
  }

  await runTransaction(db, async tx => {
    tx.update(doc(db, "exchanges", s.id), { status: "swapped", completedAt: serverTimestamp(), audit: arrayUnion(auditEntry) });
    tx.update(doc(db, "users", s.ownerId), {
      credits: increment(creditDelta),
      exchangesCompleted: increment(1)
    });
    tx.update(doc(db, "users", user.uid), {
      credits: increment(-creditDelta),
      exchangesCompleted: increment(1)
    });
  });
  toast("Handoff verified! Credits & trust stats updated.");
  openRatingModal(s);
}

// ---------- Trust Score & Post-Exchange Rating ----------
function openRatingModal(s) {
  ratingTarget = s;
  $("#rateSub").textContent = `Rate your exchange of "${s.title}" with ${s.ownerName}`;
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
  toast("Thank you for rating!");
});

// ---------- Community Reading Clubs ----------
$("#newClubBtn").onclick = () => user ? $("#clubDlg").showModal() : openAuth();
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
  if (demoMode) {
    clubs.unshift({ id: "c" + Date.now(), ...club });
    renderClubs();
  } else {
    await addDoc(collection(db, "clubs"), club);
  }
  $("#clubDlg").close();
  e.target.reset();
  toast("Reading club created!");
});

function renderClubs() {
  $("#clubGrid").replaceChildren(...(clubs.length
    ? clubs.map(c => {
        const card = el("article", "card");
        const cv = el("div", "cover");
        cv.style.backgroundColor = colorFor(c.name);
        cv.append(el("span", "", c.name), el("span", "cover-badge", `${(c.members || []).length} members`));

        const body = el("div", "body");
        body.append(
          el("h3", "", `Reading: ${c.bookTitle}`),
          el("div", "meta", c.meetingInfo),
          el("p", "", c.description)
        );

        const latest = (c.posts || []).slice(-2);
        latest.forEach(p => body.append(el("div", "meta", `💬 ${p.author}: "${p.text}"`)));

        const row = el("div", "row");
        const joined = user && (c.members || []).includes(user.uid);
        if (!joined) {
          const jBtn = el("button", "btn sm", "Join Club");
          jBtn.onclick = async () => {
            if (!user) return openAuth();
            if (demoMode) { c.members.push(user.uid); renderClubs(); return toast("Joined club!"); }
            await updateDoc(doc(db, "clubs", c.id), { members: arrayUnion(user.uid) });
            toast("Joined club!");
          };
          row.append(jBtn);
        } else {
          const noteBtn = el("button", "btn alt sm", "+ Post Note");
          noteBtn.onclick = async () => {
            const text = clean(prompt("Share a discussion note with the club:") || "", 180);
            if (!text) return;
            const post = { author: profile?.name || "Reader", text };
            if (demoMode) { c.posts = [...(c.posts || []), post]; renderClubs(); return; }
            await updateDoc(doc(db, "clubs", c.id), { posts: arrayUnion(post) });
          };
          row.append(noteBtn);
        }

        body.append(row);
        card.append(cv, body);
        return card;
      })
    : [el("div", "empty", "No reading clubs yet. Start the first book circle!")]));
}

// ---------- My Shelf, Wishlist, Goals & Eco-Impact ----------
$("#wishForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!user) return openAuth();
  const q = clean(new FormData(e.target).get("wishQuery"), 100);
  if (!q) return;
  const item = { title: q, isbn: q };
  if (demoMode) {
    profile.wishlist = [...(profile.wishlist || []), item];
    e.target.reset();
    renderAll();
    return toast("Added to Smart Match Wishlist");
  }
  await updateDoc(doc(db, "users", user.uid), { wishlist: arrayUnion(item) });
  e.target.reset();
  toast("Added to Smart Match Wishlist");
});

function renderShelf() {
  if (!user) return;
  const p = profile || {};
  const reused = (p.booksRead || 0) + (p.exchangesCompleted || 0);
  const co2Saved = (reused * 1.4).toFixed(1);

  $("#userStats").replaceChildren(
    statTile(`🪙 ${p.credits ?? 0}`, "Loop Credits"),
    statTile(`★ ${p.trustScore ?? 5.0}${p.verified ? " ✓" : ""}`, `Trust Score (${p.ratingCount || 0} ratings)`),
    statTile(`${p.booksRead || 0} / ${p.readingGoal || 12}`, "Annual Reading Goal"),
    statTile(`${co2Saved} kg`, "CO₂ Saved via Book Reuse")
  );

  const wish = p.wishlist || [];
  $("#wishList").replaceChildren(...(wish.length
    ? wish.map(w => {
        const chip = el("span", "chip", `🔔 ${w.title}`);
        const rm = el("button", "", "×");
        rm.onclick = async () => {
          if (demoMode) { p.wishlist = p.wishlist.filter(x => x !== w); renderAll(); return; }
          await updateDoc(doc(db, "users", user.uid), { wishlist: arrayRemove(w) });
        };
        chip.append(rm);
        return chip;
      })
    : [el("span", "meta", "Add titles or ISBNs above to receive instant alerts when they arrive.")]));

  const act = loans.filter(l => l.status === "active");
  $("#myLoans").replaceChildren(...(act.length
    ? act.map(l => {
        const book = books.find(b => b.id === l.bookId) || { id: l.bookId, title: l.title, author: l.author };
        const left = daysLeft(l.dueAt);
        const c = el("article", "card");
        const cv = el("div", "cover");
        cv.style.backgroundColor = colorFor(l.title);
        cv.append(el("span", "", l.title), el("span", "cover-badge", left < 0 ? "Overdue" : `${left}d left`));

        const body = el("div", "body");
        body.append(el("div", "meta", `by ${l.author} · ${l.progress || 0}% completed`));
        const track = el("div", "progress-track");
        const fill = el("div", "progress-fill");
        fill.style.width = `${l.progress || 0}%`;
        track.append(fill);
        body.append(track);

        const row = el("div", "row");
        const readBtn = el("button", "btn sm", "Open Reader");
        readBtn.onclick = () => openReader(book, l.progress || 0, saveReadingProgress);
        const extBtn = el("button", "btn alt sm", "+7 Days");
        extBtn.onclick = () => extendLoan(l);
        const retBtn = el("button", "btn alt sm", "Return");
        retBtn.onclick = () => giveBack(l);
        row.append(readBtn, extBtn, retBtn);
        body.append(row);
        c.append(cv, body);
        return c;
      })
    : [el("div", "empty", "Nothing borrowed. Browse the library to find your next read.")]));

  const mine = swaps.filter(s => s.ownerId === user.uid);
  $("#mySwaps").replaceChildren(...(mine.length
    ? mine.map(s => swapCard(s, true))
    : [el("div", "empty", "You haven't listed any books for swap or lending yet.")]));

  const reqs = swaps.filter(s => s.requestedBy === user.uid);
  $("#myRequests").replaceChildren(...(reqs.length
    ? reqs.map(s => swapCard(s, false))
    : [el("div", "empty", "No outgoing swap or credit requests.")]));

  const filter = $("#listStatusFilter").value;
  const map = p.shelfStatus || {};
  const shelved = books.filter(b => map[b.id] && (filter === "all" || map[b.id] === filter));
  $("#personalLists").replaceChildren(...(shelved.length
    ? shelved.map(bookCard)
    : [el("div", "empty", "Open any book's Details to tag it as Currently Reading, Want to Read, or Finished.")]));
}

$("#listStatusFilter").onchange = renderShelf;

function statTile(val, lbl) {
  const d = el("div", "stat-card");
  d.append(el("div", "stat-val", val), el("div", "stat-lbl", lbl));
  return d;
}

// ---------- Safety Reporting & Librarian Digital Library Admin ----------
async function reportItem(targetType, targetId, targetTitle) {
  const reason = clean(prompt(`Report "${targetTitle}" — describe the issue (spam, wrong condition, etc.):`) || "", 200);
  if (!reason) return;
  const rep = { targetType, targetId, targetTitle, reason, reportedBy: user.uid, status: "open", createdAt: serverTimestamp() };
  if (demoMode) {
    reports.unshift({ id: "r" + Date.now(), ...rep });
    if (role === "admin") renderAdmin();
    return toast("Report sent to Librarian moderation queue");
  }
  await addDoc(collection(db, "reports"), rep);
  toast("Report submitted to librarians");
}

$("#adminLookupBtn").onclick = async () => {
  const q = $("#adminIsbn").value;
  if (!q) return toast("Enter an ISBN or book title");
  toast("Fetching from Open Library...");
  try {
    const meta = await lookupBookMetadata(q);
    if (!meta) return toast("No match found.");
    const f = $("#bookForm").elements;
    f.title.value = meta.title;
    f.author.value = meta.author;
    f.genre.value = meta.genre;
    f.isbn.value = meta.isbn;
    f.publisher.value = meta.publisher;
    f.pages.value = meta.pages;
    f.coverUrl.value = meta.coverUrl;
    f.synopsis.value = meta.synopsis;
    toast("Catalogue fields populated from Open Library!");
  } catch { toast("Lookup error."); }
};

$("#gutenbergBtn").onclick = async () => {
  const q = $("#adminIsbn").value;
  if (!q) return toast("Enter a classic title or author to search Project Gutenberg");
  toast("Searching Project Gutenberg public domain archive...");
  try {
    const meta = await lookupGutenbergBook(q);
    if (!meta) return toast("No public domain match found.");
    const f = $("#bookForm").elements;
    f.title.value = meta.title;
    f.author.value = meta.author;
    f.genre.value = meta.genre;
    f.format.value = "E-Book";
    f.publisher.value = meta.publisher;
    f.coverUrl.value = meta.coverUrl;
    f.synopsis.value = meta.synopsis;
    f.digitalText.value = meta.digitalText;
    toast("Imported public domain e-book metadata!");
  } catch { toast("Gutenberg lookup failed."); }
};

$("#adminCoverFile").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    adminCoverDataUrl = await compressImageFile(file, 480, 0.78);
    toast("Cover photo attached!");
  } catch { toast("Invalid cover image."); }
});

$("#adminTextFile").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  $("#bookForm").elements.digitalText.value = clean(text, 25000);
  $("#adminFileStatus").textContent = `Loaded "${file.name}" (${Math.round(text.length / 1024)} KB)`;
  toast("E-Book text loaded into reader field!");
});

$("#bookForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const n = Math.max(1, Math.min(500, parseInt(f.get("copies"), 10) || 1));
  const bookObj = {
    isbn: clean(f.get("isbn"), 20),
    title: clean(f.get("title"), 120),
    author: clean(f.get("author"), 80),
    genre: clean(f.get("genre"), 40),
    format: clean(f.get("format"), 30),
    publisher: clean(f.get("publisher"), 80),
    pages: parseInt(f.get("pages"), 10) || null,
    language: clean(f.get("language"), 30) || "English",
    coverUrl: safeImgUrl(adminCoverDataUrl || f.get("coverUrl")),
    synopsis: clean(f.get("synopsis"), 600),
    digitalText: clean(f.get("digitalText"), 25000),
    copies: n,
    available: n,
    waitlist: [],
    avgRating: 0,
    reviewCount: 0,
    createdAt: serverTimestamp()
  };

  if (demoMode) {
    books.unshift({ id: "b" + Date.now(), ...bookObj });
    e.target.reset();
    adminCoverDataUrl = "";
    $("#adminFileStatus").textContent = "";
    renderAll();
    return toast("Book added to catalogue");
  }

  try {
    await addDoc(collection(db, "books"), bookObj);
    e.target.reset();
    adminCoverDataUrl = "";
    $("#adminFileStatus").textContent = "";
    toast("Book added to catalogue");
  } catch { toast("Only librarians can add books."); }
});

function renderAdmin() {
  const totalCopies = books.reduce((s, b) => s + (b.copies || 0), 0);
  const activeCount = demoMode ? loans.filter(l => l.status === "active").length : allActiveLoans.length;
  const completedSwaps = swaps.filter(s => s.status === "swapped").length;
  const openReports = reports.filter(r => r.status === "open");

  $("#adminStats").replaceChildren(
    statTile(String(totalCopies), "Total Catalogue Copies"),
    statTile(String(activeCount), "Active Digital/Print Loans"),
    statTile(String(completedSwaps), "Completed P2P Exchanges"),
    statTile(String(openReports.length), "Open Moderation Flags")
  );

  $("#reportQueue").replaceChildren(...(openReports.length
    ? openReports.map(r => {
        const item = el("div", "mini-item");
        const info = el("div");
        info.append(el("strong", "", `${r.targetTitle} (${r.targetType})`), el("div", "meta", `Reason: ${r.reason}`));
        const resBtn = el("button", "btn sm", "Resolve");
        resBtn.onclick = async () => {
          if (demoMode) { r.status = "resolved"; renderAdmin(); return; }
          await updateDoc(doc(db, "reports", r.id), { status: "resolved" });
        };
        item.append(info, resBtn);
        return item;
      })
    : [el("div", "empty", "No open disputes or flagged listings.")]));

  const loanList = demoMode ? loans.filter(l => l.status === "active") : allActiveLoans;
  $("#adminLoans").replaceChildren(...(loanList.length
    ? loanList.map(l => {
        const item = el("div", "mini-item");
        const info = el("div");
        info.append(el("strong", "", l.title), el("div", "meta", `Borrower: ${l.userName || l.uid} · ${daysLeft(l.dueAt)}d remaining`));
        item.append(info);
        return item;
      })
    : [el("div", "empty", "No active loans right now.")]));
}