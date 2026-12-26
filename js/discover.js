// Search open books (Internet Archive) and open-access journal articles (DOAJ).
import { el, safeImgUrl } from "./utils.js";
import { showScan, downloadOriginal } from "./scan.js";
const memo = new Map();
const getJson = async url => (await fetch(url, { signal: AbortSignal.timeout(9000) })).json();
async function books(q) {
  const match = q ? `(title:("${q}") OR creator:("${q}") OR subject:("${q}"))` : "collection:(americana) AND language:(eng)";
  const query = `${match} AND mediatype:texts AND format:("Text PDF") AND NOT collection:(inlibrary OR printdisabled) AND NOT access-restricted-item:true`;
  const data = await getJson(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(query)}&fl[]=identifier&fl[]=title&fl[]=creator&sort[]=downloads+desc&rows=24&output=json`);
  return data.response.docs.filter(d => d.title).map(d => ({
    id: "ia-" + d.identifier, scanId: d.identifier, title: String(d.title), author: [d.creator].flat()[0] || "Unknown author",
    cover: `https://archive.org/services/img/${d.identifier}`
  }));
}
async function journals(q) {
  const data = await getJson(`https://doaj.org/api/search/articles/${encodeURIComponent(q || "science")}?pageSize=20`);
  return data.results.map(({ bibjson: b }) => ({
    title: b.title, author: `${b.author?.[0]?.name || ""} · ${b.journal?.title || ""} ${b.year || ""}`,
    url: b.link?.find(l => l.type === "fulltext")?.url
  })).filter(a => a.title && /^https?:/.test(a.url || ""));
}
function card(item) {
  const c = el("article", "card"), body = el("div", "body"), row = el("div", "row");
  if (item.cover) {
    const img = el("img");
    img.loading = "lazy"; img.decoding = "async"; img.alt = ""; img.src = safeImgUrl(item.cover);
    img.style.cssText = "height:180px;width:100%;object-fit:contain";
    img.onerror = () => img.remove();
    c.append(img);
  }
  const button = (label, fn) => { const b = el("button", "btn sm", label); b.type = "button"; b.onclick = fn; row.append(b); };
  if (item.url) button("Open article", () => window.open(item.url, "_blank", "noopener"));
  else { button("Read", () => showScan(item, item.scanId)); button("Download", () => downloadOriginal(item)); }
  body.append(el("h3", "", item.title), el("div", "meta", item.author), row);
  c.append(body);
  return c;
}
export function initDiscover(after, input) {
  const panel = el("section"), tabs = el("div", "chip-row"), note = el("div", "meta"), grid = el("div", "grid");
  let source = books, run = 0, timer;
  async function load() {
    const mine = ++run, q = input.value.replace(/["\\():]/g, " ").trim(), key = source.name + q;
    grid.replaceChildren(); note.textContent = "Searching...";
    try {
      const list = memo.get(key) || await source(q);
      memo.set(key, list);
      if (mine !== run) return;
      grid.replaceChildren(...list.map(card));
      note.textContent = list.length ? `${list.length} results` : "Nothing readable found.";
    } catch {
      if (mine === run) note.textContent = "This source did not respond. Pick the tab again to retry.";
    }
  }
  for (const [label, fn] of [["Books", books], ["Journals", journals]]) {
    const chip = el("button", "chip", label);
    chip.type = "button"; chip.onclick = () => { source = fn; load(); };
    tabs.append(chip);
  }
  panel.prepend(el("h2", "", "Discover more"), tabs);
  panel.append(note, grid);
  after.after(panel);
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(load, 500); });
  load();
}