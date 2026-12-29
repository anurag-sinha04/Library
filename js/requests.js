// Several readers can request one book; the owner compares profiles and picks one.
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, arrayUnion, arrayRemove, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { el, toast, clean } from "./utils.js";
import { showReviewer } from "./reviews.js";

export const CONDITIONS = ["Brand New", "Like New", "Good", "Well Read", "Damaged"];
export const button = (label, fn, cls = "btn alt sm") => { const b = el("button", cls, label); b.type = "button"; b.onclick = fn; return b; };
export function popup(title, body) {
  const d = el("dialog", "edit-dlg");
  d.onclose = () => d.remove();
  d.append(el("h3", "", title), body, button("Close", () => d.close()));
  document.body.append(d);
  d.showModal();
  return d;
}

export function askToBorrow(db, user, name, s) {
  const f = el("form", "f");
  const add = (label, input) => { const w = el("label", "", label); w.append(input); f.append(w); return input; };
  let book, cond;
  if ((s.listingType || "Swap") === "Swap") {
    book = add("Book you offer in return", el("input")); book.required = true; book.maxLength = 120;
    cond = add("Its condition", el("select")); CONDITIONS.forEach(c => cond.append(new Option(c, c))); cond.value = "Good";
  }
  const msg = add("Message to the owner", el("input")); msg.maxLength = 200;
  f.append(el("button", "btn sm", "Send request"));
  const d = popup(`Request “${s.title}”`, f);
  f.onsubmit = async e => {
    e.preventDefault();
    try {
      await setDoc(doc(db, "exchanges", s.id, "requests", user.uid), {
        uid: user.uid, name: clean(name, 60), offer: clean(book?.value, 120), offerCondition: cond?.value || "",
        message: clean(msg.value, 200), createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, "exchanges", s.id), { requesterIds: arrayUnion(user.uid) });
      d.close(); toast("Request sent");
    } catch { toast("Could not send. The book may no longer be open."); }
  };
}

export async function withdraw(db, uid, s) {
  await updateDoc(doc(db, "exchanges", s.id), { requesterIds: arrayRemove(uid) });
  await deleteDoc(doc(db, "exchanges", s.id, "requests", uid));
}

export async function showRequests(db, s, accept, opened) {
  const list = el("div", "stack", "Loading..."), err = el("div", "err");
  const d = popup(`Requests for “${s.title}”`, list);
  list.before(err);
  try {
    const snap = await getDocs(collection(db, "exchanges", s.id, "requests"));
    const rows = await Promise.all(snap.docs.filter(x => (s.requesterIds || []).includes(x.id)).map(async x => {
      const r = x.data(), p = (await getDoc(doc(db, "users", x.id))).data() || {};
      const item = el("div", "mini-item"), info = el("div", "owner-info"), act = el("div", "row-gap");
      info.append(el("strong", "", `${p.name || r.name} ${p.handle || ""}`),
        el("div", "meta", p.ratingCount ? `Rating ${p.trustScore} from ${p.ratingCount} ratings` : "No ratings yet"),
        el("div", "meta", `${p.exchangesCompleted || 0} exchanges done${p.city ? `, ${p.city}` : ""}`));
      if (r.offer) info.append(el("div", "", `Offers: ${r.offer} (${r.offerCondition})`));
      if (r.message) info.append(el("div", "", r.message));
      act.append(button("Book reviews", () => showReviewer(db, x.id, p.name || r.name)),
        button("Accept", async e => {
          const b = e.currentTarget; b.disabled = true; b.textContent = "Accepting..."; err.textContent = "";
          try { await accept(s, { uid: x.id, name: r.name }); d.close(); opened(s.id); }
          catch (ex) {
            console.error(ex); b.disabled = false; b.textContent = "Accept";
            err.textContent = ex.code === "permission-denied"
              ? "Firebase blocked this. Publish the new firestore.rules, then try again."
              : `Could not accept: ${ex.code || ex.message}`;
          }
        }, "btn sm"),
        button("Decline", async () => { try { await withdraw(db, x.id, s); item.remove(); } catch { toast("Could not decline."); } }));
      item.append(info, act);
      return item;
    }));
    list.replaceChildren(...(rows.length ? rows : [el("div", "empty", "No requests left.")]));
  } catch { list.textContent = "Could not load requests. Publish the new rules."; }
}