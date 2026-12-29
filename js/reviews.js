// All reviews written by one person, across books.
// Reads every review and filters here, so no Firestore index is needed.
import { collectionGroup, getDocs } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { el } from "./utils.js";
export async function showReviewer(db, uid, name) {
  const d = el("dialog", "edit-dlg"), list = el("div", "stack", "Loading..."), close = el("button", "btn alt sm", "Close");
  close.type = "button"; close.onclick = () => d.close(); d.onclose = () => d.remove();
  d.append(el("h3", "", `Reviews by ${name}`), list, close);
  document.body.append(d); d.showModal();
  try {
    const snap = await getDocs(collectionGroup(db, "reviews"));
    const mine = snap.docs.map(x => x.data()).filter(r => r.uid === uid)
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    if (!mine.length) return list.replaceChildren(el("div", "empty", `${name} hasn't written any book reviews yet.`));
    const average = (mine.reduce((sum, r) => sum + r.rating, 0) / mine.length).toFixed(1);
    list.replaceChildren(el("div", "meta", `${mine.length} review${mine.length > 1 ? "s" : ""}, average ${average} out of 5`),
      ...mine.map(r => {
        const item = el("div", "mini-item"), info = el("div", "owner-info");
        info.append(el("strong", "", r.bookTitle || "A book"),
          el("div", "", "★".repeat(r.rating) + "☆".repeat(5 - r.rating)),
          el("div", "", r.comment),
          el("div", "meta", r.createdAt?.toDate?.().toLocaleDateString() || ""));
        item.append(info);
        return item;
      }));
  } catch (err) {
    console.error(err);
    list.textContent = err.code === "permission-denied"
      ? "Reviews are blocked. Publish the new firestore.rules, then reopen this window."
      : "Could not load reviews. Check your connection and try again.";
  }
}