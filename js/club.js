// Club hub: chat, announcements, polls, events (RSVP), resources and members.
import { collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, getDocs, query, orderBy, limitToLast, serverTimestamp, arrayRemove } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { el, toast, clean } from "./utils.js";
import { makeKey, seal, unseal, isSealed } from "./chatcrypto.js";

export function openClub(db, user, name, club) {
  const isOwner = club.createdBy === user.uid, path = ["clubs", club.id];
  const d = el("dialog", "club-dlg"), tabs = el("div", "club-nav"), view = el("div", "stack club-view"), form = el("form", "inline-form");
  let stop = null, chatKey = null, turn = 0;
  const button = (label, fn, cls = "btn alt sm") => { const b = el("button", cls, label); b.type = "button"; b.onclick = fn; return b; };
  const safe = p => Promise.resolve(p).catch(() => toast("Not allowed or offline."));
  setDoc(doc(db, ...path, "people", user.uid), { name: clean(name, 40) }).catch(() => {});

  const TABS = {
    Chat: { col: "chat", fields: ["Message"] },
    News: { col: "news", fields: ["Announcement"], ownerOnly: true },
    Polls: { col: "polls", fields: ["Question", "Options, separated by commas"] },
    Events: { col: "events", fields: ["Event name", "Date, time and place"] },
    Resources: { col: "resources", fields: ["Title", "https:// link"] },
    "Share a book": { col: "books", fields: ["Book title", "Author, condition, pickup place"] },
    Records: { col: "records" },
    Progress: { col: "progress", fields: ["Book you are reading", "Percent done, 0 to 100"] },
    Members: { col: "people" }
  };

  function show(label) {
    if (stop) stop();
    const t = TABS[label];
    view.textContent = "Loading..."; form.replaceChildren(); form.onsubmit = null;
    const mine = ++turn;
    if (label === "Chat" && !chatKey) return unlock(mine);
    const ref = collection(db, ...path, t.col);
    stop = onSnapshot(t.fields || label === "Records" ? query(ref, orderBy("createdAt"), limitToLast(100)) : ref, async snap => {
      const rows = await Promise.all(snap.docs.map(async s => {
        const data = s.data();
        if (label === "Chat" && isSealed(data.text)) data.text = await unseal(chatKey, data.text).catch(() => "Locked: sent with a different password");
        return [s.id, data];
      }));
      if (mine !== turn) return;
      view.replaceChildren(...(snap.empty ? [el("div", "empty", "Nothing here yet.")] : rows.map(([id, data]) => item(label, t, id, data))));
      if (label === "Chat") view.scrollTop = view.scrollHeight;
    }, () => { view.textContent = "Could not load. Join the club and publish the new rules."; });
    if (!t.fields || (t.ownerOnly && !isOwner)) return;
    const inputs = t.fields.map(f => { const i = el("input"); i.placeholder = f; i.required = true; i.maxLength = 300; return i; });
    form.append(...inputs, el("button", "btn sm", "Post"));
    form.onsubmit = async e => {
      e.preventDefault();
      const [text, extra = ""] = inputs.map(i => clean(i.value, 300));
      if (!text) return;
      const data = { text, extra, by: user.uid, name: clean(name, 40), createdAt: serverTimestamp() };
      if (label === "Polls") data.options = extra.split(",").map(x => x.trim()).filter(Boolean).slice(0, 6);
      if (label === "Events") data.options = ["Going", "Maybe", "Can't go"];
      if (label === "Polls" && data.options.length < 2) return toast("Add at least 2 options.");
      if (label === "Resources" && !extra.startsWith("https://")) return toast("Link must start with https://");
      if (data.options) data.votes = {};
      if (label === "Share a book") { data.holder = ""; data.holderName = ""; }
      if (label === "Progress") {
        const pct = Number(extra);
        if (!(pct >= 0 && pct <= 100)) return toast("Enter a number from 0 to 100.");
      }
      if (label === "Chat") data.text = await seal(chatKey, text);
      form.reset();
      await safe(label === "Progress" ? setDoc(doc(ref, user.uid), data) : addDoc(ref, data));
      if (label === "Share a book") await log(`shared "${text}"`);
    };
  }

  // Chat stays locked until the club password is typed.
  function unlock(mine) {
    stop = null;
    const box = el("form", "f"), input = el("input"), err = el("div", "err");
    input.type = "password"; input.placeholder = "Club chat password"; input.required = true; input.minLength = 8; input.autocomplete = "off";
    box.append(el("strong", "", "Messages are encrypted"),
      el("div", "meta", "Enter the password your club owner shared. The first encrypted message sets it, so the owner should send that one. A forgotten password cannot be recovered."),
      input, err, el("button", "btn sm", "Unlock chat"));
    box.onsubmit = async e => {
      e.preventDefault();
      err.textContent = "";
      try {
        const key = await makeKey(input.value, club.id);
        const snap = await getDocs(query(collection(db, ...path, "chat"), orderBy("createdAt"), limitToLast(20)));
        const sealed = snap.docs.map(s => s.data().text).filter(isSealed);
        if (sealed.length) {
          const ok = await Promise.any(sealed.map(x => unseal(key, x))).then(() => true, () => false);
          if (!ok) { err.textContent = "Wrong password."; return; }
        }
        if (mine !== turn) return;
        chatKey = key;
        show("Chat");
      } catch { err.textContent = "Could not open chat. Check your connection."; }
    };
    view.replaceChildren(box);
  }

  const log = text => safe(addDoc(collection(db, ...path, "records"), { text, by: user.uid, name: clean(name, 40), createdAt: serverTimestamp() }));

  function item(label, t, id, x) {
    const box = el("div", "mini-item"), main = el("div");
    if (label === "Members") {
      main.append(el("strong", "", x.name + (id === club.createdBy ? " (owner)" : "")));
      box.append(main);
      if (isOwner && id !== user.uid) box.append(button("Remove", async () => {
        await safe(updateDoc(doc(db, ...path), { members: arrayRemove(id) }));
        await safe(deleteDoc(doc(db, ...path, "people", id)));
      }, "btn warn sm"));
      return box;
    }
    main.append(el("div", "meta", x.name), el("strong", "", x.text));
    if (label === "Records") main.append(el("div", "meta", x.createdAt?.toDate().toLocaleString() || "Just now"));
    if (label === "Progress") {
      const track = el("div", "progress-track"), fill = el("div", "progress-fill");
      fill.style.width = Number(x.extra) + "%"; track.append(fill);
      main.append(el("div", "", x.extra + "% done"), track);
    }
    if (label === "Share a book") {
      main.append(el("div", "", x.extra), el("div", "meta", x.holder ? `Borrowed by ${x.holderName}` : "Available"));
      const move = async (holder, holderName, word) => {
        try {
          await updateDoc(doc(db, ...path, "books", id), { holder, holderName });
          await log(`${word} "${x.text}"`);
        } catch { toast("Could not update. Someone may have taken it."); }
      };
      if (!x.holder && x.by !== user.uid) main.append(button("Borrow", () => move(user.uid, clean(name, 40), "borrowed")));
      if (x.holder && (x.holder === user.uid || x.by === user.uid)) main.append(button("Mark returned", () => move("", "", "marked returned")));
    }
    if (label === "Events") main.append(el("div", "", x.extra));
    if (label === "Resources" && x.extra.startsWith("https://")) {
      const a = el("a", "", x.extra); a.href = x.extra; a.target = "_blank"; a.rel = "noopener"; a.style.display = "block"; main.append(a);
    }
    if (x.options) {
      const row = el("div", "row-gap"), votes = Object.values(x.votes || {});
      x.options.forEach((o, i) => row.append(button(`${o} · ${votes.filter(v => v === i).length}`,
        () => safe(updateDoc(doc(db, ...path, t.col, id), { [`votes.${user.uid}`]: i })),
        x.votes?.[user.uid] === i ? "btn sm" : "btn alt sm")));
      main.append(row);
    }
    box.append(main);
    if (label !== "Records" && (x.by === user.uid || isOwner)) box.append(button("Delete", () => safe(deleteDoc(doc(db, ...path, t.col, id))), "btn warn sm"));
    return box;
  }

  const GROUPS = { Talk: ["Chat", "News", "Polls"], Plan: ["Events", "Progress", "Resources"], Manage: ["Share a book", "Records", "Members"] };
  for (const [group, labels] of Object.entries(GROUPS)) {
    const row = el("div", "chip-row club-tabs");
    row.append(el("strong", "club-group", group), ...labels.map(label => {
      const chip = button(label, () => {
        tabs.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c === chip));
        show(label);
      }, label === "Chat" ? "chip active" : "chip");
      return chip;
    }));
    tabs.append(row);
  }
  const top = el("div", "row-gap");
  top.append(el("h3", "", club.name), button("Close", () => d.close()));
  if (!isOwner) top.append(button("Leave club", async () => {
    await safe(deleteDoc(doc(db, ...path, "people", user.uid)));
    await safe(updateDoc(doc(db, ...path), { members: arrayRemove(user.uid) }));
    d.close();
  }, "btn warn sm"));
  d.append(top, tabs, view, form);
  d.onclose = () => { turn++; chatKey = null; if (stop) stop(); d.remove(); };
  document.body.append(d);
  d.showModal();
  show("Chat");
}