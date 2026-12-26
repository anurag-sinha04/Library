// Adds a maximize button to every popup.
function add(d) {
  if (d.tagName !== "DIALOG" || d.querySelector(".max-btn")) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "max-btn"; b.textContent = "⛶";
  b.title = "Maximize or restore"; b.setAttribute("aria-label", b.title);
  b.onclick = () => d.classList.toggle("max");
  d.prepend(b);
}
document.querySelectorAll("dialog").forEach(add);
new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(add))).observe(document.body, { childList: true });