// Secure handover code: only the owner can read it; Firestore rules compare what the receiver types.
import { doc, getDoc, setDoc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { el, toast } from "./utils.js";
const WORDS = { Swap: "Swap", Lend: "Lending", "Give Away": "Give away" };
export async function newCode(db, id) {
  const n = crypto.getRandomValues(new Uint32Array(1))[0];
  const code = String(100000 + (n % 900000));
  await setDoc(doc(db, "exchanges", id, "private", "otp"), { code });
  return code;
}
export function renderHandoff(box, db, s, isOwner, confirm) {
  const kind = WORDS[s.listingType] || "Swap";
  box.replaceChildren(); box.hidden = !["accepted", "Lent", "Exchanged", "Returned"].includes(s.status);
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
    f.append(inp, el("button", "btn sm", `Confirm ${kind.toLowerCase()}`));
    f.onsubmit = e => { e.preventDefault(); confirm(inp.value.trim()); };
    box.append(el("strong", "", "Enter the owner's code after you receive the book"), f);
  } else if (s.status === "Lent" && isOwner) {
    const b = el("button", "btn sm", "Mark book returned"); b.type = "button";
    b.onclick = () => updateDoc(doc(db, "exchanges", s.id), { status: "Returned" }).then(() => { box.textContent = "Returned."; }, () => toast("Could not update."));
    box.append(el("strong", "", "Book is currently lent out."), b);
  } else box.textContent = `${kind}: ${s.status}`;
}