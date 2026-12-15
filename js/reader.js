// Built-in E-Reader, Audiobook TTS Player, Offline Cache & AI Reading Companion
import { $, toast, analyzeChapterText } from "./utils.js";

const SIZES = ["sz-sm", "sz-md", "sz-lg", "sz-xl"];
let sizeIdx = 1;
let chapters = [];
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
  page.textContent = chapters[chapterIdx] || "";
  page.scrollTop = 0;
  const pct = Math.round(((chapterIdx + 1) / chapters.length) * 100);
  $("#rdrMeta").textContent = `by ${currentBook.author} · Section ${chapterIdx + 1} of ${chapters.length}`;
  $("#rdrPageIndicator").textContent = `Section ${chapterIdx + 1} of ${chapters.length}`;
  $("#rdrProgressLabel").textContent = `${pct}% read`;
  $("#rdrPrev").disabled = chapterIdx === 0;
  $("#rdrNext").disabled = chapterIdx >= chapters.length - 1;
  $("#aiOutput").textContent = "Click a button above or ask a question about this section.";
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
  chapters = splitIntoChapters(effectiveBook);
  chapterIdx = Math.min(
    chapters.length - 1,
    Math.max(0, Math.floor((savedPct / 100) * chapters.length))
  );

  $("#rdrTitle").textContent = book.title;
  renderChapter();
  $("#readerDlg").showModal();
}

export function initReaderControls() {
  const page = $("#rdrText");
  page.classList.add(SIZES[sizeIdx]);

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
    if (chapterIdx < chapters.length - 1) { stopSpeech(); chapterIdx++; renderChapter(); }
  };
  $("#rdrBookmark").onclick = () => {
    if (!currentBook) return;
    localStorage.setItem(`libroloop_bm_${currentBook.id}`, String(chapterIdx));
    toast(`Bookmarked Section ${chapterIdx + 1}`);
  };
  $("#rdrOffline").onclick = () => {
    if (!currentBook) return;
    localStorage.setItem(`libroloop_offline_${currentBook.id}`, chapters.join("\n"));
    toast("Saved for offline reading");
  };
  $("#rdrClose").onclick = () => {
    stopSpeech();
    $("#readerDlg").close();
  };

  $("#ttsPlay").onclick = () => {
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
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "summary");
  };
  $("#aiThemesBtn").onclick = () => {
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "themes");
  };
  $("#aiAskForm").addEventListener("submit", e => {
    e.preventDefault();
    const q = $("#aiQuestion").value.trim();
    if (!q) return;
    $("#aiOutput").textContent = analyzeChapterText(chapters[chapterIdx], "qa", q);
    $("#aiQuestion").value = "";
  });
}