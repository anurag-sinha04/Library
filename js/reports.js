// Community reports: everyone signed in sees the count and reasons, and gets one vote per item.
import { collection, doc, getDocs, setDoc, deleteDoc, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { el, toast, clean } from "./utils.js";
import { popup, button } from "./requests.js";

export function showReports(db, user, targetType, targetId, targetTitle) {
  const body = el("div", "stack", "Loading...");
  popup(`Reports for “${targetTitle}”`, body);
  const votes = collection(db, "flags", targetId, "votes");

  async function vote(reason, isNew) {
    try {
      await setDoc(doc(votes, user.uid), { reason, createdAt: serverTimestamp() });
      // Tell the admin once per person.
      if (isNew) await addDoc(collection(db, "reports"), { targetType, targetId, targetTitle, reason, reportedBy: user.uid, status: "open", createdAt: serverTimestamp() });
      toast("Report saved");
      await draw();
    } catch { toast("Could not save your report."); }
  }

  async function draw() {
    let snap;
    try { snap = await getDocs(votes); }
    catch { body.textContent = "Could not load reports. Publish the new firestore.rules."; return; }
    const counts = new Map();
    let mine = "";
    snap.forEach(d => {
      const { reason } = d.data();
      counts.set(reason, (counts.get(reason) || 0) + 1);
      if (d.id === user.uid) mine = reason;
    });
    const total = snap.size;
    const rows = [...counts].sort((a, b) => b[1] - a[1]).map(([reason, n]) => {
      const item = el("div", "mini-item"), info = el("div", "owner-info");
      info.append(el("strong", "", reason), el("div", "meta", `${n} ${n > 1 ? "people" : "person"}`));
      item.append(info, reason === mine ? el("span", "tag ok", "Your report") : button("I agree", () => vote(reason, !mine)));
      return item;
    });
    const form = el("form", "inline-form"), input = el("input");
    input.placeholder = "Another reason"; input.required = true; input.maxLength = 200;
    form.append(input, el("button", "btn sm", mine ? "Change my reason" : "Report"));
    form.onsubmit = e => {
      e.preventDefault();
      const reason = clean(input.value, 200);
      if (reason) return vote(reason, !mine);
    };
    const parts = [el("div", "meta", total ? `${total} report${total > 1 ? "s" : ""} so far` : "No reports yet."), ...rows, form];
    if (mine) parts.push(button("Withdraw my report", () => deleteDoc(doc(votes, user.uid)).then(draw, () => toast("Could not withdraw.")), "btn warn sm"));
    body.replaceChildren(...parts);
  }
  draw();
}