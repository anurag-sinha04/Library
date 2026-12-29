// Secure handover code: only the owner can read it; Firestore rules compare what the receiver types.
import { doc, getDoc, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { el, toast } from "./utils.js";
import { CONDITIONS } from "./requests.js";
import { during } from "./busy.js";
const WORDS = { Swap: "Swap", Lend: "Lending", "Give Away": "Give away" };
export async function newCode(db, id) {
  const n = crypto.getRandomValues(new Uint32Array(1))[0];
  const code = String(100000 + (n % 900000));
  await setDoc(doc(db, "exchanges", id, "private", "otp"), { code });
  return code;
}
export function renderHandoff(box, db, s, isOwner, confirm) {
  const kind = WORDS[s.listingType] || "Swap";
  box.replaceChildren(); box.hidden = !["accepted", "Lent", "Returning", "Exchanged", "Returned"].includes(s.status);
  if (s.status === "accepted" && isOwner) {
    const title = el("strong", "", `${kind} code: ...`);
    box.append(title, el("div", "meta", "Tell this code to the other person only when you hand over the book."));
    (async () => {
      const snap = await getDoc(doc(db, "exchanges", s.id, "private", "otp"));
      title.textContent = `${kind} code: ${snap.exists() ? snap.data().code : await newCode(db, s.id)}`;
    })().catch(() => { title.textContent = "Could not load the code. Publish the new rules."; });
  } else if (s.status === "accepted") {
    const f = el("form", "inline-form row-gap"), inp = el("input");
    inp.placeholder = "6-digit code"; inp.inputMode = "numeric"; inp.maxLength = 6; inp.required = true;
    const go = el("button", "btn sm", `Confirm ${kind.toLowerCase()}`), err = el("div", "err");
    f.append(inp, go);
    f.onsubmit = e => {
      e.preventDefault();
      const code = inp.value.trim();
      if (!/^\d{6}$/.test(code)) { err.textContent = "Enter all 6 digits."; return; }
      err.textContent = "";
      during(go, () => confirm(code)).catch(ex => {
        console.error(ex);
        err.textContent = ex.code === "permission-denied" ? "Wrong code. Check it with the owner and try again." : "Could not check the code. Check your connection.";
        inp.select();
      });
    };
    box.append(el("strong", "", "Enter the owner's code after you receive the book"), f, err);
  } else if ((s.status === "Lent" && !isOwner) || (["Lent", "Returning"].includes(s.status) && isOwner)) {
    const f = el("form", "inline-form row-gap"), sel = el("select");
    CONDITIONS.forEach(c => sel.append(new Option(c, c)));
    sel.value = s.returnCondition || s.condition || "Good";
    f.append(sel, el("button", "btn sm", isOwner ? "I have the book back" : "I am returning it"));
    f.onsubmit = e => {
      e.preventDefault();
      const patch = isOwner ? { status: "Returned", condition: sel.value } : { status: "Returning", returnCondition: sel.value };
      during(e.submitter, () => updateDoc(doc(db, "exchanges", s.id), patch)).then(() => { toast("Saved"); box.closest("dialog")?.close(); }, () => toast("Could not update."));
    };
    box.append(el("strong", "", isOwner && s.returnCondition ? `Borrower reports: ${s.returnCondition}. Check the book.` : "Condition of the returned book"), f);
  } else box.textContent = `${kind}: ${s.status}`;
}