// All reviews written by one person, across books.
import { collectionGroup, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { el } from "./utils.js";
export async function showReviewer(db, uid, name) {
  const d = el("dialog", "wide-dlg"), list = el("div", "stack", "Loading..."), close = el("button", "btn alt sm", "Close");
  close.onclick = () => d.close(); d.onclose = () => d.remove();
  d.append(el("h3", "", `Reviews by ${name}`), list, close);
  document.body.append(d); d.showModal();
  try {
    const snap = await getDocs(query(collectionGroup(db, "reviews"), where("uid", "==", uid)));
    list.replaceChildren(...(snap.empty ? [el("div", "empty", "No reviews yet.")] : snap.docs.map(x => {
      const r = x.data();
      return el("div", "mini-item", `${r.bookTitle || "A book"} (${r.rating}/5): ${r.comment}`);
    })));
  } catch (err) {
    console.error(err); // Firestore prints a one-click link here if the index is missing
    list.textContent = "Could not load. Create the reviews index (link in the browser console).";
  }
}