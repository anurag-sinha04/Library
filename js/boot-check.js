// If the app does not start, show exactly which file is missing or which error stopped it.
setTimeout(async function () {
  if (window.__osLoaded) return;
  var box = document.createElement("div");
  box.className = "setup";
  document.querySelector("main").prepend(box);
  if (location.protocol === "file:") {
    box.textContent = "Open the site through a local server (http://localhost:5500), not by double-clicking index.html.";
    return;
  }
  var files = ["app.js", "live.js", "utils.js", "map.js", "reader.js", "catalog.js", "firebase-config.js"];
  var bad = [];
  for (var i = 0; i < files.length; i++) {
    try {
      var r = await fetch("./js/" + files[i], { cache: "no-store" });
      if (!r.ok) bad.push(files[i] + " (HTTP " + r.status + ")");
    } catch (e) { bad.push(files[i] + " (cannot load)"); }
  }
  var reason = "";
  try { await import("./app.js"); } catch (e) { reason = e && e.message ? e.message : String(e); }
  box.textContent = "OpenShelf could not start. " +
    (bad.length ? "Missing or unreadable in the js folder: " + bad.join(", ") + ". " : "All js files were found. ") +
    (reason ? "Error: " + reason : "");
}, 2500);