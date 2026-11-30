// Capture mode is off by default. Add ?capture=1 to the URL to load it.
if (new URLSearchParams(window.location.search).has("capture")) {
  document.body.classList.add("capture");
  import("./capture.js").then(({ startCapture }) => startCapture());
}
