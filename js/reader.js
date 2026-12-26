// Built-in E-Reader, Native PDF Renderer, PDF Download, Audiobook TTS & AI Reading Companion
import { $, toast, analyzeChapterText } from "./utils.js";
import { findScan, showScan, progress, fullScreenButton } from "./scan.js";

const SIZES = ["sz-sm", "sz-md", "sz-lg", "sz-xl"];
const PDF_SCALES = [1.0, 1.35, 1.7, 2.1];
let sizeIdx = 1;
let chapters = [];
let pdfDoc = null;
let pdfTotalPages = 0;
let chapterIdx = 0;
let currentBook = null;
let onProgressSave = null;
let pdfjsReady = null;

function loadPdfJs() {
  return pdfjsReady || (pdfjsReady = new Promise((res, rej) => {
    if (window.pdfjsLib) return res(window.pdfjsLib);
    const s = document.createElement("script");
    s.src = "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.min.js";
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
      res(window.pdfjsLib);
    };
    s.onerror = () => rej(new Error("pdf.js failed to load"));
    document.head.append(s);
  }));
}

function splitIntoChapters(book) {
  const raw = (book.digitalText || "").trim();
  const baseText =
    raw ||
    `${book.title} — by ${book.author}\n\n${book.synopsis || "Welcome to the OpenShelf Digital Reader."}\n\nChapter 1: Foundations & Core Ideas\nReading connects communities across time and place. Through public digital lending and peer-to-peer book sharing, every volume can inspire dozens of readers instead of sitting idle on a shelf.\n\nChapter 2: Exploring Deeper\nUse the controls above to adjust font size, switch between Paper, Sepia, and Night themes, enable dyslexia-friendly spacing, or press Listen to play this chapter as an audiobook using text-to-speech.`;
  const chunkSize = 1400;
  const parts = [];
  for (let i = 0; i < baseText.length; i += chunkSize) {
    parts.push(baseText.slice(i, i + chunkSize));
  }
  return parts.length ? parts : [baseText];
}

// Try the complete public-domain text from Project Gutenberg. Browsers may block this (CORS);
// in that case the bundled opening is used and the "Full book" link still works.
async function fetchGutenbergFull(id, textUrl = "") {
  const direct = [textUrl, ...(textUrl && textUrl.endsWith("_djvu.txt") ? [textUrl.replace("_djvu.txt", ".txt")] : []), ...(id ? [`https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`, `https://www.gutenberg.org/files/${id}/${id}-0.txt`] : [])].filter(Boolean);
  // Last resort: a public CORS relay, in case gutenberg.org blocks direct browser requests.
  const urls = [...direct, `https://api.allorigins.win/raw?url=${encodeURIComponent(direct[0])}`];
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      let t = await r.text();
      const a = t.search(/\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG[^\n]*\n/);
      if (a >= 0) t = t.slice(t.indexOf("\n", a) + 1);
      const z = t.search(/\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG/);
      if (z >= 0) t = t.slice(0, z);
      t = t.replace(/\r\n/g, "\n").trim();
      if (t.length > 5000) return t;
    } catch { /* blocked or offline: fall back */ }
  }
  return "";
}

