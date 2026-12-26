(function () {
  "use strict";

  // Force rel="noopener noreferrer" on any link that carries target, so pasted
  // raw HTML with target="_blank" can't use window.opener for reverse tabnabbing.
  DOMPurify.addHook("afterSanitizeAttributes", function (node) {
    if (node.tagName === "A" && node.hasAttribute("target")) {
      node.setAttribute("rel", "noopener noreferrer");
    }
    // Raw HTML could otherwise float over the app's own controls. The paint
    // containment in styles.css backs this up, and covers class names too.
    if (node.style && node.style.position) node.style.removeProperty("position");
  });

  var FONT_GROUPS = {
    serif: ["Georgia", "Cambria", "Palatino Linotype", "Book Antiqua", "Times New Roman", "Garamond"],
    sans: ["Arial", "Helvetica", "Segoe UI", "Calibri", "Verdana", "Tahoma", "Trebuchet MS"],
    mono: ["Consolas", "Menlo", "Monaco", "Courier New", "Lucida Console", "Cascadia Code"]
  };

  var DEFAULTS = {
    headingFont: "Georgia", headingSize: 28,
    bodyFont: "Arial", bodySize: 16,
    monoFont: "Consolas", monoSize: 14,
    headingFg: "#111111", headingFgAuto: true,
    headingBg: "#ffffff", headingBgAuto: true,
    bodyFg: "#111111", bodyFgAuto: true,
    bodyBg: "#ffffff", bodyBgAuto: true,
    monoFg: "#111111", monoFgAuto: true,
    monoBg: "#f5f5f5", monoBgAuto: true
  };
  var SIZE_FIELDS = ["headingSize", "bodySize", "monoSize"];
  var COLOR_FIELDS = ["headingFg", "headingBg", "bodyFg", "bodyBg", "monoFg", "monoBg"];

  var STORAGE_KEY = "mdformatter.settings.v1";

  function populateSelect(sel, includeMono) {
    function addGroup(label, list) {
      var og = document.createElement("optgroup");
      og.label = label;
      list.forEach(function (f) {
        var opt = document.createElement("option");
        opt.value = f; opt.textContent = f;
        og.appendChild(opt);
      });
      sel.appendChild(og);
    }
    addGroup("Serif", FONT_GROUPS.serif);
    addGroup("Sans-serif", FONT_GROUPS.sans);
    addGroup("Monospace", FONT_GROUPS.mono);
    var custom = document.createElement("option");
    custom.value = "__custom__";
    custom.textContent = "Custom…";
    sel.appendChild(custom);
  }

  populateSelect(document.getElementById("headingFont"));
  populateSelect(document.getElementById("bodyFont"));
  populateSelect(document.getElementById("monoFont"));

  var els = {
    headingFont: document.getElementById("headingFont"),
    headingFontCustom: document.getElementById("headingFontCustom"),
    headingSize: document.getElementById("headingSize"),
    bodyFont: document.getElementById("bodyFont"),
    bodyFontCustom: document.getElementById("bodyFontCustom"),
    bodySize: document.getElementById("bodySize"),
    monoFont: document.getElementById("monoFont"),
    monoFontCustom: document.getElementById("monoFontCustom"),
    monoSize: document.getElementById("monoSize"),
    mdInput: document.getElementById("mdInput"),
    preview: document.getElementById("preview"),
    copyStatus: document.getElementById("copyStatus")
  };

  COLOR_FIELDS.forEach(function (name) {
    els[name] = document.getElementById(name);
    els[name + "Auto"] = document.getElementById(name + "Auto");
  });

  function loadSettings() {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (e) {}
    var s = Object.assign({}, DEFAULTS, saved);
    SIZE_FIELDS.forEach(function (name) { s[name] = clampSize(name, s[name]); });
    return s;
  }

  // Browsers don't enforce min and max on typed numbers, so apply them here.
  function clampSize(name, value) {
    var n = parseInt(value, 10);
    if (isNaN(n)) return DEFAULTS[name];
    return Math.max(+els[name].min, Math.min(+els[name].max, n));
  }

  function saveSettings(s) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }

  function knownFont(list, val) {
    return list.indexOf(val) !== -1;
  }

  function applySettingsToControls(s) {
    var all = FONT_GROUPS.serif.concat(FONT_GROUPS.sans, FONT_GROUPS.mono);

    function setFontControl(selectEl, customEl, val) {
      if (knownFont(all, val)) {
        selectEl.value = val;
        customEl.style.display = "none";
      } else {
        selectEl.value = "__custom__";
        customEl.style.display = "inline-block";
        customEl.value = val;
      }
    }
    setFontControl(els.headingFont, els.headingFontCustom, s.headingFont);
    setFontControl(els.bodyFont, els.bodyFontCustom, s.bodyFont);
    setFontControl(els.monoFont, els.monoFontCustom, s.monoFont);
    els.headingSize.value = s.headingSize;
    els.bodySize.value = s.bodySize;
    els.monoSize.value = s.monoSize;

    COLOR_FIELDS.forEach(function (name) {
      els[name].value = s[name];
      els[name + "Auto"].checked = !!s[name + "Auto"];
      els[name].disabled = !!s[name + "Auto"];
    });
  }

  function currentFontValue(selectEl, customEl) {
    if (selectEl.value === "__custom__") return customEl.value.trim() || DEFAULTS.bodyFont;
    return selectEl.value;
  }

  function readSettingsFromControls() {
    var s = {
      headingFont: currentFontValue(els.headingFont, els.headingFontCustom),
      headingSize: clampSize("headingSize", els.headingSize.value),
      bodyFont: currentFontValue(els.bodyFont, els.bodyFontCustom),
      bodySize: clampSize("bodySize", els.bodySize.value),
      monoFont: currentFontValue(els.monoFont, els.monoFontCustom),
      monoSize: clampSize("monoSize", els.monoSize.value)
    };
    COLOR_FIELDS.forEach(function (name) {
      s[name] = els[name].value;
      s[name + "Auto"] = els[name + "Auto"].checked;
    });
    return s;
  }

  function applySettingsToPreview(s) {
    var root = document.documentElement.style;
    root.setProperty("--heading-font", fontStack(s.headingFont));
    root.setProperty("--heading-size", s.headingSize + "px");
    root.setProperty("--body-font", fontStack(s.bodyFont));
    root.setProperty("--body-size", s.bodySize + "px");
    root.setProperty("--mono-font", fontStack(s.monoFont, true));
    root.setProperty("--mono-size", s.monoSize + "px");

    function setColorVar(cssVar, autoFlag, value) {
      if (autoFlag) root.removeProperty(cssVar);
      else root.setProperty(cssVar, value);
    }
    setColorVar("--heading-fg", s.headingFgAuto, s.headingFg);
    setColorVar("--heading-bg", s.headingBgAuto, s.headingBg);
    setColorVar("--body-fg", s.bodyFgAuto, s.bodyFg);
    setColorVar("--body-bg", s.bodyBgAuto, s.bodyBg);
    setColorVar("--mono-fg", s.monoFgAuto, s.monoFg);
    setColorVar("--mono-bg", s.monoBgAuto, s.monoBg);
  }

  // A CSS font-family value for a chosen font (or a typed comma-separated list),
  // ending in a generic family for devices that don't have it. Names are quoted
  // because ones like Source Sans 3 aren't valid CSS otherwise.
  var GENERIC_FONT = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+)$/i;
  function fontStack(value, isMono) {
    var names = value.split(",").map(function (n) {
      return n.replace(/["'\\]/g, "").trim();
    }).filter(Boolean);
    var fallback = isMono || knownFont(FONT_GROUPS.mono, names[0]) ? ["Menlo", "monospace"]
      : knownFont(FONT_GROUPS.serif, names[0]) ? ["serif"] : ["sans-serif"];
    fallback.forEach(function (n) { if (!knownFont(names, n)) names.push(n); });
    return names.map(function (n) { return GENERIC_FONT.test(n) ? n : '"' + n + '"'; }).join(", ");
  }

  var currentSettings = loadSettings();
  applySettingsToControls(currentSettings);
  applySettingsToPreview(currentSettings);

  function onControlsChanged() {
    currentSettings = readSettingsFromControls();
    applySettingsToPreview(currentSettings);
    saveSettings(currentSettings);
  }

  [els.headingFont, els.headingFontCustom, els.headingSize,
   els.bodyFont, els.bodyFontCustom, els.bodySize,
   els.monoFont, els.monoFontCustom, els.monoSize].forEach(function (el) {
    el.addEventListener("input", onControlsChanged);
    el.addEventListener("change", function () {
      var pairs = [[els.headingFont, els.headingFontCustom],
                   [els.bodyFont, els.bodyFontCustom],
                   [els.monoFont, els.monoFontCustom]];
      pairs.forEach(function (p) {
        p[1].style.display = (p[0].value === "__custom__") ? "inline-block" : "none";
      });
      onControlsChanged();
      // Show the size actually in use once typing is finished.
      SIZE_FIELDS.forEach(function (name) { els[name].value = currentSettings[name]; });
    });
  });

  COLOR_FIELDS.forEach(function (name) {
    var colorEl = els[name], autoEl = els[name + "Auto"];
    colorEl.addEventListener("input", function () {
      autoEl.checked = false;
      colorEl.disabled = false;
      onControlsChanged();
    });
    autoEl.addEventListener("change", function () {
      colorEl.disabled = autoEl.checked;
      onControlsChanged();
    });
  });

  document.getElementById("btnReset").addEventListener("click", function () {
    currentSettings = Object.assign({}, DEFAULTS);
    applySettingsToControls(currentSettings);
    applySettingsToPreview(currentSettings);
    saveSettings(currentSettings);
  });

  // ---- Settings modal ----
  var settingsModal = document.getElementById("settingsModal");
  function openSettings() { settingsModal.classList.add("open"); }
  function closeSettings() { settingsModal.classList.remove("open"); }
  document.getElementById("btnSettings").addEventListener("click", openSettings);
  document.getElementById("btnCloseSettings").addEventListener("click", closeSettings);
  settingsModal.addEventListener("click", function (e) {
    if (e.target === settingsModal) closeSettings();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && settingsModal.classList.contains("open")) closeSettings();
  });

  // Declared here (ahead of renderNow) so renderNow can check whether the
  // fullscreen preview is visible before paying to update its DOM too.
  var fullscreenModal = document.getElementById("fullscreenModal");

  // ---- Resizable columns ----
  var leftPane = document.getElementById("leftPane");
  var resizer = document.getElementById("paneResizer");
  var mainEl = document.querySelector("main");

  function applySplit(percent) {
    leftPane.style.flex = "0 0 " + percent + "%";
  }

  var dragging = false, startX = 0, startWidth = 0, containerWidth = 0;
  resizer.addEventListener("pointerdown", function (e) {
    dragging = true;
    resizer.classList.add("dragging");
    resizer.setPointerCapture(e.pointerId);
    startX = e.clientX;
    startWidth = leftPane.getBoundingClientRect().width;
    // Measured once per drag rather than per pointermove — mainEl's width doesn't
    // change while dragging, so re-measuring on every move just forces layout for nothing.
    containerWidth = mainEl.getBoundingClientRect().width - resizer.getBoundingClientRect().width;
  });
  resizer.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    var newWidth = startWidth + (e.clientX - startX);
    var minPx = containerWidth * 0.2;
    var maxPx = containerWidth * 0.8;
    newWidth = Math.max(minPx, Math.min(maxPx, newWidth));
    applySplit((newWidth / containerWidth) * 100);
  });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    resizer.classList.remove("dragging");
  }
  resizer.addEventListener("pointerup", endDrag);
  resizer.addEventListener("pointercancel", endDrag);

  // ---- Markdown rendering ----
  marked.setOptions({ gfm: true, breaks: false });

  var renderTimer = null;
  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(renderNow, 120);
  }
  var previewFullscreen = document.getElementById("previewFullscreen");
  var INPUT_KEY = "mdformatter.input.v1";
  var DEFAULT_TITLE = document.title;
  function renderNow() {
    var clean;
    try {
      var raw = marked.parse(els.mdInput.value || "");
      clean = DOMPurify.sanitize(raw, {
        ADD_ATTR: ["target"],
        FORBID_TAGS: ["style", "iframe", "object", "embed"]
      });
    } catch (e) {
      // Malformed/pathological input shouldn't leave the preview stuck on
      // stale content with no indication anything went wrong.
      clean = "<p><em>Could not render this Markdown.</em></p>";
    }
    els.preview.innerHTML = clean;
    if (codeTarget) hideCodeCopy();
    // Mirror the document's title in the browser tab; fall back to the app name.
    var h1 = els.preview.querySelector("h1");
    document.title = (h1 && h1.textContent.trim()) || DEFAULT_TITLE;
    // Skip touching the fullscreen copy's DOM while it's hidden — it's re-synced
    // in openFullscreen() instead, so this cost is only ever paid when it's visible.
    if (fullscreenModal.classList.contains("open")) previewFullscreen.innerHTML = clean;
    // sessionStorage keeps this window's own text across a reload, even if another
    // window has saved something since; localStorage is what a new window starts from.
    try { sessionStorage.setItem(INPUT_KEY, els.mdInput.value); } catch (e) {}
    try { localStorage.setItem(INPUT_KEY, els.mdInput.value); } catch (e) {}
  }
  els.mdInput.addEventListener("input", scheduleRender);

  var savedInput = null;
  try { savedInput = sessionStorage.getItem(INPUT_KEY); } catch (e) {}
  if (savedInput === null) {
    try { savedInput = localStorage.getItem(INPUT_KEY); } catch (e) {}
  }
  els.mdInput.value = savedInput || "";
  renderNow();

  // Replaces the whole input via insertText, which keeps the change on the
  // textarea's undo stack (Ctrl+Z), falling back to a plain assignment.
  function replaceInput(text) {
    els.mdInput.focus();
    els.mdInput.select();
    var ok = false;
    try { ok = document.execCommand("insertText", false, text); } catch (e) {}
    if (!ok || els.mdInput.value !== text) els.mdInput.value = text;
    renderNow();
    moveCursorToTop();
  }

  function moveCursorToTop() {
    els.mdInput.setSelectionRange(0, 0);
    els.mdInput.scrollTop = 0;
  }

  // A Ctrl+V that replaces everything is a new document, so start at the top
  // like the Paste button does. Pasting into existing text keeps the cursor.
  els.mdInput.addEventListener("paste", function () {
    var input = els.mdInput;
    if (input.selectionStart !== 0 || input.selectionEnd !== input.value.length) return;
    setTimeout(moveCursorToTop);
  });

  // ---- Load a .md file: drag & drop, or the Open button's file picker ----
  // Files are read in the browser with FileReader; nothing is uploaded.
  var MD_EXTENSIONS = /\.(md|markdown|mdown|mkd|mkdn|mdtext|txt|text)$/i;
  var MAX_DROP_BYTES = 5 * 1024 * 1024;

  function loadFile(file) {
    if (!MD_EXTENSIONS.test(file.name) && file.type.indexOf("text/") !== 0) {
      flashStatus("Not a Markdown file", true);
      return;
    }
    if (file.size > MAX_DROP_BYTES) {
      flashStatus("File too large (max 5 MB)", true);
      return;
    }

    var reader = new FileReader();
    reader.onload = function () {
      replaceInput(reader.result);
      flashStatus("Loaded " + file.name + " ✓");
    };
    reader.onerror = function () { flashStatus("Could not read file", true); };
    reader.readAsText(file);
  }

  var fileInput = document.getElementById("fileInput");
  document.getElementById("btnOpenFile").addEventListener("click", function () {
    fileInput.click();
  });
  fileInput.addEventListener("change", function () {
    if (fileInput.files && fileInput.files.length) loadFile(fileInput.files[0]);
    // Clear it so choosing the same file again still fires "change".
    fileInput.value = "";
  });

  // ---- Open a file handed over by the operating system ----
  // When the page is installed as an app (Chrome, Edge) and set as the default
  // for .md files, double-clicking one launches the app with the file queued
  // here. manifest.json's file_handlers is what registers the file types.
  if ("launchQueue" in window) {
    window.launchQueue.setConsumer(function (params) {
      if (!params.files || !params.files.length) return;
      params.files[0].getFile().then(loadFile, function () {
        flashStatus("Could not read file", true);
      });
    });
  }

  // ---- Paste the clipboard over the input ----
  // readText() needs a secure context and, in most browsers, the user's
  // permission; when it's unavailable or refused, point them at Ctrl+V.
  document.getElementById("btnPaste").addEventListener("click", function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      flashStatus("Paste unavailable, use Ctrl+V", true);
      return;
    }
    navigator.clipboard.readText().then(function (text) {
      if (!text) { flashStatus("Clipboard is empty", true); return; }
      replaceInput(text);
      flashStatus("Pasted ✓ (Ctrl+Z undoes)");
    }, function () {
      flashStatus("Couldn't read clipboard, use Ctrl+V", true);
    });
  });

  var dropZone = document.getElementById("leftPane");
  var dragDepth = 0;

  // Only files should trigger the drop UI; dragging a text selection inside the
  // textarea must keep its native move/copy behaviour.
  function hasFiles(e) {
    var types = e.dataTransfer && e.dataTransfer.types;
    if (!types) return false;
    return Array.prototype.indexOf.call(types, "Files") !== -1;
  }

  function setDragState(on) {
    dropZone.classList.toggle("drag-over", on);
  }

  dropZone.addEventListener("dragenter", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    setDragState(true);
  });
  dropZone.addEventListener("dragover", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  dropZone.addEventListener("dragleave", function (e) {
    if (!hasFiles(e)) return;
    // dragleave also fires when crossing between child elements, so only clear
    // the highlight once every matching dragenter has been balanced out.
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setDragState(false);
  });
  dropZone.addEventListener("drop", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    setDragState(false);

    var files = e.dataTransfer.files;
    if (files && files.length) loadFile(files[0]);
  });

  // Without this, dropping a file anywhere outside the drop zone makes the
  // browser navigate away from the app and lose the current input.
  window.addEventListener("dragover", function (e) {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener("drop", function (e) {
    if (hasFiles(e)) e.preventDefault();
  });

  // ---- Build a standalone, inline-styled HTML document from current preview ----
  // Bakes the current font/color settings into `root` and everything under it
  // as inline styles, which is what survives pasting into an email client.
  function applyInlineStyles(root) {
    var headingFont = fontStack(currentSettings.headingFont);
    var bodyFont = fontStack(currentSettings.bodyFont);
    var monoFont = fontStack(currentSettings.monoFont, true);

    // Styles for looks the document's own raw HTML may have set itself, perhaps
    // only in part (one side's border, say). Like a stylesheet would, this fills
    // in just the properties that are missing.
    function setDefaults(el, defaults) {
      Object.keys(defaults).forEach(function (prop) {
        if (!el.style[prop]) el.style[prop] = defaults[prop];
      });
    }
    function sides(prefix, suffix, value) {
      var out = {};
      ["Top", "Right", "Bottom", "Left"].forEach(function (s) { out[prefix + s + suffix] = value; });
      return out;
    }
    var CELL_DEFAULTS = Object.assign(
      sides("border", "Width", "1px"), sides("border", "Style", "solid"), sides("border", "Color", "#ccc"),
      { paddingTop: "6px", paddingRight: "10px", paddingBottom: "6px", paddingLeft: "10px" });
    var QUOTE_DEFAULTS = {
      marginTop: "0.6em", marginRight: "0px", marginBottom: "0.6em", marginLeft: "0px",
      borderLeftWidth: "3px", borderLeftStyle: "solid", borderLeftColor: "#ccc", paddingLeft: "1em"
    };

    // Tables and quotes, matching styles.css. The header shade is translucent so
    // it stays readable where the destination uses light text on a dark page.
    function applyStructure(el, tag, hasOwnBg) {
      if (tag === "TABLE") {
        // Side margins are left alone so align="center" still works.
        setDefaults(el, { borderCollapse: "collapse", marginTop: "1em", marginBottom: "1em" });
      } else if (tag === "TD" || tag === "TH") {
        setDefaults(el, CELL_DEFAULTS);
        el.style.overflowWrap = "anywhere";
        if (tag === "TH" && !hasOwnBg) el.style.backgroundColor = "rgba(127, 127, 127, 0.1)";
      } else if (tag === "BLOCKQUOTE") {
        setDefaults(el, QUOTE_DEFAULTS);
      }
    }

    function applyInline(el) {
      var tag = el.tagName;
      if (/^H[1-6]$/.test(tag)) {
        var level = parseInt(tag.substring(1), 10);
        var ratios = [1, 1, .83, .70, .60, .53, .48];
        el.style.fontFamily = headingFont;
        el.style.fontSize = Math.round(currentSettings.headingSize * ratios[level]) + "px";
        el.style.fontWeight = "700";
        el.style.lineHeight = "1.25";
        el.style.margin = "1.2em 0 .5em";
        if (!currentSettings.headingFgAuto) el.style.color = currentSettings.headingFg;
        if (!currentSettings.headingBgAuto) el.style.backgroundColor = currentSettings.headingBg;
      } else if (tag === "CODE" || tag === "PRE") {
        el.style.fontFamily = monoFont;
        el.style.fontSize = currentSettings.monoSize + "px";
        if (!currentSettings.monoFgAuto) el.style.color = currentSettings.monoFg;
        // Code inside a PRE sits in the block's own box, so it gets none itself.
        var boxed = tag === "PRE" || !el.closest("pre");
        if (boxed) el.style.border = "1px solid #d0d0d0";
        if (boxed && !currentSettings.monoBgAuto) el.style.backgroundColor = currentSettings.monoBg;
        if (boxed && tag === "CODE") {
          el.style.padding = "0.15em 0.35em";
          el.style.borderRadius = "3px";
        }
        if (tag === "PRE") {
          el.style.padding = "12px 14px";
          el.style.borderRadius = "6px";
          el.style.overflowX = "auto";
          el.style.tabSize = "4";
        }
      } else if (!el.closest("h1, h2, h3, h4, h5, h6, pre, code")) {
        // Bold, links and so on inside a heading or code are skipped: they inherit its styles.
        var hasOwnBg = !!el.style.backgroundColor || el.hasAttribute("bgcolor");
        el.style.fontFamily = bodyFont;
        if (!/^(SUP|SUB|SMALL)$/.test(tag)) el.style.fontSize = currentSettings.bodySize + "px";
        if (!currentSettings.bodyFgAuto) el.style.color = currentSettings.bodyFg;
        if (!currentSettings.bodyBgAuto) el.style.backgroundColor = currentSettings.bodyBg;
        applyStructure(el, tag, hasOwnBg);
      }
      Array.prototype.forEach.call(el.children, applyInline);
    }
    Array.prototype.forEach.call(root.children, applyInline);

    root.style.fontFamily = bodyFont;
    root.style.fontSize = currentSettings.bodySize + "px";
    root.style.lineHeight = "1.55";
    if (!currentSettings.bodyFgAuto) root.style.color = currentSettings.bodyFg;
    if (!currentSettings.bodyBgAuto) root.style.backgroundColor = currentSettings.bodyBg;
    root.style.maxWidth = "720px";
  }

  function buildStandaloneHtml() {
    var clone = els.preview.cloneNode(true);
    applyInlineStyles(clone);

    var titleEl = els.preview.querySelector("h1");
    var title = titleEl ? titleEl.textContent.trim() : "Document";

    return {
      title: title,
      bodyHtml: clone.outerHTML,
      fullHtml:
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>" +
        escapeHtml(title) + "</title></head><body>" + clone.outerHTML + "</body></html>"
    };
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function flashStatus(msg, isError) {
    els.copyStatus.textContent = msg;
    els.copyStatus.classList.toggle("error", !!isError);
    setTimeout(function () {
      els.copyStatus.textContent = "";
      els.copyStatus.classList.remove("error");
    }, 2200);
  }

  function copyRich(html, plain, okMsg, onDone) {
    try {
      var item = new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" })
      });
      navigator.clipboard.write([item]).then(function () {
        flashStatus(okMsg);
        if (onDone) onDone(true);
      }, function () {
        fallbackCopyRich(html, okMsg, onDone);
      });
    } catch (e) {
      fallbackCopyRich(html, okMsg, onDone);
    }
  }
  document.getElementById("btnCopyRich").addEventListener("click", function () {
    copyRich(buildStandaloneHtml().bodyHtml, els.preview.innerText, "Copied rich text ✓");
  });

  function fallbackCopyRich(html, okMsg, onDone) {
    var container = document.createElement("div");
    container.contentEditable = true;
    container.style.position = "fixed";
    container.style.left = "-9999px";
    // execCommand copies computed colours too, so keep the dark theme's light
    // text from leaking into what gets pasted.
    container.style.color = "#222";
    container.style.backgroundColor = "#fff";
    container.innerHTML = html;
    document.body.appendChild(container);
    var range = document.createRange();
    range.selectNodeContents(container);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) {}
    flashStatus(ok ? okMsg : "Copy failed", !ok);
    sel.removeAllRanges();
    document.body.removeChild(container);
    if (onDone) onDone(ok);
  }

  function copyPlain(text, okMsg, onDone) {
    function finish(ok) {
      flashStatus(ok ? okMsg : "Copy failed", !ok);
      if (onDone) onDone(ok);
    }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      finish(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { finish(true); }, fallback);
    } else {
      fallback();
    }
  }

  // ---- Copy icons ----
  var COPY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>';
  var CHECK_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  Array.prototype.forEach.call(document.querySelectorAll('[data-icon="copy"]'), function (b) {
    b.innerHTML = COPY_ICON;
  });

  function showCopied(btn) {
    btn.innerHTML = CHECK_ICON;
    btn.classList.add("copied");
    clearTimeout(btn._copiedTimer);
    btn._copiedTimer = setTimeout(function () {
      btn.innerHTML = COPY_ICON;
      btn.classList.remove("copied");
    }, 1200);
  }

  var btnCopyMd = document.getElementById("btnCopyMd");
  btnCopyMd.addEventListener("click", function () {
    copyPlain(els.mdInput.value, "Copied Markdown ✓", function (ok) { if (ok) showCopied(btnCopyMd); });
  });
  document.getElementById("btnCopyUnformatted").addEventListener("click", function () {
    copyPlain(els.preview.innerText, "Copied unformatted text ✓");
  });

  // ---- Hover-to-copy for code and quotes in the preview ----
  // One floating button, positioned in viewport coordinates and clamped to the
  // visible part of the scrolling preview, so it stays on screen even when a
  // code line overflows horizontally or the block is partly scrolled away.
  // Over code it copies the code as plain text; elsewhere in a blockquote it
  // copies the quote's formatted contents without the quote itself.
  var codeCopyBtn = document.createElement("button");
  codeCopyBtn.type = "button";
  codeCopyBtn.className = "code-copy-btn";
  codeCopyBtn.innerHTML = COPY_ICON;
  document.body.appendChild(codeCopyBtn);
  var codeTarget = null;
  var CODE_BTN_SIZE = 24;

  function codeElFrom(node) {
    if (!node || node.nodeType !== 1) return null;
    var el = node.closest(".preview-content pre, .preview-content code");
    if (el && el.tagName === "CODE" && el.parentElement && el.parentElement.tagName === "PRE") {
      el = el.parentElement;
    }
    return el;
  }

  // Quotes separated only by a blank line render as separate blockquotes, so
  // treat a run of adjacent ones as a single quote. Nested quotes belong to
  // their outermost ancestor.
  function quoteGroup(bq) {
    var first = bq, group = [];
    while (first.previousElementSibling && first.previousElementSibling.tagName === "BLOCKQUOTE") {
      first = first.previousElementSibling;
    }
    for (var n = first; n && n.tagName === "BLOCKQUOTE"; n = n.nextElementSibling) group.push(n);
    return group;
  }

  // Returns the first blockquote of the quote under `node`, so that every part
  // of the same quote maps to the same hover target.
  function quoteElFrom(node) {
    if (!node || node.nodeType !== 1) return null;
    var bq = node.closest(".preview-content blockquote");
    if (!bq) return null;
    for (var outer; (outer = bq.parentElement.closest(".preview-content blockquote")); ) bq = outer;
    return quoteGroup(bq)[0];
  }

  function hideCodeCopy() {
    codeTarget = null;
    codeCopyBtn.classList.remove("visible");
  }

  function showCodeCopy(el) {
    var scroller = el.closest("#previewWrap, .fullscreen-body");
    if (!scroller) return;
    var sr = scroller.getBoundingClientRect();
    var visLeft = sr.left + scroller.clientLeft;
    var visTop = sr.top + scroller.clientTop;
    var visRight = visLeft + scroller.clientWidth;
    var visBottom = visTop + scroller.clientHeight;

    var isQuote = el.tagName === "BLOCKQUOTE";
    var isBlock = isQuote || el.tagName === "PRE";
    var r;
    if (isQuote) {
      var group = quoteGroup(el);
      var firstRect = el.getBoundingClientRect();
      r = { top: firstRect.top, right: firstRect.right, bottom: group[group.length - 1].getBoundingClientRect().bottom };
    } else {
      // Inline code can wrap across lines; anchor to its first line fragment.
      r = isBlock ? el.getBoundingClientRect() : (el.getClientRects()[0] || el.getBoundingClientRect());
    }
    var left, top;
    if (isBlock) {
      var inset = 6;
      left = Math.min(r.right, visRight) - CODE_BTN_SIZE - inset;
      top = Math.max(r.top, visTop) + inset;
      if (top + CODE_BTN_SIZE > Math.min(r.bottom, visBottom)) { hideCodeCopy(); return; }
    } else {
      // Sit on the top-right corner, overlapping the code slightly so the
      // pointer can move onto the button without leaving the code first.
      left = Math.min(r.right, visRight) - CODE_BTN_SIZE;
      top = Math.max(r.top - CODE_BTN_SIZE + 6, visTop);
    }
    left = Math.max(left, visLeft);

    var label = isQuote ? "Copy quote contents (without the quote formatting)" : "Copy code";
    codeCopyBtn.title = label;
    codeCopyBtn.setAttribute("aria-label", label);

    codeTarget = el;
    codeCopyBtn.style.left = left + "px";
    codeCopyBtn.style.top = top + "px";
    if (!codeCopyBtn.classList.contains("copied")) codeCopyBtn.innerHTML = COPY_ICON;
    codeCopyBtn.classList.add("visible");
  }

  // mousemove rather than mouseover so the button reappears after a scroll
  // without the pointer having to cross an element boundary first.
  document.addEventListener("mousemove", function (e) {
    if (e.target === codeCopyBtn || codeCopyBtn.contains(e.target)) return;
    var el = codeElFrom(e.target) || quoteElFrom(e.target);
    if (el) { if (el !== codeTarget) showCodeCopy(el); }
    else if (codeTarget) hideCodeCopy();
  });
  document.addEventListener("mouseout", function (e) {
    if (!e.relatedTarget) hideCodeCopy();
  });
  // Scrolling moves the code out from under a fixed-position button.
  document.addEventListener("scroll", function () { if (codeTarget) hideCodeCopy(); }, true);
  window.addEventListener("resize", hideCodeCopy);

  codeCopyBtn.addEventListener("click", function () {
    if (!codeTarget) return;
    if (codeTarget.tagName === "BLOCKQUOTE") {
      var group = quoteGroup(codeTarget);
      var holder = document.createElement("div");
      group.forEach(function (bq) {
        Array.prototype.forEach.call(bq.childNodes, function (n) { holder.appendChild(n.cloneNode(true)); });
      });
      applyInlineStyles(holder);
      var plain = group.map(function (bq) { return bq.innerText.trim(); }).join("\n\n");
      copyRich(holder.outerHTML, plain, "Copied quote ✓", function (ok) { if (ok) showCopied(codeCopyBtn); });
      return;
    }
    var text = codeTarget.textContent;
    if (codeTarget.tagName === "PRE") text = text.replace(/\n$/, "");
    copyPlain(text, "Copied code ✓", function (ok) { if (ok) showCopied(codeCopyBtn); });
  });

  // ---- Clean up Markdown pasted from a terminal ----
  var BLOCK_START = /^\s*(#|>|\||[-*+]\s|\d+[.)]\s|```|~~~|<|-{3,}\s*$|={3,}\s*$|\*{3,}\s*$|_{3,}\s*$)/;

  // Returns a function that, fed lines in order, says whether each one belongs to
  // a fenced code block (its fence lines included). A fence is closed only by a
  // bare one of the same character and at least the same length, so a block can
  // show other fences as its content.
  function fenceTracker() {
    var open = null;
    return function (l) {
      var m = l.match(/^\s*(`{3,}|~{3,})(.*)$/);
      if (open) {
        if (m && m[1][0] === open[0] && m[1].length >= open.length && !m[2].trim()) open = null;
        return true;
      }
      // Backticks after the opening ones make it inline code, not a fence.
      if (!m || (m[1][0] === "`" && m[2].indexOf("`") !== -1)) return false;
      open = m[1];
      return true;
    };
  }

  // Lines that end a paragraph, so nothing may be joined onto them: headings,
  // rules and setext underlines, table rows, and explicit backslash breaks.
  var NO_CONTINUE = /^\s*(#|\||-{3,}\s*$|={3,}\s*$|\*{3,}\s*$|_{3,}\s*$)|\\$/;

  // Collapses runs of spaces inside a line to one, keeping the indentation and
  // anything inside `inline code`.
  function collapseSpaces(l) {
    var indent = l.match(/^\s*/)[0];
    return indent + l.slice(indent.length).replace(/(`+)[\s\S]*?\1|[ \t]{2,}/g, function (m, ticks) {
      return ticks ? m : " ";
    });
  }

  // Puts text bar charts in fenced code. As plain text their lines would run
  // together into one paragraph and lose the fixed-width font they line up in.
  // Two lines are required so a lone redaction or progress bar is left alone,
  // and lines already in a table, list or quote are skipped.
  var BAR_CHART = /[█▓▒░▏▎▍▌▋▊▉]{2,}/;

  function isBarChartLine(l) {
    return BAR_CHART.test(l) && !BLOCK_START.test(l);
  }

  function fenceBarCharts(lines) {
    var out = [], inFence = fenceTracker();
    for (var i = 0; i < lines.length; i++) {
      if (inFence(lines[i])) { out.push(lines[i]); continue; }
      var end = i;
      while (end < lines.length && isBarChartLine(lines[end])) end++;
      if (end - i < 2) { out.push(lines[i]); continue; }

      var chart = lines.slice(i, end);
      var indent = Math.min.apply(null, chart.map(function (l) { return l.match(/^ */)[0].length; }));
      if (out.length && out[out.length - 1]) out.push("");
      out.push("```");
      chart.forEach(function (l) { out.push(l.slice(indent)); });
      out.push("```");
      if (end < lines.length && lines[end]) out.push("");
      i = end - 1;
    }
    return out;
  }

  function cleanTerminalText(src) {
    var lines = fenceBarCharts(src.replace(/\r\n?/g, "\n").split("\n").map(function (l) {
      // Terminals pad lines with trailing spaces, which Markdown reads as <br>.
      return l.replace(/^ +/, function (m) { return m.replace(/ /g, " "); })
              .replace(/[ \t ]+$/, "");
    }));

    function indentOf(l) { return l.match(/^ */)[0].length; }
    // Taken before shared indentation is removed: a line indented further than
    // the one above it is a stray break mid-paragraph, and is rejoined below.
    var origIndent = lines.map(indentOf);

    // Split into blocks at blank lines (blank lines inside fenced code don't
    // count), so each block's indentation can be judged on its own: terminal
    // output often mixes unindented lines (prompts, bullets) with indented ones.
    var blocks = [], cur = null, inFence = fenceTracker(), isCode = [];
    lines.forEach(function (l, i) {
      isCode[i] = inFence(l);
      if (!isCode[i] && !l) { cur = null; return; }
      if (!cur) blocks.push(cur = []);
      cur.push(i);
    });

    // Remove each block's shared indentation, except where a block continues a
    // list item above it (indented to the text of any item still open there, as a
    // second paragraph would be): it keeps its place, moving only as far as the
    // item did. In the first block the first line is left out of the minimum,
    // because a selection often starts after the terminal's indent, unless it is
    // a list item and the rest is indented to its text: that's a nested list.
    var LIST_ITEM = /^ *([-*+]|\d+[.)]) +/;
    var openCols = [], shift = 0; // openCols: text columns of the open items, outermost first
    function closeItems(indent) {
      while (openCols.length && openCols[openCols.length - 1] > indent) openCols.pop();
    }
    blocks.forEach(function (block, b) {
      var indents = block.map(function (i) { return origIndent[i]; });
      var indent = Math.min.apply(null, indents);
      if (b === 0 && block.length > 1) {
        var firstItem = lines[block[0]].match(LIST_ITEM);
        var restIndent = Math.min.apply(null, indents.slice(1));
        if (!firstItem || restIndent < firstItem[0].length) indent = restIndent;
      }
      closeItems(indent);
      if (!openCols.length) shift = indent;

      block.forEach(function (i) {
        var m = !isCode[i] && lines[i].match(LIST_ITEM);
        if (!m) return;
        closeItems(origIndent[i]);
        openCols.push(m[0].length);
      });

      if (shift > 0) block.forEach(function (i) { lines[i] = lines[i].slice(Math.min(shift, origIndent[i])); });
    });

    // Rejoin broken lines. A line counts as terminal-wrapped when its first word
    // wouldn't have fit on the line above within the widest line (a proxy for
    // terminal width), which only applies to terminal-width text; a line
    // indented further than the one above it is rejoined at any width. Joining
    // never changes the rendering, since Markdown reads a lone newline inside
    // a paragraph as a space. Fenced code is left alone — joining there could
    // merge genuinely separate lines of code.
    var width = 0;
    inFence = fenceTracker();
    lines.forEach(function (l) {
      if (!inFence(l)) width = Math.max(width, l.length);
    });
    var terminalWidth = width >= 40 && width <= 250;

    var out = [];
    inFence = fenceTracker();
    var prevLen = -1; // physical length of the previous prose line, or -1 if it can't be continued
    lines.forEach(function (l, i) {
      if (inFence(l) || !l) { out.push(l); prevLen = -1; return; }
      l = collapseSpaces(l);
      var body = l.trim();
      var firstWord = body.split(/\s+/)[0];
      var wrapped = terminalWidth && prevLen + 1 + firstWord.length > width;
      var strayBreak = origIndent[i] > origIndent[i - 1];
      if (prevLen >= 0 && !BLOCK_START.test(l) && (wrapped || strayBreak)) {
        out[out.length - 1] += " " + body;
      } else {
        out.push(l);
      }
      // Wrapped table rows can't be repaired by joining, so never continue one.
      prevLen = NO_CONTINUE.test(l) ? -1 : l.length;
    });
    // Drop blank lines at the start and whitespace at the end of the text.
    return out.join("\n").replace(/^\n+/, "").replace(/\s+$/, "");
  }

  document.getElementById("btnCleanup").addEventListener("click", function () {
    var before = els.mdInput.value;
    var after = cleanTerminalText(before);
    if (after === before) { flashStatus("Nothing to clean up"); return; }
    replaceInput(after);
    flashStatus("Cleaned up ✓ (Ctrl+Z undoes)");
  });

  document.getElementById("btnCopySource").addEventListener("click", function () {
    copyPlain(buildStandaloneHtml().fullHtml, "Copied HTML source ✓");
  });

  // Text size in the fullscreen preview, for screen sharing. Deliberately not
  // persisted: it resets to 100% every time the preview is opened.
  var FS_ZOOM_MIN = 50, FS_ZOOM_MAX = 300, FS_ZOOM_STEP = 10;
  var fsZoom = 100;
  var btnFsSmaller = document.getElementById("btnFsSmaller");
  var btnFsLarger = document.getElementById("btnFsLarger");
  var fsZoomLevel = document.getElementById("fsZoomLevel");
  function setFsZoom(pct) {
    fsZoom = Math.max(FS_ZOOM_MIN, Math.min(FS_ZOOM_MAX, pct));
    previewFullscreen.style.zoom = fsZoom === 100 ? "" : fsZoom / 100;
    fsZoomLevel.textContent = fsZoom + "%";
    btnFsSmaller.disabled = fsZoom <= FS_ZOOM_MIN;
    btnFsLarger.disabled = fsZoom >= FS_ZOOM_MAX;
  }
  btnFsSmaller.addEventListener("click", function () { setFsZoom(fsZoom - FS_ZOOM_STEP); });
  btnFsLarger.addEventListener("click", function () { setFsZoom(fsZoom + FS_ZOOM_STEP); });

  function openFullscreen() {
    previewFullscreen.innerHTML = els.preview.innerHTML;
    setFsZoom(100);
    fullscreenModal.classList.add("open");
  }
  function closeFullscreen() { fullscreenModal.classList.remove("open"); }
  document.getElementById("btnFullscreen").addEventListener("click", openFullscreen);
  document.getElementById("btnCloseFullscreen").addEventListener("click", closeFullscreen);
  fullscreenModal.addEventListener("click", function (e) {
    if (e.target === fullscreenModal) closeFullscreen();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && fullscreenModal.classList.contains("open")) closeFullscreen();
  });

  function downloadBlob(blob, title, ext) {
    var safeName = (title || "document").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "document";
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = safeName + ext;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  document.getElementById("btnDownload").addEventListener("click", function () {
    var built = buildStandaloneHtml();
    downloadBlob(new Blob([built.fullHtml], { type: "text/html" }), built.title, ".html");
  });

  document.getElementById("btnDownloadWord").addEventListener("click", function () {
    var titleEl = els.preview.querySelector("h1");
    var title = titleEl ? titleEl.textContent.trim() : "Document";
    downloadBlob(buildDocx(els.preview, currentSettings, title), title, ".docx");
  });

})();
