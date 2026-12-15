// Built-in E-Reader, Picture-PDF Viewer, PDF Download, Audiobook TTS Player & AI Reading Companion
import { $, toast, analyzeChapterText, safeImgUrl } from "./utils.js";

const SIZES = ["sz-sm", "sz-md", "sz-lg", "sz-xl"];
let sizeIdx = 1;
let chapters = [];
let pageImages = [];
let chapterIdx = 0;
let currentBook = null;
let onProgressSave = null;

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

function renderChapter() {
  const page = $("#rdrText");
  const total = pageImages.length || chapters.length;

  if (pageImages.length) {
    const img = document.createElement("img");
    img.src = safeImgUrl(pageImages[chapterIdx]);
    img.alt = `${currentBook.title} — Page ${chapterIdx + 1}`;
    img.style.maxWidth = "100%";
    img.style.height = "auto";
    img.style.display = "block";
    img.style.margin = "0 auto";
    img.style.borderRadius = "8px";
    page.replaceChildren(img);
  } else {
    page.textContent = chapters[chapterIdx] || "";
  }

  page.scrollTop = 0;
  const pct = Math.round(((chapterIdx + 1) / total) * 100);
  const unit = pageImages.length ? "Page" : "Section";
  $("#rdrMeta").textContent = `by ${currentBook.author} · ${unit} ${chapterIdx + 1} of ${total}`;
  $("#rdrPageIndicator").textContent = `${unit} ${chapterIdx + 1} of ${total}`;
  $("#rdrProgressLabel").textContent = `${pct}% read`;
  $("#rdrPrev").disabled = chapterIdx === 0;
  $("#rdrNext").disabled = chapterIdx >= total - 1;
  $("#aiOutput").textContent = pageImages.length
    ? "Viewing an image-based PDF page."
    : "Click a button above or ask a question about this section.";
  if (onProgressSave) onProgressSave(currentBook.id, pct);
}

function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  $("#ttsPlay").textContent = "▶ Listen";
}

export function openReader(book, savedPct = 0, saveCallback = null) {
  stopSpeech();
  currentBook = book;
  onProgressSave = saveCallback;

  const cached = localStorage.getItem(`libroloop_offline_${book.id}`);
  const effectiveBook = cached ? { ...book, digitalText: cached } : book;
  pageImages = Array.isArray(effectiveBook.pageImages) ? effectiveBook.pageImages.filter(Boolean) : [];
  chapters = pageImages.length ? [] : splitIntoChapters(effectiveBook);

  const total = pageImages.length || chapters.length;
  chapterIdx = Math.min(
    total - 1,
    Math.max(0, Math.floor((savedPct / 100) * total))
  );

  $("#rdrTitle").textContent = book.title;
  renderChapter();
  $("#readerDlg").showModal();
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

  $("#rdrFontUp").onclick = () => {
    page.classList.remove(SIZES[sizeIdx]);
    sizeIdx = Math.min(SIZES.length - 1, sizeIdx + 1);
    page.classList.add(SIZES[sizeIdx]);
  };
  $("#rdrFontDown").onclick = () => {
    page.classList.remove(SIZES[sizeIdx]);
    sizeIdx = Math.max(0, sizeIdx - 1);
    page.classList.add(SIZES[sizeIdx]);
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
    const total = pageImages.length || chapters.length;
    if (chapterIdx < total - 1) { stopSpeech(); chapterIdx++; renderChapter(); }
  };
  $("#rdrBookmark").onclick = () => {
    if (!currentBook) return;
    localStorage.setItem(`libroloop_bm_${currentBook.id}`, String(chapterIdx));
    toast(`Bookmarked ${pageImages.length ? "Page" : "Section"} ${chapterIdx + 1}`);
  };
  $("#rdrOffline").onclick = () => {
    if (!currentBook) return;
    if (pageImages.length) return toast("Use Download PDF to save image PDFs.");
    localStorage.setItem(`libroloop_offline_${currentBook.id}`, chapters.join("\n"));
    toast("Saved for offline reading");
  };
  $("#rdrClose").onclick = () => {
    stopSpeech();
    $("#readerDlg").close();
  };

  $("#ttsPlay").onclick = () => {
    if (pageImages.length) return toast("Audio playback is available for text books.");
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
    if (pageImages.length) return;
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "summary");
  };
  $("#aiThemesBtn").onclick = () => {
    if (pageImages.length) return;
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "themes");
  };
  $("#aiAskForm").addEventListener("submit", e => {
    e.preventDefault();
    if (pageImages.length) return;
    const q = $("#aiQuestion").value.trim();
    if (!q) return;
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "qa", q);
    $("#aiQuestion").value = "";
  });
}