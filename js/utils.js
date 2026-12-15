// Shared helpers: safe DOM creation, image compression, Open Library & Gutenberg APIs, geo & NLP helpers
export const $ = s => document.querySelector(s);
export const el = (t, c, txt) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (txt != null) e.textContent = txt;
  return e;
};
export const toast = m => {
  const t = $("#toast");
  t.textContent = m;
  t.classList.add("on");
  setTimeout(() => t.classList.remove("on"), 3100);
};
export const clean = (v, n) => String(v || "").replace(/[<>]/g, "").trim().slice(0, n);

export function safeImgUrl(url) {
  const s = String(url || "").trim();
  if (s.startsWith("https://") || s.startsWith("data:image/")) return s;
  return "";
}

export const colors = ["#0f766e", "#7c3aed", "#b45309", "#be185d", "#1d4ed8", "#4d7c0f", "#c2410c", "#0e7490"];
export const colorFor = s => colors[[...String(s || "Book")].reduce((a, c) => a + c.charCodeAt(0), 0) % colors.length];

export const generateOtp = () => String(Math.floor(1000 + Math.random() * 9000));

export function daysLeft(isoDate) {
  if (!isoDate) return 14;
  return Math.ceil((new Date(isoDate).getTime() - Date.now()) / 86400000);
}

export function addDaysIso(days) {
  return new Date(Date.now() + days * 86400000).toISOString();
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some(v => typeof v !== "number" || Number.isNaN(v))) return null;
  const toRad = d => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

// Compress mobile camera or gallery images to lightweight JPEG data URLs (~50KB)
export function compressImageFile(file, maxDim = 720, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) return reject(new Error("Invalid image"));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Image decode error"));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("File read error"));
    reader.readAsDataURL(file);
  });
}

// Fetch book metadata + cover from Open Library API
export async function lookupBookMetadata(queryStr) {
  const q = clean(queryStr, 80);
  if (!q) return null;
  const digits = q.replace(/[^0-9Xx]/g, "");
  const isIsbn = digits.length === 10 || digits.length === 13;
  const url = isIsbn
    ? `https://openlibrary.org/search.json?isbn=${encodeURIComponent(digits)}&limit=1`
    : `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=1`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Lookup failed");
  const data = await res.json();
  const doc = data.docs?.[0];
  if (!doc) return null;
  const coverId = doc.cover_i;
  return {
    title: clean(doc.title, 120),
    author: clean(doc.author_name?.[0] || "Unknown Author", 80),
    genre: clean(doc.subject?.[0] || "General", 40),
    isbn: clean(digits || doc.isbn?.[0] || "", 20),
    publisher: clean(`${doc.publisher?.[0] || "Community Press"}, ${doc.first_publish_year || ""}`.replace(/,\s*$/, ""), 80),
    pages: doc.number_of_pages_median || 240,
    coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : "",
    synopsis: clean(
      typeof doc.first_sentence === "string"
        ? doc.first_sentence
        : Array.isArray(doc.first_sentence)
          ? doc.first_sentence[0]
          : `Published ${doc.first_publish_year || "N/A"}. Subjects: ${(doc.subject || []).slice(0, 4).join(", ")}.`,
      500
    )
  };
}

// Fetch open-domain book metadata from Project Gutenberg (Gutendex API)
export async function lookupGutenbergBook(queryStr) {
  const q = clean(queryStr, 80);
  if (!q) return null;
  const res = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error("Gutenberg lookup failed");
  const data = await res.json();
  const b = data.results?.[0];
  if (!b) return null;
  const author = b.authors?.[0]?.name || "Public Domain Author";
  const subjects = (b.subjects || []).slice(0, 4).join("; ");
  return {
    title: clean(b.title, 120),
    author: clean(author, 80),
    genre: clean((b.bookshelves?.[0] || b.subjects?.[0] || "Classic Literature").split("--")[0], 40),
    publisher: "Project Gutenberg (Public Domain)",
    coverUrl: safeImgUrl(b.formats?.["image/jpeg"] || ""),
    synopsis: clean(`Public domain edition (${b.download_count || 0} global downloads). Topics: ${subjects}`, 500),
    digitalText: `${b.title}\nBy ${author}\nSource: Project Gutenberg Public Domain Archive (ID #${b.id})\n\nOverview & Subjects:\n${subjects}\n\nChapter 1\nThis edition is preserved in the OpenShelf Digital Public Library for unrestricted community reading, accessibility playback, and study notes.`
  };
}

// Lightweight extractive NLP helper for the AI Reading Companion
export function analyzeChapterText(text, mode, question = "") {
  const sentences = String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 20);
  if (!sentences.length) return "No readable text available in this section yet.";

  if (mode === "summary") {
    const picked = [sentences[0], sentences[Math.floor(sentences.length / 2)], sentences[sentences.length - 1]]
      .filter((v, i, a) => v && a.indexOf(v) === i);
    return "Chapter Summary:\n• " + picked.join("\n• ");
  }

  if (mode === "themes") {
    const words = text.toLowerCase().match(/\b[a-z]{5,}\b/g) || [];
    const stop = new Set(["which", "their", "there", "about", "would", "could", "should", "these", "those", "where", "after", "before", "being", "through"]);
    const freq = {};
    for (const w of words) if (!stop.has(w)) freq[w] = (freq[w] || 0) + 1;
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
    return `Key Concepts & Focus Areas:\n• Core terms: ${top.join(", ") || "narrative & structure"}\n• Section length: ~${words.length} key terms across ${sentences.length} sentences.\n• Opening premise: "${sentences[0]}"`;
  }

  const qTerms = question.toLowerCase().match(/\b[a-z]{3,}\b/g) || [];
  const scored = sentences
    .map(s => ({
      s,
      score: qTerms.reduce((acc, t) => acc + (s.toLowerCase().includes(t) ? 1 : 0), 0)
    }))
    .sort((a, b) => b.score - a.score);

  if (scored[0]?.score > 0) {
    return `Based on this chapter:\n"${scored[0].s}"${scored[1]?.score > 0 ? `\n\nRelated context:\n"${scored[1].s}"` : ""}`;
  }
  return `I couldn't find an exact keyword match for "${question}" in this section, but the main idea here is:\n"${sentences[0]}"`;
}
// Google Maps link for a listing: exact pin if it has one, otherwise the typed meetup spot / area.
export function mapsUrl(p, directions = false) {
  const hasPin = typeof p.lat === "number" && typeof p.lng === "number";
  const q = hasPin ? `${p.lat},${p.lng}` : [p.safeSpot, p.city].filter(Boolean).join(", ");
  if (!q) return "";
  return directions
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export const PHONE_RE = /^\+?[0-9 ()-]{7,18}$/;