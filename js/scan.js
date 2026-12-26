// Finds a real scanned edition (page images / PDF) of a public-domain book on the Internet Archive.
const memo = new Map();
export function findScan(book) {
  if (book.scanId) return Promise.resolve(book.scanId);
  if (!memo.has(book.id)) memo.set(book.id, lookup(book).catch(() => { memo.delete(book.id); return ""; }));
  return memo.get(book.id);
}
async function lookup(book) {
  const tidy = s => String(s || "").replace(/["\\():]/g, " ").trim();
  const title = tidy(String(book.title).split(/[;:]/)[0]);
  const a = String(book.author || "");
  const last = tidy(a.includes(",") ? a.split(",")[0] : a.split(" ").pop());
  const q = `title:("${title}") AND creator:(${last}) AND mediatype:texts AND format:("Text PDF") AND NOT collection:(gutenberg OR inlibrary OR printdisabled)`;
  const r = await fetch(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&sort[]=downloads+desc&rows=1&output=json`, { signal: AbortSignal.timeout(12000) });
  return (await r.json()).response?.docs?.[0]?.identifier || "";
}
export function progress(label) {
  const box = document.createElement("div"), text = document.createElement("div"),
    track = document.createElement("div"), fill = document.createElement("div");
  box.style.cssText = "position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:99;width:min(320px,88vw);padding:12px 14px;border-radius:14px;background:#0f172a;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.3);font-size:.9rem";
  track.style.cssText = "height:7px;margin-top:8px;border-radius:9px;overflow:hidden;background:#334155";
  fill.style.cssText = "height:100%;width:35%;border-radius:9px;background:linear-gradient(90deg,#14b8a6,#38bdf8,#a78bfa)";
  text.textContent = label;
  track.append(fill); box.append(text, track);
  (document.querySelector("dialog[open]") || document.body).append(box);
  const spin = fill.animate([{ transform: "translateX(-100%)" }, { transform: "translateX(290%)" }], { duration: 1100, iterations: Infinity });
  return {
    set(pct) { spin.cancel(); fill.style.width = pct + "%"; text.textContent = `${label} ${pct}%`; },
    done() { box.remove(); }
  };
}
export function fullScreenButton(dialog, content) {
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "btn alt sm"; btn.textContent = "Full screen";
  let big = false;
  btn.onclick = () => {
    big = !big;
    Object.assign(dialog.style, big ? { width: "100vw", maxWidth: "100vw", height: "100dvh", maxHeight: "100dvh", margin: "0" } : { width: "", maxWidth: "", height: "", maxHeight: "", margin: "" });
    Object.assign(content.style, big ? { height: "82dvh", maxHeight: "82dvh" } : { height: content.tagName === "IFRAME" ? "70vh" : "", maxHeight: "" });
    btn.textContent = big ? "Exit full screen" : "Full screen";
  };
  return btn;
}
export async function downloadOriginal(book) {
  const bar = progress("Finding original PDF");
  let url = "";
  try {
    const id = await findScan(book);
    if (!id) return false;
    const meta = await (await fetch(`https://archive.org/metadata/${id}`)).json();
    const file = meta.files?.find(f => f.format === "Text PDF" && f.private !== "true");
    if (!file) return false;
    url = `https://archive.org/download/${id}/${encodeURIComponent(file.name)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const total = Number(file.size) || 0, parts = [], reader = res.body.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      if (total) bar.set(Math.min(100, Math.round(got / total * 100)));
    }
    save(URL.createObjectURL(new Blob(parts, { type: "application/pdf" })), `${book.title}.pdf`);
    return true;
  } catch {
    if (!url) return false;
    save(url); // browser blocked the in-page download: open the PDF file itself
    return true;
  } finally { bar.done(); }
}
function save(href, name) {
  const a = document.createElement("a");
  a.href = href;
  if (name) a.download = name.replace(/[\\/:*?"<>|]/g, "");
  document.body.append(a); a.click(); a.remove();
}
export function showScan(book, id) {
  const d = document.createElement("dialog");
  d.className = "reader-dlg";
  const button = (label, fn) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn alt sm"; b.textContent = label; b.onclick = fn;
    return b;
  };
  const title = document.createElement("h3"); title.textContent = book.title;
  const frame = document.createElement("iframe");
  frame.title = book.title; frame.allowFullscreen = true;
  frame.style.cssText = "width:100%;height:70vh;border:0;margin-top:.6rem";
  const bar = document.createElement("div"); bar.className = "row-gap";
  bar.append(button("Close", () => d.close()), button("Download PDF", () => downloadOriginal(book)));
  d.append(bar, title, frame);
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
  const loading = progress("Loading pages...");
  frame.onload = () => loading.done();
  setTimeout(() => loading.done(), 15000);
  frame.src = `https://archive.org/embed/${encodeURIComponent(id)}`;
}