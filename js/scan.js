// Finds a real scanned edition (page images / PDF) of a public-domain book on the Internet Archive.
const memo = new Map();
export function findScan(book) {
  if (!memo.has(book.id)) memo.set(book.id, lookup(book).catch(() => { memo.delete(book.id); return ""; }));
  return memo.get(book.id);
}
async function lookup(book) {
  const tidy = s => String(s || "").replace(/["\\():]/g, " ").trim();
  const title = tidy(String(book.title).split(/[;:]/)[0]);
  const a = String(book.author || "");
  const last = tidy(a.includes(",") ? a.split(",")[0] : a.split(" ").pop());
  const q = `title:("${title}") AND creator:(${last}) AND mediatype:texts AND format:("Text PDF") AND NOT collection:(gutenberg OR inlibrary OR printdisabled)`;
  const r = await fetch(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&sort[]=downloads+desc&rows=1&output=json`, { signal: AbortSignal.timeout(6000) });
  return (await r.json()).response?.docs?.[0]?.identifier || "";
}
export function showScan(book, id) {
  const d = document.createElement("dialog");
  d.className = "reader-dlg";
  const close = document.createElement("button");
  close.className = "btn alt sm"; close.textContent = "Close";
  close.onclick = () => d.close();
  const title = document.createElement("h3"); title.textContent = book.title;
  const frame = document.createElement("iframe");
  frame.src = `https://archive.org/embed/${encodeURIComponent(id)}`;
  frame.title = book.title; frame.allowFullscreen = true;
  frame.style.cssText = "width:100%;height:70vh;border:0;margin-top:.6rem";
  d.append(close, title, frame);
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}