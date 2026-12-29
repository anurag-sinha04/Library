// Stops double presses and shows a spinner while slow actions finish.
window.addEventListener("click", e => {
  const b = e.target.closest?.("button.btn, button.chip");
  if (!b || /^(rdr|tts)/.test(b.id)) return;
  if (b.dataset.lock) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  b.dataset.lock = "1";
  setTimeout(() => delete b.dataset.lock, 700);
}, true);

export async function during(b, task) {
  if (!b) return task();
  if (b.classList.contains("loading")) return;
  b.classList.add("loading"); b.disabled = true;
  try { return await task(); }
  finally { b.classList.remove("loading"); b.disabled = false; }
}