async function renderChapter() {
  const page = $("#rdrText");
  const isPdf = Boolean(pdfDoc);
  const total = isPdf ? pdfTotalPages : chapters.length;

  if (isPdf) {
    const pdfPage = await pdfDoc.getPage(chapterIdx + 1);
    const viewport = pdfPage.getViewport({ scale: PDF_SCALES[sizeIdx] || 1.35 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    canvas.style.maxWidth = "100%";
    canvas.style.height = "auto";
    canvas.style.display = "block";
    canvas.style.margin = "0 auto";
    canvas.style.borderRadius = "8px";
    await pdfPage.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    page.replaceChildren(canvas);
  } else {
    page.textContent = chapters[chapterIdx] || "";
  }

  page.scrollTop = 0;
  const pct = Math.round(((chapterIdx + 1) / total) * 100);
  const unit = isPdf ? "Page" : "Section";
  $("#rdrMeta").textContent = `by ${currentBook.author} · ${unit} ${chapterIdx + 1} of ${total}`;
  $("#rdrPageIndicator").textContent = `${unit} ${chapterIdx + 1} of ${total}`;
  $("#rdrProgressLabel").textContent = `${pct}% read`;
  $("#rdrPrev").disabled = chapterIdx === 0;
  $("#rdrNext").disabled = chapterIdx >= total - 1;
  $("#aiOutput").textContent = isPdf
    ? "Viewing original PDF document."
    : "Click a button above or ask a question about this section.";
  if (onProgressSave) onProgressSave(currentBook.id, pct);
}

function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  $("#ttsPlay").textContent = "▶ Listen";
}

export async function openReader(book, savedPct = 0, saveCallback = null) {
  stopSpeech();
  if (!book.pdfUrl && !book.pdfDataUrl && !book.digitalTextOnly && (book.preinstalled || String(book.id).startsWith("starter-"))) {
    const bar = progress("Opening book...");
    const scan = await findScan(book);
    bar.done();
    if (scan) return showScan(book, scan);
    toast("No scan found, opening the text version.");
  }
  currentBook = book;
  onProgressSave = saveCallback;
  pdfDoc = null;
  pdfTotalPages = 0;

  $("#rdrTitle").textContent = book.title;
  const srcLink = $("#rdrSource");
  if (srcLink) { srcLink.hidden = !book.sourceUrl; if (book.sourceUrl) srcLink.href = book.sourceUrl; }
  $("#rdrText").textContent = "Loading...";
  $("#readerDlg").showModal();

  const rawPdf = window.__osResolvePdf ? await window.__osResolvePdf(book) : (book.pdfUrl || book.pdfDataUrl);
  if (rawPdf) {
    try {
      const lib = await loadPdfJs();
      pdfDoc = await lib.getDocument(rawPdf).promise;
      pdfTotalPages = pdfDoc.numPages;
      chapterIdx = Math.min(pdfTotalPages - 1, Math.max(0, Math.floor((savedPct / 100) * pdfTotalPages)));
      await renderChapter();
      return;
    } catch (err) {
      console.error(err);
      toast("Could not render PDF inline — use Download PDF.");
    }
  }

  const cached = localStorage.getItem(`libroloop_offline_${book.id}`);
  let effectiveBook = cached ? { ...book, digitalText: cached } : book;
  if (!cached && (book.gutenbergId || book.textUrl)) {
    const full = await fetchGutenbergFull(book.gutenbergId, book.textUrl);
    if (full) effectiveBook = { ...book, digitalText: full };
  }
  chapters = splitIntoChapters(effectiveBook);
  chapterIdx = Math.min(chapters.length - 1, Math.max(0, Math.floor((savedPct / 100) * chapters.length)));
  await renderChapter();
}

export function initReaderControls() {
  const page = $("#rdrText");
  page.classList.add(SIZES[sizeIdx]);

  const offlineBtn = $("#rdrOffline");
  if (offlineBtn && !$("#rdrDownload")) {
    const dlBtn = document.createElement("button");
    dlBtn.id = "rdrDownload";
    dlBtn.type = "button";
    dlBtn.className = "btn alt sm";
    dlBtn.textContent = "Download PDF";
    dlBtn.onclick = () => {
      if (currentBook && window.__osDownloadBook) window.__osDownloadBook(currentBook);
    };
    offlineBtn.after(dlBtn);
  }

  if (offlineBtn && !$("#rdrSource")) {
    const src = document.createElement("a");
    src.id = "rdrSource";
    src.className = "btn alt sm";
    src.target = "_blank";
    src.rel = "noopener";
    src.textContent = "Full book";
    src.hidden = true;
    ($("#rdrDownload") || offlineBtn).after(src);
  }

  $("#rdrFontUp").onclick = () => {
    page.classList.remove(SIZES[sizeIdx]);
    sizeIdx = Math.min(SIZES.length - 1, sizeIdx + 1);
    page.classList.add(SIZES[sizeIdx]);
    if (pdfDoc) renderChapter();
  };
  $("#rdrFontDown").onclick = () => {
    page.classList.remove(SIZES[sizeIdx]);
    sizeIdx = Math.max(0, sizeIdx - 1);
    page.classList.add(SIZES[sizeIdx]);
    if (pdfDoc) renderChapter();
  };
  $("#rdrDyslexia").onclick = () => {
    page.classList.toggle("dyslexic");
    toast(page.classList.contains("dyslexic") ? "Dyslexia-friendly spacing ON" : "Standard spacing");
  };
  $("#rdrTheme").onchange = e => {
    page.classList.remove("sepia", "night");
    if (e.target.value !== "paper") page.classList.add(e.target.value);
  };
  $("#rdrPrev").onclick = () => {
    if (chapterIdx > 0) { stopSpeech(); chapterIdx--; renderChapter(); }
  };
  $("#rdrNext").onclick = () => {
    const total = pdfDoc ? pdfTotalPages : chapters.length;
    if (chapterIdx < total - 1) { stopSpeech(); chapterIdx++; renderChapter(); }
  };
  $("#rdrBookmark").onclick = () => {
    if (!currentBook) return;
    localStorage.setItem(`libroloop_bm_${currentBook.id}`, String(chapterIdx));
    toast(`Bookmarked ${pdfDoc ? "Page" : "Section"} ${chapterIdx + 1}`);
  };
  $("#rdrOffline").onclick = () => {
    if (!currentBook) return;
    if (pdfDoc) return toast("Use Download PDF to save PDF files.");
    localStorage.setItem(`libroloop_offline_${currentBook.id}`, chapters.join("\n"));
    toast("Saved for offline reading");
  };
  $("#rdrClose").before(fullScreenButton($("#readerDlg"), page));
  $("#rdrClose").onclick = () => {
    stopSpeech();
    $("#readerDlg").close();
  };

  $("#ttsPlay").onclick = () => {
    if (pdfDoc) return toast("Audio playback is available for text books.");
    if (!("speechSynthesis" in window)) return toast("Text-to-speech not supported in this browser.");
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      $("#ttsPlay").textContent = "▶ Resume";
      return;
    }
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      $("#ttsPlay").textContent = "⏸ Pause";
      return;
    }
    const utter = new SpeechSynthesisUtterance(chapters[chapterIdx] || "");
    utter.rate = parseFloat($("#ttsRate").value) || 1;
    utter.onend = () => { $("#ttsPlay").textContent = "▶ Listen"; };
    window.speechSynthesis.speak(utter);
    $("#ttsPlay").textContent = "⏸ Pause";
  };
  $("#ttsStop").onclick = stopSpeech;

  $("#aiSumBtn").onclick = () => {
    if (pdfDoc) return;
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "summary");
  };
  $("#aiThemesBtn").onclick = () => {
    if (pdfDoc) return;
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "themes");
  };
  $("#aiAskForm").addEventListener("submit", e => {
    e.preventDefault();
    if (pdfDoc) return;
    const q = $("#aiQuestion").value.trim();
    if (!q) return;
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "qa", q);
    $("#aiQuestion").value = "";
  });
}