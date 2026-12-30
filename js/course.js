// Top shelf: openly licensed PDFs from the Internet Archive, read inside the app, with recommendations.
import { $, el, safeImgUrl } from "./utils.js";
import { showScan, downloadOriginal } from "./scan.js";

const SUBJECTS = {
  Java: '"java programming"', Python: '"python programming"', "Data structures": '"data structures"',
  Chemistry: "chemistry", Physics: "physics", Biology: "biology", Mathematics: "mathematics",
  "Media studies": '"journalism" OR "mass communication"'
};
const KEY = "openshelf_interests", memo = new Map();
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
function like(subject, points) {
  const all = load(); all[subject] = (all[subject] || 0) + points;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
}
const favourites = () => Object.entries(load()).filter(([s]) => SUBJECTS[s]).sort((a, b) => b[1] - a[1]).map(([s]) => s);

async function find(subject) {
  if (memo.has(subject)) return memo.get(subject);
  const q = `title:(${SUBJECTS[subject]}) AND mediatype:texts AND language:(eng OR English) AND format:("Text PDF") AND licenseurl:http*creativecommons* AND NOT access-restricted-item:true AND NOT collection:(inlibrary OR printdisabled)`;
  const res = await fetch(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&fl[]=creator&sort[]=downloads+desc&rows=12&output=json`, { signal: AbortSignal.timeout(12000) });
  const list = (await res.json()).response.docs.map(d => ({
    id: "ia-" + d.identifier, scanId: d.identifier, subject, title: String(d.title), author: String([d.creator].flat()[0] || "Unknown author")
  }));
  memo.set(subject, list);
  return list;
}

function card(book) {
  const c = el("article", "card"), img = el("img"), body = el("div", "body"), row = el("div", "row");
  img.loading = "lazy"; img.alt = ""; img.src = safeImgUrl(`https://archive.org/services/img/${book.scanId}`);
  img.style.cssText = "height:170px;width:100%;object-fit:contain";
  const button = (label, cls, fn) => { const b = el("button", cls, label); b.type = "button"; b.onclick = fn; row.append(b); };
  button("Read", "btn sm", () => { like(book.subject, 3); showScan(book, book.scanId); recommend(); });
  button("Download", "btn alt sm", () => { like(book.subject, 2); return downloadOriginal(book); });
  body.append(el("h3", "", book.title), el("div", "meta", `${book.author} · ${book.subject}`), row);
  c.append(img, body);
  return c;
}

async function fill(grid, job) {
  const mine = grid.run = (grid.run || 0) + 1;
  grid.replaceChildren(el("div", "empty", "Loading books..."));
  try {
    const list = await job();
    if (mine !== grid.run) return;
    grid.replaceChildren(...(list.length ? list.map(card) : [el("div", "empty", "No open PDF found for this subject.")]));
  } catch { if (mine === grid.run) grid.replaceChildren(el("div", "empty", "Could not reach the book library. Choose the subject again.")); }
}

const box = el("section"), recTitle = el("h2"), recGrid = el("div", "grid compact"),
  chips = el("div", "chip-row"), grid = el("div", "grid compact");

function recommend() {
  const top = favourites().slice(0, 3);
  recTitle.textContent = top.length ? `Recommended for you: ${top.join(", ")}` : "Pick a subject to get recommendations";
  recGrid.hidden = !top.length;
  if (top.length) fill(recGrid, async () => (await Promise.all(top.map(find))).flatMap(l => l.slice(0, top.length === 1 ? 4 : 2)));
}
function choose(subject, chip) {
  chips.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === chip));
  fill(grid, () => find(subject));
}
for (const subject of Object.keys(SUBJECTS)) {
  const chip = el("button", "chip", subject);
  chip.type = "button";
  chip.onclick = () => { like(subject, 1); choose(subject, chip); recommend(); };
  chips.append(chip);
}
box.append(recTitle, recGrid, el("h2", "", "Course books"), chips, grid);
$("#quickFilterChips").closest("section").prepend(box);
const first = favourites()[0] || "Java";
choose(first, [...chips.children].find(c => c.textContent === first));
recommend();