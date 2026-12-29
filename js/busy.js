// Any click or form action that returns a promise: lock the button, show a progress bar, unlock when done.
import { el, toast } from "./utils.js";

const screen = el("div", "busy-screen");
screen.popover = "manual"; // top layer, so it also covers open popups
screen.setAttribute("role", "status");
screen.append(el("div", "busy-bar"), el("span", "busy-text", "Please wait..."));
document.body.append(screen);

let count = 0, showTimer = 0;
function start(b) {
  if (b) { b.dataset.busy = (+b.dataset.busy || 0) + 1; b.disabled = true; b.classList.add("loading"); }
  if (count++ === 0) showTimer = setTimeout(() => screen.showPopover?.(), 120); // no flash for instant actions
}
function end(b) {
  if (b && !(b.dataset.busy = +b.dataset.busy - 1 || "")) { delete b.dataset.busy; b.disabled = false; b.classList.remove("loading"); }
  if (--count === 0) { clearTimeout(showTimer); if (screen.matches(":popover-open")) screen.hidePopover(); }
}
function track(b, promise) {
  start(b);
  let open = true;
  const finish = () => { if (open) { open = false; clearTimeout(limit); end(b); } };
  const limit = setTimeout(() => { finish(); toast("This is taking too long. Check your connection."); }, 20000);
  promise.then(finish, err => { finish(); console.error(err); });
  return promise;
}
export function during(b, task) {
  if (b?.dataset.busy) return Promise.resolve();
  return track(b, Promise.resolve(task()));
}

const wrap = fn => typeof fn !== "function" ? fn : function (e) {
  const result = fn.call(this, e);
  if (result?.then) track(e.submitter || e.target.closest?.("button"), result);
  return result;
};
for (const name of ["onclick", "onsubmit"]) {
  const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
  Object.defineProperty(HTMLElement.prototype, name, { ...d, set(fn) { d.set.call(this, wrap(fn)); } });
}
const listen = HTMLFormElement.prototype.addEventListener;
HTMLFormElement.prototype.addEventListener = function (type, fn, options) {
  listen.call(this, type, type === "submit" ? wrap(fn) : fn, options);
};

window.addEventListener("click", e => {
  const b = e.target.closest?.("button.btn, button.chip");
  if (!b || /^(rdr|tts)/.test(b.id)) return;
  if (b.dataset.lock) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  b.dataset.lock = "1";
  setTimeout(() => delete b.dataset.lock, 500);
}, true);