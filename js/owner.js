// Owner's view of their own listings: grouped by next step, editable until accepted.
import { $, el, clean, toast } from "./utils.js";
import { during } from "./busy.js";

const GROUPS = [["Handover and returns", ["accepted", "Lent", "Returning"]],
  ["Listed", ["open", "requested"]], ["Closed", ["Exchanged", "Returned", "swapped"]]];
const button = (label, fn, cls = "btn alt sm") => { const b = el("button", cls, label); b.type = "button"; b.onclick = e => during(e.currentTarget, async () => fn(e)); return b; };

export function renderMine(box, list, h) {
  box.className = "stack";
  if (!list.length) return box.replaceChildren(el("div", "empty", "You haven't listed a book yet. Use “+ List book” in Exchange."));
  box.replaceChildren(...GROUPS.flatMap(([title, states]) => {
    const rows = list.filter(s => states.includes(s.status));
    return rows.length ? [el("h3", "", `${title} (${rows.length})`), ...rows.map(s => row(s, h))] : [];
  }));
}

function row(s, h) {
  const item = el("div", "mini-item"), info = el("div", "owner-info"), actions = el("div", "row-gap");
  info.append(el("strong", "", s.title), el("div", "meta", `${s.author}, ${s.listingType || "Swap"}, ${s.condition || "Good"}`),
    el("div", "meta", `Meet at: ${[s.safeSpot, s.city].filter(Boolean).join(", ") || "not added yet"}`));
  const waiting = (s.requesterIds || []).length;
  if (s.status === "open" && waiting) actions.append(button(`View requests (${waiting})`, () => h.requests(s), "btn sm"));
  if (s.status === "Returned") actions.append(button("List again", () => h.relist(s), "btn sm"));
  const closed = ["Exchanged", "Returned", "swapped"].includes(s.status);
  if (closed) {
    const when = s.completedAt?.toDate?.().toLocaleDateString();
    info.append(el("div", "meta", `${s.status === "Returned" ? "Returned by" : "Given to"} ${s.requestedByName || "reader"}${when ? `, ${when}` : ""}`));
    actions.append(el("span", "tag ok", "Closed"), button("View chat", () => h.chat(s)));
  } else if (["open", "requested"].includes(s.status)) {
    actions.append(button("Edit details", () => edit(s, h)), button("Delete", () => h.remove(s), "btn warn sm"));
  } else actions.append(button("Open handover", () => h.chat(s), "btn sm"));
  item.append(info, actions);
  return item;
}

function edit(s, h) {
  const d = el("dialog", "edit-dlg"), f = el("form", "f"), inputs = {};
  const field = (key, label, max, options) => {
    const wrap = el("label", "", label), input = el(options ? "select" : "input");
    if (options) options.forEach(o => input.append(new Option(o, o)));
    else input.maxLength = max;
    input.value = s[key] || (options ? options[0] : "");
    inputs[key] = input; wrap.append(input); f.append(wrap);
  };
  if (s.status === "open" && !(s.requesterIds || []).length) {
    field("title", "Title", 120); field("author", "Author", 80);
    field("listingType", "Type", 0, ["Swap", "Lend", "Give Away"]);
    inputs.title.required = inputs.author.required = true;
  }
  field("condition", "Condition", 0, ["Brand New", "Like New", "Good", "Well Read", "Damaged"]);
  field("city", "Area or city", 60); field("safeSpot", "Meetup spot or address", 80); field("note", "Note", 250);
  const unpin = el("input"); unpin.type = "checkbox";
  if (typeof s.lat === "number") {
    const wrap = el("label", "check-pill", "Remove the old map pin"); wrap.prepend(unpin); f.append(wrap);
  }
  const foot = el("div", "row-gap end");
  foot.append(button("Cancel", () => d.close()), el("button", "btn sm", "Save changes"));
  f.append(foot);
  f.onsubmit = e => { e.preventDefault(); during(e.submitter, async () => {
    const patch = {};
    for (const [key, input] of Object.entries(inputs)) patch[key] = clean(input.value, key === "note" ? 250 : 120);
    if (unpin.checked) Object.assign(patch, { lat: null, lng: null, gpsVerified: false });
    try { await h.save(s, patch); d.close(); toast("Changes saved"); }
    catch { toast("Could not save. The request may already be accepted."); }
  }); };
  d.onclose = () => d.remove();
  d.append(el("h3", "", "Edit listing"), f);
  document.body.append(d);
  d.showModal();
}

// "Browse" and "My listings" switch inside the Exchange tab.
export function initOwnerView() {
  const section = $("#exchange"), panel = el("div"), nav = el("div", "chip-row");
  panel.id = "myListings"; panel.hidden = true;
  const chips = ["Browse books", "My listings"].map((label, i) => button(label, () => {
    chips.forEach((c, j) => c.classList.toggle("active", i === j));
    [...section.children].forEach(n => { if (n !== nav && n !== panel && !n.querySelector("#newSwap")) n.hidden = i === 1; });
    panel.hidden = i === 0;
    window.dispatchEvent(new Event("resize"));
  }, i ? "chip" : "chip active"));
  nav.append(...chips);
  section.prepend(nav);
  section.append(panel);
}