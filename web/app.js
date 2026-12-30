"use strict";
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const state = { mode: store.get("mode", "plain"), tab: store.get("tab", "projects"), data: null, seq: 0, msg: null };

/* ---------- debug log: open the page with ?debug=1 (or store "debug" = 1) to see each request's time and any error ---------- */
(function () {
  let on = false;
  try { on = /[?&]debug=1\b/.test(location.search) || store.get("debug", "") === "1"; } catch (e) {}
  if (!on) return;
  const lines = [];
  let box = null;
  const log = (kind, text) => {
    lines.push(new Date().toLocaleTimeString() + " " + kind + " " + text);
    if (lines.length > 12) lines.shift();
    console.log("[planner]", kind, text);
    if (!box) { box = document.createElement("pre"); box.id = "debugLog"; document.body.append(box); }
    box.textContent = lines.join("\n");
  };
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opts) => {
    const t0 = performance.now(), name = String(url).split("?")[0] + (opts && opts.method ? " " + opts.method : "");
    try {
      const r = await realFetch(url, opts);
      const ms = Math.round(performance.now() - t0);
      log(ms > 1000 ? "SLOW" : "ok", name + " " + r.status + " " + ms + "ms");
      return r;
    } catch (e) {
      log("FAIL", name + " " + e.message + " after " + Math.round(performance.now() - t0) + "ms");
      throw e;
    }
  };
  window.addEventListener("error", e => log("ERROR", e.message + " (" + (e.filename || "").split("/").pop() + ":" + e.lineno + ")"));
  window.addEventListener("unhandledrejection", e => log("REJECTED", String(e.reason && e.reason.message || e.reason)));
  log("debug", "on; turn off with localStorage.removeItem('debug') and leave ?debug=1 off the address");
})();

/* ---------- login: with a password set (--set-password), a request without a session gets 401 {login}: go and log in.
   (Unsaved text is kept as a draft in this browser, so it comes back after logging in.) ---------- */
(function () {
  const before = window.fetch.bind(window);
  window.fetch = async (url, opts) => {
    const r = await before(url, opts);
    if (r.status === 401 && /(^|\/)api\//.test(String(url))) {
      let d = {};
      try { d = await r.clone().json(); } catch (e) {}
      if (d.login) { window.removeEventListener("beforeunload", warnUnsaved); location.href = "login"; }
    }
    return r;
  };
})();
async function showLogout() {                       // ⋯ Log out, only when the server asks for a password
  try {
    const r = await fetch("api/session");
    if (r.ok && (await r.json()).login) $("logoutWrap").classList.remove("hidden");
  } catch (e) {}
}
$("logout").onclick = async () => {
  closePops();
  if (typeof leaveFile === "function") await leaveFile();   // save the page first
  try { await fetch("logout", { method: "POST" }); } catch (e) {}
  window.removeEventListener("beforeunload", warnUnsaved);
  location.href = "login";
};

/* ---------- small DOM helper (text is always set as text, never as HTML) ---------- */
function h(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids) if (k != null && k !== false) n.append(k);
  return n;
}
const span = (cls, text) => h("span", cls, text);

/* ---------- pop-up menus: one open at a time; a click outside or Esc closes them ---------- */
const pops = [];
function popup(btn, menu) {
  const set = open => { menu.classList.toggle("hidden", !open); btn.setAttribute("aria-expanded", String(open)); };
  btn.addEventListener("click", e => { e.stopPropagation(); const open = menu.classList.contains("hidden"); closePops(); set(open); });
  pops.push(set);
}
function closePops() { for (const set of pops) set(false); }
document.addEventListener("click", e => { if (!e.target.closest(".menu")) closePops(); });
popup($("more"), $("moreMenu"));

/* ---------- theme (follows the system until it is chosen in the menu) ---------- */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $("theme").firstChild.textContent = t === "dark" ? "Light mode " : "Dark mode ";
  $("themeNote").textContent = store.get("theme", null) ? "" : "follows system";
}
applyTheme(store.get("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
$("theme").onclick = () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  store.set("theme", t); applyTheme(t); closePops();
};

/* ---------- text size and font (⋯ menu), remembered in this browser ---------- */
const SIZES = [["Small", .9, 12], ["Default", 1, 14], ["Large", 1.15, 16], ["Larger", 1.3, 18]];   // name, scale, size of its "A"
const FONTS = [                                                                // installed fonts only: no downloads
  ["System", '-apple-system, "Segoe UI", system-ui, sans-serif'],
  ["Rounded", 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT", "Varela Round", -apple-system, "Segoe UI", system-ui, sans-serif'],
  ["Serif", 'Charter, "Bitstream Charter", "Iowan Old Style", Georgia, Cambria, serif'],
  ["Legible", '"Atkinson Hyperlegible", Verdana, "DejaVu Sans", Tahoma, sans-serif'],
  ["Condensed", '"Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", sans-serif-condensed, system-ui, sans-serif'],
  ["Monospace", 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'],
];
function applyText() {
  const size = SIZES.find(z => z[0] === store.get("textSize", "Default")) || SIZES[1];
  const font = FONTS.find(f => f[0] === store.get("font", "System")) || FONTS[0];
  document.documentElement.style.setProperty("--fz", size[1]);
  document.documentElement.style.setProperty("--vfont", font[1]);
  for (const b of $("textSize").children) { const on = b.dataset.size === size[0]; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }
  $("font").value = font[0];
}
for (const [name, , px] of SIZES) {
  const b = document.createElement("button");
  b.textContent = "A"; b.style.fontSize = px + "px"; b.dataset.size = name;
  b.title = name; b.setAttribute("aria-label", name); b.setAttribute("role", "radio");
  b.onclick = e => { e.stopPropagation(); store.set("textSize", name); applyText(); };
  $("textSize").append(b);
}
for (const [name, stack] of FONTS) {
  const o = document.createElement("option");
  o.value = o.textContent = name; o.style.fontFamily = stack;
  $("font").append(o);
}
$("font").onchange = () => { store.set("font", $("font").value); applyText(); };
applyText();

/* ---------- editor, files ---------- */
const editor = $("editor");
editor.addEventListener("input", () => { remember(); state.msg = null; showFile(); schedule(); });
editor.addEventListener("keydown", e => {            // Tab indents (the format is tab-based)
  if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  const { selectionStart: a, selectionEnd: b, value: v } = editor;
  if (a === b || !v.slice(a, b).includes("\n")) {
    editor.setRangeText("\t", a, b, "end");
  } else {                                           // multi-line: indent / outdent every line
    const start = v.lastIndexOf("\n", a - 1) + 1;
    const block = v.slice(start, b).split("\n").map(l => e.shiftKey ? l.replace(/^(\t| {1,4})/, "") : "\t" + l).join("\n");
    editor.setRangeText(block, start, b, "select");
  }
  editor.dispatchEvent(new Event("input"));
});

/* ---------- files, read and written by the local server through /api/file. Two kinds:
   - a project's pages (python planner.py --serve): saved automatically about a second after each change.
   - one file given on the command line (python planner.py --serve notes.txt): saved when you press Save.
   The text box shows one file at a time: opening a page saves the one being left first and loads the other from disk.
   Edits that couldn't be saved yet are kept per file ("draft:<path>": {version, text}) and come back with the page.
   The server checks the version before every write, so a change made elsewhere is never overwritten silently. ---------- */
const nl = s => s.replace(/\r\n?/g, "\n");                 // what a text box does to line endings
const unsaved = () => state.file && editor.value !== state.file.saved;
const AUTOSAVE_MS = 1000;
let autoTimer;
const baseName = p => p.split(/[\\/]/).pop();
const draftKey = p => "draft:" + p;
function readDraft(p) { try { return JSON.parse(store.get(draftKey(p), "null")); } catch (e) { return null; } }
function remember() {                                       // keep a file's unsaved edits
  const f = state.file;
  if (!f) return;
  if (editor.value === f.saved) store.del(draftKey(f.path));
  else store.set(draftKey(f.path), JSON.stringify({ version: f.version || "", text: editor.value }));
}

function showFile(problem) {                                // header: the breadcrumb (or the file chip) · Saved, or the Save pill
  const st = $("fileStatus"), f = state.file, chip = $("fileChip"), auto = !!state.folio;
  st.classList.toggle("bad", !!problem);
  $("fileName").textContent = f ? f.name : "";
  chip.title = f ? f.path : "";
  chip.classList.toggle("hidden", !f || auto);
  $("save").classList.toggle("hidden", !unsaved() || !!problem || auto);
  showCrumbs();
  if (problem) return st.replaceChildren(...problem);
  if (!f) return st.replaceChildren();
  st.replaceChildren(unsaved() ? (auto ? "Saving…" : "") : "Saved");
  if (auto && unsaved() && !f.blocked) { clearTimeout(autoTimer); autoTimer = setTimeout(() => save(), AUTOSAVE_MS); }
}

function setFile(text, version) {                           // the page now matches the file on disk
  state.file.saved = nl(text); state.file.version = version; state.file.blocked = false;
  if (editor.value !== state.file.saved) { replaceText(state.file.saved); schedule(); }
  remember();
  showFile();
}

async function fileApi(body, path = "api/file") {
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body) } : {});
  let d;
  try { d = await r.json(); } catch (e) { d = { error: r.status === 404 ? "OLD_SERVER" : r.statusText || "no answer from the server" }; }
  return [r, d];
}
// The file as it is on disk now.
const fetchFile = f => state.folio ? fileApi(null, "api/file?path=" + encodeURIComponent(f.path)) : fileApi();

function useFile(d) {                                       // show this file (from /api/file) in the text box
  state.file = { name: d.name, path: d.path, version: d.version, saved: nl(d.text) };
  state.switched = true; state.msg = null;
  const draft = readDraft(d.path), keep = !!draft && draft.text !== state.file.saved;
  editor.value = keep ? draft.text : state.file.saved;
  editor.setSelectionRange(0, 0); editor.scrollTop = 0;
  if (!keep) store.del(draftKey(d.path));
  const stale = keep && draft.version !== (d.version || "");   // edits made on an older version: let the user choose
  if (stale) state.file.blocked = true;
  showFile();
  if (stale) conflict();
  render(false);
}

async function leaveFile() {                                // before showing another file: save this one (if that fails, its draft stays)
  const f = state.file;
  if (!f) return;
  clearTimeout(autoTimer);
  while (f.saving) await new Promise(ok => setTimeout(ok, 50));
  if (unsaved() && !f.blocked) await save();
  remember();
}

async function startFileMode() {
  listen();
  let r, d;
  try { [r, d] = await fileApi(); } catch (e) { return showFile(); }   // page opened without the server
  if (!r.ok) return showFile();
  if (d.name) return useFile(d);                            // a file given on the command line: just that one
  let folio = [{ ok: false }, {}];
  try { folio = await fileApi(null, "api/portfolio"); } catch (e) {}
  if (folio[0].ok && folio[1].name) return startPortfolio(folio[1]);   // python planner.py --serve: the Projects folder
}

const DOC = "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5";
const FOLDER = "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
async function save(force) {
  if (!state.file) return;                                  // All projects: everything is already on disk
  const f = state.file;
  if (f.saving) { f.again = true; return; }                 // one write at a time; the newest text goes next
  clearTimeout(autoTimer);
  const text = editor.value;
  f.saving = true;
  showFile(["Saving…"]);
  try {
    const body = { path: f.path, text, version: f.version, force: !!force, base: f.saved };   // base: the server merges (2.1.0)
    const [r, d] = await fileApi(body);
    if (r.status === 409 && d.conflict) return conflict();
    if (!r.ok) throw new Error(d.error || r.statusText);
    f.blocked = false;
    if (d.merged && state.file === f && editor.value === text) {   // changed on disk meanwhile (another device, another
      f.version = d.version; f.saved = nl(d.text); replaceText(f.saved); schedule();   // editor): both changes kept
    } else if (d.merged) { f.version = ""; f.saved = text; }   // typed on since: the next save merges again from here
    else { f.version = d.version; f.saved = text; }
    if (state.file === f) remember();
    showFile();
  } catch (e) {
    f.blocked = true;                                       // not retried automatically; Save (Ctrl/⌘-S) tries again
    showFile(["Not saved: " + e.message]);
  } finally {
    f.saving = false;
    if (f.again) { f.again = false; if (state.file === f && unsaved() && !f.blocked) save(); }
  }
}

function conflict() {                                       // the file changed on disk under us: never overwrite silently
  state.file.blocked = true;
  const b = (label, fn) => { const x = h("button", "", label); x.onclick = fn; return x; };
  showFile([state.file.name + " changed on disk.",
    b("Load disk version", async () => {
      if (unsaved() && !confirm("Replace your unsaved changes with the version on disk?")) return;
      const [r, d] = await fetchFile(state.file);
      if (r.ok) setFile(d.text, d.version);
    }),
    b("Keep mine and overwrite", () => save(true))]);
}

async function checkDisk() {                                 // pick up edits made elsewhere (another editor, another device)
  if (state.all) return render(false);                      // All projects: read the backlogs again
  if (!state.file || state.file.saving) return;
  const f = state.file;
  let r, d;
  try { [r, d] = await fetchFile(f); } catch (e) { return; }
  if (!r.ok || state.file !== f || f.saving || d.version === f.version) return;
  if (!unsaved()) setFile(d.text, d.version);
  else if (!f.blocked) save();                              // 2.1.0: the server merges both changes, or says they clash
  else conflict();
}
window.addEventListener("focus", checkDisk);
/* 2.1.0: live. The server says when notes change on disk (/api/events); the page shown follows at once:
   the open file is read again (or merged with what is being typed), the views redrawn, the drawer refreshed. */
let liveTimer = null;
function onDiskChange(ch) {
  if (ch.tree && state.folio) refreshFolio().then(() => drawDrawer());
  if (state.folio && ch.paths.includes("settings.json")) pullSettings();   // 2.1.4: changed on another device
  const f = state.file;
  if (f && ch.paths.includes(f.path)) checkDisk();
  if (state.mode !== "planner" || state.all || !f || !ch.paths.includes(f.path)) {
    clearTimeout(liveTimer);                                // views over other files (All projects, a page's habits)
    const redraw = () => {
      if (document.querySelector("#viewPane input:focus, #viewPane textarea:focus, #viewPane .pickbox")) return void (liveTimer = setTimeout(redraw, 1000));
      if (state.mode === "planner") render(false);           // an open editor in the views waits until it's closed
    };
    redraw();
  }
}
function listen() {
  if (!window.EventSource || location.protocol === "file:") return;
  const es = new EventSource("api/events");
  es.addEventListener("changed", e => { try { onDiskChange(JSON.parse(e.data)); } catch (err) {} });
  es.addEventListener("sync", e => { try { showSync(JSON.parse(e.data)); } catch (err) {} });
  es.addEventListener("error", () => showSync({ state: "server" }));   // the local server itself went away
  es.addEventListener("open", () => fetch("api/sync").then(r => r.json()).then(showSync).catch(() => {}));
}
/* 2.1.2: the sync pill: where this device stands with the hub (hidden when the folder isn't paired) */
const SYNC_TEXT = { synced: "Synced", syncing: "Syncing…", offline: "Offline", error: "Sync stopped", hub: "Hub", server: "Not connected" };
function showSync(st) {
  const pill = $("syncPill");
  if (!st || !SYNC_TEXT[st.state] || st.state === "server" && pill.classList.contains("hidden")) return pill.classList.add("hidden");
  const n = st.conflicts || 0, wait = st.state === "offline" && st.waiting ? ` · ${st.waiting} waiting` : "";
  pill.className = "syncpill s-" + st.state + (n ? " clash" : "");
  pill.textContent = SYNC_TEXT[st.state] + wait + (n ? ` · ${n} clash${n === 1 ? "" : "es"}` : "");
  const when = st.last ? " Last synced " + st.last.slice(11, 16) + "." : "";
  pill.title = st.state === "hub" ? "This computer is the sync hub: your paired devices keep in step with its Projects folder."
    : st.state === "server" ? "Lost touch with KAFEEN on this computer; it reconnects by itself when it's running again."
    : st.state === "offline" ? `Can't reach the hub at ${st.hub}. Your changes are kept here and sent when it's back` + (st.waiting ? ` (${st.waiting} waiting).` : ".") + when
    : st.state === "error" ? "Sync stopped: " + (st.error || "") : `In step with the hub at ${st.hub}, as "${st.name}".` + when;
  if (n) pill.title += `\n${n} change${n === 1 ? "" : "s"} clashed with another device's. Click to choose which to keep.`;
  pill.onclick = n ? () => reviewClashes() : null;
  pill.onkeydown = n ? e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); reviewClashes(); } } : null;
  pill.style.cursor = n ? "pointer" : "";
  showClashBar(n);
}
/* 2.1.3: clashes. A change made here that the hub couldn't merge (the same line changed on another device while
   apart) is kept aside; the bar says so and the review panel lets the user choose, per clash, which to keep. */
const clashBar = h("div", "clashbar hidden");
document.querySelector("header").after(clashBar);
function showClashBar(n) {
  clashBar.classList.toggle("hidden", !n);
  if (!n) return;
  const b = h("button", "", "Review");
  b.onclick = () => reviewClashes();
  clashBar.replaceChildren(span("", "⚠"), span("", ` ${n} change${n === 1 ? "" : "s"} made here clashed with another device's. Nothing is lost: choose which to keep. `), b);
}
const linesText = ls => ls.length ? ls.map(x => x.replace(/\r?\n$/, "")).join("\n") : "(removed)";
async function reviewClashes() {
  let list = [];
  try { list = (await (await fetch("api/clashes")).json()).clashes; } catch (e) { return; }
  document.querySelectorAll(".clashdlg, .clashscrim").forEach(x => x.remove());
  if (!list.length) return;
  const scrim = h("div", "clashscrim"), dlg = h("div", "clashdlg");
  dlg.setAttribute("role", "dialog"); dlg.setAttribute("aria-modal", "true"); dlg.setAttribute("aria-label", "Clashes");
  const close = () => { scrim.remove(); dlg.remove(); document.removeEventListener("keydown", esc, true); };
  const esc = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", esc, true);
  scrim.onclick = close;
  const x = h("button", "ghost dclose", "×"); x.setAttribute("aria-label", "Close"); x.onclick = close;
  dlg.append(h("div", "chead", h("h3", "", "Clashes"), x),
    h("p", "cnote", "These changes were made on this device while another device changed the same lines. The other device's version is what you see now; yours was set aside. Choose what to keep."));
  for (const c of list) {
    const where = pathParts(c.path).join(" › "), when = c.time ? `${MON3[+c.time.slice(5, 7) - 1]} ${+c.time.slice(8, 10)}, ${c.time.slice(11, 16)}` : "";
    const card = h("div", "ccard", h("div", "cwhere", h("b", "", where), span("cwhen", ` · your change from ${when}`)));
    const choices = c.whole ? ["theirs"] : c.clashes.map(() => "theirs");
    const seg = (i, opts) => {
      const box = h("span", "seg cseg");
      for (const [v, label] of opts) {
        const b = h("button", v === choices[i] ? "on" : "", label);
        b.onclick = () => { choices[i] = v; [...box.children].forEach(y => y.classList.toggle("on", y === b)); };
        box.append(b);
      }
      return box;
    };
    if (c.whole) {
      card.append(h("div", "cpair one", h("div", "cside", span("clab", "Yours (set aside)"), h("pre", "", (c.mine || "").split("\n").slice(0, 14).join("\n")))),
        seg(0, [["theirs", "Keep what's there"], ["mine", "Use yours instead"], ["both", "Keep both (yours as a copy)"]]));
    } else c.clashes.forEach((k, i) => {
      card.append(h("div", "cline", `Line ${k.line}`),
        h("div", "cpair", h("div", "cside", span("clab", "Now (the other device's)"), h("pre", "", linesText(k.theirs))),
          h("div", "cside mine", span("clab", "Yours (set aside)"), h("pre", "", linesText(k.mine)))),
        seg(i, [["theirs", "Keep theirs"], ["mine", "Keep yours"], ["both", "Keep both"]]));
    });
    const apply = h("button", "primary", "Apply");
    apply.onclick = async () => {
      const r = await fetch("api/clashes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, choices }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { state.msg = { text: "Can't apply: " + (d.error || r.statusText), bad: true }; return showToast(); }
      const kept = choices.every(v => v === "theirs") ? "Kept what's there" : choices.every(v => v === "mine") ? "Kept your version" : "Kept both";
      state.msg = d.copy ? { text: `${kept}: yours is saved as ${baseName(d.copy)}.` }
        : { text: `${kept} in ${where}.`, undo: choices.every(v => v === "theirs") ? undefined : { files: [{ path: d.path, before: d.before, version: d.version }] } };
      showToast();
      if (state.file && !state.all && state.file.path === d.path) checkDisk(); else render(false);
      reviewClashes();
    };
    card.append(h("div", "cfoot", apply));
    dlg.append(card);
  }
  document.body.append(scrim, dlg);
  dlg.querySelector("button.primary").focus();
}
function warnUnsaved(e) { if (unsaved()) { e.preventDefault(); e.returnValue = ""; } }
window.addEventListener("beforeunload", warnUnsaved);
document.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
  if (e.key === "Escape") { closePops(); if (document.body.classList.contains("drawer-open")) openDrawer(false); }
});
$("save").onclick = () => save();
$("saveItem").onclick = () => { closePops(); save(); };
for (const ev of ["dragover", "drop"]) document.body.addEventListener(ev, e => e.preventDefault());   // a dropped file must not replace the page
store.del("today");                                         // a pinned Today used to be kept for good; now the page follows the date
$("defWho").value = store.get("defWho", "");                // new-task defaults (⋯): prefill + Add task's Who / Effort
$("defWho").onchange = () => { store.set("defWho", $("defWho").value.trim()); putSetting("defWho", $("defWho").value.trim()); };
for (const [v] of [["xs"], ["s"], ["m"], ["l"], ["xl"]]) { const o = document.createElement("option"); o.value = v; o.textContent = v.toUpperCase(); $("defEffort").append(o); }
$("defEffort").value = store.get("defEffort", "");
$("defEffort").onchange = () => { store.set("defEffort", $("defEffort").value); putSetting("defEffort", $("defEffort").value); };
/* 2.1.4: settings that follow you across devices: hidden projects, My initials and Default effort live in
   Projects/settings.json (synced like the notes). The browser keeps a copy; the file wins, and a choice this
   browser made before the file had it is shared once. */
const SYNCED_SETTINGS = { hiddenProjects: "[]", defWho: "", defEffort: "" };
function putSetting(key, value) {
  if (!state.folioAll) return;
  fetch("api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set: { [key]: value } }) }).catch(() => {});
}
async function pullSettings() {
  if (!state.folioAll) return;
  let d;
  try { d = (await (await fetch("api/settings")).json()).settings; } catch (e) { return; }
  if (!d) return;
  const share = {};
  let changed = false;
  for (const [k, empty] of Object.entries(SYNCED_SETTINGS)) {
    const mine = store.get(k, empty);
    if (k in d) {
      const v = k === "hiddenProjects" ? JSON.stringify(d[k]) : d[k];
      if (mine !== v) { store.set(k, v); changed = true; }
    } else if (mine !== empty) {
      try { share[k] = k === "hiddenProjects" ? JSON.parse(mine) : mine; } catch (e) {}
    }
  }
  if (Object.keys(share).length)
    fetch("api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set: share }) }).catch(() => {});
  $("defWho").value = store.get("defWho", ""); $("defEffort").value = store.get("defEffort", "");
  if (changed) { setFolio(state.folioAll); drawDrawer(); if (state.all) render(false); }
}
$("today").onchange = () => { showToday(); render(true); };
$("todayReset").onclick = e => { e.preventDefault(); $("today").value = ""; showToday(); render(true); };
const MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function showToday() {             // the Today field: empty = the real date (shown as its placeholder), typed = pinned until cleared
  const pinned = !!$("today").value.trim(), iso = state.data && state.data.today;
  if (!pinned && iso) $("today").placeholder = MON3[+iso.slice(5, 7) - 1] + iso.slice(8, 10);
  $("todayNote").textContent = pinned ? "pinned" : "auto";
  $("todayReset").classList.toggle("hidden", !pinned);
}
let shownDay = new Date().toDateString();                    // midnight: redraw so Today, overdue and "now" move on by themselves
function dayTick() {
  const d = new Date().toDateString();
  if (d === shownDay) return;
  shownDay = d;
  if (!$("today").value.trim() && state.mode === "planner" && !document.querySelector("#viewPane input:focus, #viewPane textarea:focus")) render(false);
  else shownDay = "";                                         // busy in an edit box: try again on the next tick
}
setInterval(dayTick, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) dayTick(); });

/* ---------- modes ---------- */
function setMode(m) {
  state.mode = m; store.set("mode", m);
  render(true);
}
$("modes").onclick = e => { if (e.target.dataset.mode) setMode(e.target.dataset.mode); };
$("split").checked = store.get("split", "0") === "1";
$("split").onchange = () => { store.set("split", $("split").checked ? "1" : "0"); layout(); };

function layout() {
  const all = !!state.all;                                  // All projects: the views only (there is no one text)
  if (all) state.mode = "planner";
  const can = plannerOK(), pb = $("modes").querySelector('[data-mode="planner"]');
  if (state.mode === "planner" && !can) state.mode = "plain";
  pb.disabled = !can;
  pb.title = can ? "" : "Planner is for a project's Backlog and Archive";
  const plain = state.mode === "plain", split = $("split").checked && !all;
  for (const b of $("modes").children) b.classList.toggle("on", b.dataset.mode === state.mode);
  $("modes").classList.toggle("hidden", all);
  $("editorPane").classList.toggle("hidden", !plain && !split);
  $("editorPane").classList.toggle("solo", plain);
  $("viewPane").classList.toggle("hidden", plain);
  $("splitWrap").classList.toggle("hidden", plain || all);
  $("todayWrap").classList.toggle("hidden", state.mode !== "planner");
  $("viewPane").classList.toggle("jump", split && state.mode === "planner");
  if (state.mode !== "planner" && !(state.msg && state.msg.anyMode)) toast.classList.add("hidden");   // edit messages belong to Planner mode
}

/* Edit alongside: clicking a task (not one of its buttons) selects its line in the text box and scrolls it into view */
$("viewPane").addEventListener("click", e => {
  const row = e.target.closest("[data-line]");
  if (!row || !$("viewPane").classList.contains("jump") || e.target.closest("button, input, select, a, .editbox, .pickbox")) return;
  if (String(getSelection())) return;                   // the user is selecting text in the view, not jumping
  goToLine(+row.dataset.line);
});
function goToLine(n) {
  const v = editor.value, lines = v.split("\n");
  if (!(n >= 1 && n <= lines.length)) return;
  const start = lines.slice(0, n - 1).reduce((a, l) => a + l.length + 1, 0), end = start + lines[n - 1].length;
  const m = document.createElement("div"), cs = getComputedStyle(editor);   // measure where the line sits, wrapping included
  m.className = "measure";
  for (const k of ["font", "letterSpacing", "tabSize", "padding", "border", "boxSizing"]) m.style[k] = cs[k];
  m.style.width = editor.clientWidth + "px";
  m.textContent = v.slice(0, start) + "\u200b";
  document.body.append(m);
  const y = m.scrollHeight - parseFloat(cs.paddingBottom) - parseFloat(cs.lineHeight);
  m.remove();
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(start, end);
  editor.scrollTop = Math.max(0, y - editor.clientHeight / 3);       // the line a third of the way down
}

let timer;
function schedule() { clearTimeout(timer); timer = setTimeout(() => render(false), 400); }   // typing: wait for a pause before asking the server

// Is the planner view already showing exactly this data (for this page, tab and mode)?
const shownKey = () => [state.file && state.file.path, state.all, state.tab, state.mode, state.switched].join("|");
function unchanged(data) {
  const view = $("viewPane");
  return !!state.shown && state.shown.key === shownKey() && view.children.length === 2 && view.firstChild === tabsRow
    && state.shown.msg === state.msg                         // 2.1.7: a new message (a refused edit, a failed Undo) still shows
    && JSON.stringify(state.shown.data) === JSON.stringify(data);
}

async function render(relayout) {
  if (relayout) layout();
  const view = $("viewPane");
  if (state.mode === "plain") return;
  if (state.mode === "markdown") {
    view.replaceChildren(h("div", "md"));
    view.firstChild.innerHTML = markdown(editor.value);    // markdown() escapes all input first
    return;
  }
  const seq = ++state.seq;
  if (state.ctl) state.ctl.abort();                          // the server needn't finish an answer nobody will read
  const ctl = state.ctl = new AbortController();
  try {
    const when = { today: $("today").value.trim() || null, period: archiveYear() ? null : state.period, planner: planFor(), year: archiveYear(), habits: isHabitsPage() };
    const r = await fetch("api/parse", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.all ? { all: true, hide: allHide(), ...when } : { text: editor.value, name: folioName(), ...when }), signal: ctl.signal });
    const data = await r.json();
    if (seq !== state.seq) return;
    if (!r.ok) {
      if (state.period) { setPeriod(null); return; }        // e.g. a stored period the server rejects: fall back to all dates
      throw new Error(data.error || r.statusText);
    }
    if (unchanged(data)) return;                             // same answer as the one on screen: leave the view (focus, scroll, open editors) alone
    state.data = data;
    showToday();
    plannerView();
  } catch (err) {
    if (err.name === "AbortError" || seq !== state.seq) return;
    view.replaceChildren(h("div", "err", "Could not parse: " + err.message +
      ". Planner mode needs the server: run  python planner.py --serve"));
  }
}

/* ---------- planner views ---------- */
const TABS = [["projects", "Projects"], ["timeline", "Timeline"], ["people", "People"], ["upcoming", "Upcoming"], ["planner", "Planner"]];
if (state.tab === "week") state.tab = "planner";            // the Week tab (1.5) is the Planner now

/* ---------- status clicks: the server rewrites only the task's status mark ---------- */
const NEXT = { open: "doing", doing: "done", done: "open", hold: "open" };   // a held task's circle takes it off hold
const STATUS_NAME = { open: "open", doing: "in progress", done: "done", hold: "on hold" };

function replaceText(text) {           // swap in the new text, keeping the cursor and scroll where they were
  const old = editor.value;
  let a = 0, b = 0;
  while (a < old.length && a < text.length && old[a] === text[a]) a++;
  while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
  const top = editor.scrollTop;
  editor.setRangeText(text.slice(a, text.length - b), a, old.length - b, "preserve");
  editor.scrollTop = top;
  remember();
  showFile();
}

async function editTask(t, op, value, btn, done) {   // -> true if the text changed (callers can await it to go on)
  const before = editor.value, seq = ++state.seq;
  let ok = false;
  clearTimeout(timer);
  if (btn) btn.disabled = true;
  const when = { today: $("today").value.trim() || null, period: archiveYear() ? null : state.period, planner: planFor(), year: archiveYear(), habits: isHabitsPage() };
  try {
    if (state.all) {                                     // All projects: the server edits the task's backlog on disk
      const r = await fetch("api/edit", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: t.path, version: state.data.versions[t.path], all: true, hide: allHide(), line: t.line, title: t.title, op, value, ...when }) });
      const res = await r.json();
      if (!r.ok) throw new Error(res.conflict ? "that project changed on disk; the view is up to date now, so try again" : res.error || r.statusText);
      if (seq !== state.seq) return true;
      state.data = res.data;
      state.msg = res.text === res.before && op === "sort" ? { text: ALREADY_SORTED }
        : { text: done, undo: { path: t.path, before: res.before, after: res.text, version: res.version } };
      plannerView();
      return true;
    }
    if (t.path && state.data.versions && t.path in state.data.versions && !(state.file && state.file.path === t.path)) {
      // 2.0.25: a habit shown on a project's Backlog page (Upcoming): its habits.kf is edited on disk, then the page redrawn
      const r = await fetch("api/edit", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: t.path, version: state.data.versions[t.path], line: t.line, title: t.title, op, value, ...when, habits: true }) });
      const res = await r.json();
      if (!r.ok) throw new Error(res.conflict ? "its habits changed on disk; the view is up to date now, so try again" : res.error || r.statusText);
      state.msg = { text: done, undo: { path: t.path, before: res.before, after: res.text, version: res.version } };
      await render(false);
      return true;
    }
    const r = await fetch("api/edit", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: before, name: folioName(), line: t.line, title: t.title, op, value, ...when }) });
    const res = await r.json();
    if (editor.value !== before) return render(false);          // typed meanwhile: drop the edit
    if (!r.ok) throw new Error(res.error || r.statusText);
    replaceText(res.text);
    state.data = res.data;
    state.msg = res.text === before && op === "sort" ? { text: ALREADY_SORTED } : { text: done, undo: { before, after: res.text } };
    ok = true;
  } catch (err) {
    state.msg = { text: "Not changed: " + err.message, bad: true };
    if (seq === state.seq) { await render(false); return false; }
  }
  if (seq === state.seq) plannerView();
  return ok;
}
const setStatus = (t, status, btn) => editTask(t, "status", status, btn,
  t.status === "hold" && status === "open" ? `Took "${t.title}" off hold.` : `Marked "${t.title}" ${STATUS_NAME[status]}.`);

/* a one-line input over a cell; Enter applies, Esc or leaving cancels; with `tab`, Tab / Shift-Tab apply and move on */
function editCell(cell, placeholder, initial, apply, wide, fill, tab) {   // fill: from the cell's left edge to the row's right edge
  const input = h("input"), box = h("span", "editbox" + (wide ? " wide" : "") + (fill ? " fill" : ""), input);
  input.type = "text"; input.placeholder = placeholder; input.value = initial || "";
  input.setAttribute("aria-label", placeholder);
  const close = () => { if (box.isConnected) box.remove(); };
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); const v = input.value; input.onblur = null; close(); apply(v); }
    else if (e.key === "Escape") { input.onblur = null; close(); cell.focus(); }   // removing the input blurs it: close once
    else if (e.key === "Tab" && tab) { e.preventDefault(); const v = input.value; input.onblur = null; close(); tab(e.shiftKey ? -1 : 1, v); }
  };
  input.onblur = close;
  input.onclick = e => e.stopPropagation();
  const row = cell.closest(".task, .hrow, .wcard, .wline");   // float over the cell's line, right edge on the cell's right edge
  const r = row.getBoundingClientRect(), c = cell.getBoundingClientRect();
  box.style.top = (c.top - r.top) + "px"; box.style.height = c.height + "px";
  box.style.right = Math.max(0, r.right - c.right) + "px";
  input.style.maxWidth = Math.max(80, r.width) + "px";
  if (fill) { box.style.left = Math.max(0, c.left - r.left) + "px"; box.style.right = "8px"; }
  const small = fill && row.matches(".wcard, .wline") && r.width < 280;   // a calendar card: a wider box, kept in the window
  if (small) { box.style.left = "0"; box.style.right = "auto"; input.style.width = input.style.maxWidth = "280px"; }
  row.append(box);
  if (small && box.getBoundingClientRect().right > (row.closest(".pane") || document.body).getBoundingClientRect().right - 8) {
    box.style.left = "auto"; box.style.right = "0";              // the last column: open leftwards
  }
  if (!fill && box.getBoundingClientRect().left < r.left) {  // a narrow pane: it would stick out on the left, so keep it inside the row
    box.style.right = "auto"; box.style.left = "0";
  }
  input.focus(); input.select();
}
/* a single-choice list under a cell (the Effort cell): arrows or a letter move, Enter or a click picks, Esc or leaving
   cancels; with `tab`, Tab / Shift-Tab keep the choice (the one moved to, else the current one) and move on */
function pickCell(cell, label, choices, current, apply, tab) {
  const box = h("div", "pickbox");
  box.setAttribute("role", "listbox"); box.setAttribute("aria-label", label);
  const close = () => { if (box.isConnected) box.remove(); document.removeEventListener("pointerdown", outside, true); };
  const outside = e => { if (!box.contains(e.target)) close(); };
  const items = choices.map(({ value, text, note, badge }) => {
    const on = Array.isArray(current) ? current.includes(value) : value === current;   // an array: several ticks
    const b = h("button", "mi", span("ck", on ? "✓" : ""), badge ? span("eff", text) : text, note ? span("k", note) : "");
    b.setAttribute("role", "option"); b.setAttribute("aria-selected", String(on));
    b.onclick = e => { e.stopPropagation(); close(); apply(value); };
    return b;
  });
  box.append(...items);
  let moved = false;
  box.onkeydown = e => {
    e.stopPropagation();
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); moved = true;
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    } else if (e.key.length === 1 && /\w/.test(e.key)) {      // a letter: the next choice starting with it (s, m, l, x …)
      const k = e.key.toLowerCase(), n = items.length;
      for (let j = 1; j <= n; j++) {
        const c = choices[(i + j) % n];
        if (String(c.text).toLowerCase().startsWith(k)) { moved = true; items[(i + j) % n].focus(); break; }
      }
    } else if (e.key === "Tab" && tab) {
      e.preventDefault(); close();
      tab(e.shiftKey ? -1 : 1, moved && i >= 0 ? choices[i].value : current);
    } else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); close(); cell.focus(); }
  };
  box.addEventListener("focusout", e => { if (!box.contains(e.relatedTarget)) setTimeout(() => { if (!box.contains(document.activeElement)) close(); }); });
  box.onclick = e => e.stopPropagation();
  placeBox(cell, box);
  document.addEventListener("pointerdown", outside, true);
  (items.find(b => b.getAttribute("aria-selected") === "true") || items[0]).focus();
}
function placeBox(cell, box) {                   // drop down from the cell, right edge on the cell's right edge
  const row = cell.closest(".task, .wcard, .wline, .ph, .hrow, .fhead");
  const r = row.getBoundingClientRect(), c = cell.getBoundingClientRect();
  box.style.top = (c.bottom - r.top + 2) + "px";
  box.style.right = Math.max(0, r.right - c.right) + "px";
  row.append(box);
  if (box.getBoundingClientRect().left < r.left) { box.style.right = "auto"; box.style.left = "0"; }
}
/* A list of toggles that stays open: tick as many as you like (click or Space), then Plan (or Enter) applies them all
   as one change; Esc, Cancel or a click outside changes nothing. Options: `extra` {text, run}, a button in the footer;
   `tab` (dir, chosen or null if unchanged), so Tab / Shift-Tab apply and move on; `head`, nodes above the list (a
   calendar card's text and size, 2.1.11) with `dirty()` saying whether they changed; `ok`, the apply button's text. */
function pickMany(cell, label, choices, ticked, apply, { extra, tab, head, dirty, ok: okText } = {}) {
  const box = h("div", "pickbox many"), on = new Set(ticked);
  box.setAttribute("role", "listbox"); box.setAttribute("aria-label", label); box.setAttribute("aria-multiselectable", "true");
  const close = () => { if (box.isConnected) box.remove(); document.removeEventListener("pointerdown", outside, true); };
  const outside = e => { if (!box.contains(e.target)) close(); };
  const moved = () => on.size !== ticked.length || ticked.some(v => !on.has(v));
  const changed = () => moved() || !!(dirty && dirty());
  const ok = h("button", "ok", okText || "Plan"), cancel = h("button", "ghost", "Cancel");
  const done = () => { close(); if (changed()) apply(choices.map(c => c.value).filter(v => on.has(v))); else cell.focus(); };
  const items = choices.map(({ value, text, note }) => {
    const ck = span("ck"), b = h("button", "mi", ck, text, note ? span("k", note) : "");
    b.setAttribute("role", "option");
    const show = () => { ck.textContent = on.has(value) ? "✓" : ""; b.setAttribute("aria-selected", String(on.has(value))); ok.disabled = !changed(); };
    b.onclick = e => { e.stopPropagation(); if (on.has(value)) on.delete(value); else on.add(value); show(); };
    show();
    return b;
  });
  ok.disabled = !changed();
  ok.onclick = e => { e.stopPropagation(); done(); };
  cancel.onclick = e => { e.stopPropagation(); close(); cell.focus(); };
  const foot = h("div", "pfoot");
  if (extra) { const x = h("button", "ghost", extra.text); x.onclick = e => { e.stopPropagation(); close(); extra.run(); }; foot.append(x); }
  foot.append(cancel, ok);
  box.append(...(head || []), h("div", "phead", label), ...items, foot);
  box.onkeydown = e => {
    e.stopPropagation();
    const i = items.indexOf(document.activeElement), typing = e.target.tagName === "INPUT";
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i < 0 ? 0 : i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
    } else if (e.key === "Enter" && (i >= 0 || typing)) { e.preventDefault(); done(); }   // Space toggles (the button's own click)
    else if (e.key === "Escape") { e.preventDefault(); close(); cell.focus(); }
    else if (e.key === "Tab" && tab) {
      e.preventDefault(); close();
      tab(e.shiftKey ? -1 : 1, moved() ? choices.map(c => c.value).filter(v => on.has(v)) : null);
    }
  };
  box.addEventListener("input", () => { ok.disabled = !changed(); });
  box.addEventListener("focusout", e => { if (!box.contains(e.relatedTarget)) setTimeout(() => { if (!box.contains(document.activeElement)) close(); }); });
  box.onclick = e => { e.stopPropagation(); ok.disabled = !changed(); };   // a size button in `head` changed something
  placeBox(cell, box);
  document.addEventListener("pointerdown", outside, true);
  const first = head && box.querySelector("input");
  if (first) { first.focus(); first.select(); }
  else (items.find(b => b.getAttribute("aria-selected") === "true") || items[0]).focus();
}
function cellButton(cls, label, tip, content, edit) {    // a Who / Effort / Date / + cell: shows its value, click edits it
  const b = h("button", "cell " + cls, ...content);
  b.title = tip; b.setAttribute("aria-label", label);
  b.onclick = e => { e.stopPropagation(); edit(b); };
  return b;
}
const ADD = () => span("add", "+");

/* "+ Add task": a new top-level task at the end of a project (op "task", sent with the project's @ line and name).
   Given no project (People, Timeline, Upcoming), the form also has a project picker; `prefill` starts the text. */
function addTaskRow(project, who = "", col = null) {   // who: People prefills that person's initials; col: a Planner column to plan it for
  const btn = h("button", "addtask", span("plus", "+"), col ? "Add" : "Add task");
  btn.title = (project ? "Add a task at the end of " + projLabel(project) : "Add a task to a project") + (col ? `, planned for ${col.head}` : "");
  btn.dataset.key = (project ? "p\n" + (project.path || "") + "\n" + project.name : "x") + "\n" + who + (col ? "\n" + col.token : "");   // found again after a redraw (keep adding)
  const row = h("div", "addrow" + (col ? " wadd" : ""), btn);
  btn.onclick = () => openAdd(btn, project, who, null, col);
  return row;
}
/* + Add task: the title, then optional Who / Effort / Date fields (Tab moves between them), prefilled with the
   defaults from ⋯. Enter adds it and opens the form again for the next one; Esc or clicking away ends. The fields
   go to the server separately (op "task" with {title, who, effort, date}); the page never writes note syntax. */
function openAdd(btn, project, presetWho, keep, col) {
  const targets = state.data.targets;
  if (!project && !targets.length) {
    state.msg = { text: "There is no project yet: add one like  @Planning  in the text first.", bad: true };
    return showToast();
  }
  const input = h("input");
  input.type = "text"; input.placeholder = "new task"; input.setAttribute("aria-label", "New task");
  const fWhoIn = h("input", "fwho"), fDate = h("input", "fdate");
  fWhoIn.type = fDate.type = "text";
  fWhoIn.placeholder = "Who"; fWhoIn.setAttribute("aria-label", "Who (initials)");
  fDate.placeholder = "Date"; fDate.setAttribute("aria-label", "Date, like Oct24 or ~T1");
  const fEff = h("select", "feff", h("option", "", "Effort"), ...EFFORTS.map(([v]) => h("option", "", v.toUpperCase())));
  fEff.firstChild.value = ""; [...fEff.options].slice(1).forEach((o, i) => { o.value = EFFORTS[i][0]; });
  fEff.setAttribute("aria-label", "Effort");
  fWhoIn.value = keep ? keep.who : presetWho || store.get("defWho", "");
  fEff.value = keep ? keep.effort : store.get("defEffort", "");
  if (keep && keep.title) { input.value = keep.title; fDate.value = keep.date || ""; }
  let sel = null;
  if (!project) {
    const count = {};
    for (const t of targets) count[t.name] = (count[t.name] || 0) + 1;
    sel = h("select", "", ...targets.map((t, i) => {
      const o = h("option", "", projLabel(t) + (count[t.name] > 1 && t.section ? " (" + t.section + ")" : ""));
      o.value = i;
      return o;
    }));
    sel.setAttribute("aria-label", "Project");
    const last = store.get("addTo", ""), at = i => (targets[i].path || "") + "\n" + targets[i].line + "\n" + targets[i].name;
    const pick = [targets.findIndex(t => t.name === filt.proj), targets.findIndex((t, i) => at(i) === last), 0].find(i => i >= 0);
    sel.value = pick;
  }
  const form = h("div", "addform" + (col ? " stack" : ""), ...(sel ? [sel] : []), input, fWhoIn, fEff, fDate);
  let closed = false, pressing = false;
  const cancel = () => {                         // closed is set first: removing the focused input fires focusout again
    if (closed) return;
    closed = true;
    form.replaceWith(btn);
  };
  form.addEventListener("pointerdown", () => { pressing = true; setTimeout(() => { pressing = false; }, 500); });
  form.addEventListener("focusout", () => setTimeout(() => {   // leaving the form cancels (a click on its own picker doesn't)
    if (!pressing && !form.contains(document.activeElement)) cancel();
  }));
  form.onkeydown = e => {
    e.stopPropagation();
    if (e.key === "Escape") { cancel(); btn.focus(); }
    else if (e.key === "Enter" && e.target !== sel) {
      e.preventDefault();
      const v = input.value.trim(), p = project || targets[sel.value];
      const fields = { title: v, who: fWhoIn.value.trim(), effort: fEff.value, date: fDate.value.trim(), ...(col ? { plan: col.token } : {}) };
      cancel();
      if (!v) return;
      if (sel) store.set("addTo", (p.path || "") + "\n" + p.line + "\n" + p.name);
      const plain = !fields.who && !fields.effort && !fields.date && !col;
      const done = editTask({ line: p.line, title: p.name, path: p.path }, "task", plain ? v : fields, null,
        `Added "${v}" to ${projLabel(p)}` + (col ? `, planned for ${col.head}.` : "."));
      done.then(ok => {                            // keep adding: the form again, empty, same Who / Effort; refused: as typed
        const again = [...plannerBody.querySelectorAll(".addtask")].find(b => b.dataset.key === btn.dataset.key);
        if (again) openAdd(again, project, presetWho, ok ? { who: fields.who, effort: fields.effort } : fields, col);
      });
    }
  };
  btn.replaceWith(form);
  input.focus();
}

async function undo() {
  const u = state.msg && state.msg.undo;
  state.msg = null;
  if (u && (u.path || u.files)) {                        // files on disk (All projects, the archive): each back, unless it changed since
    for (const x of u.files || [{ path: u.path, before: u.before, version: u.version }]) {
      const mine = state.file && !state.all && state.file.path === x.path;
      if (mine && unsaved()) { state.msg = { text: "Can't undo: this page has changed since", bad: true }; break; }
      const [r, d] = await fileApi({ path: x.path, text: x.before, version: x.version });
      if (!r.ok) { state.msg = { text: "Can't undo: " + (d.conflict ? baseName(x.path) + " changed since" : d.error || r.statusText), bad: true }; break; }
      if (mine) setFile(x.before, d.version);
    }
    if (u.files) { await refreshFolio(); drawDrawer(); }
    return render(false);
  }
  if (u && editor.value === u.after) { replaceText(u.before); render(false); }
  else plannerView();
}

const MARK = {                                  // open: ring; in progress: half-filled ring; done: filled with a check
  open: '<circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  doing: '<circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 2a7 7 0 0 1 0 14z" fill="currentColor"/>',
  done: '<circle cx="9" cy="9" r="7.8" fill="currentColor"/><path d="M5.5 9.2l2.3 2.3 4.6-4.8" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  hold: '<circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7.2 6.3v5.4M10.8 6.3v5.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
};   // on hold (2.0.20): a ring with a pause sign
const heldBy = t => t.held && t.status !== "hold" ? "On hold with its parent task. " : "";
function statusBox(t) {
  const b = h("button", "st");
  b.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${MARK[t.status]}</svg>`;   // fixed markup, no note text
  b.title = heldBy(t) + (t.status === "hold" ? `On hold. Click to take it off hold (line ${t.line})`
    : `${STATUS_NAME[t.status]}. Click to mark ${STATUS_NAME[NEXT[t.status]]} (line ${t.line})`);
  b.setAttribute("aria-label", b.title);
  b.onclick = () => setStatus(t, NEXT[t.status], b);
  return b;
}

/* ---------- filters (display only: they pick from the server's data, they never parse notes) ---------- */
const FKEYS = { q: "fq", who: "fwho", proj: "fproj", done: "fdone" };
const filt = { q: store.get("fq", ""), who: store.get("fwho", ""), proj: store.get("fproj", ""), done: store.get("fdone", "1") === "1" };
const filterOn = () => !!(filt.q.trim() || filt.who || filt.proj || !filt.done);

function filtered(d) {
  if (!filterOn()) return d;
  const q = filt.q.trim().toLowerCase();
  const keep = (t, proj) => (!filt.proj || proj === filt.proj)
    && (!filt.who || (filt.who === "(unassigned)" ? !t.assignees.length : t.assignees.includes(filt.who)))
    && (!q || [t.title, ...t.notes, proj].join("\n").toLowerCase().includes(q));
  const prune = (t, proj) => {                    // keep matching tasks, and their ancestors (dimmed) for context
    const children = t.children.map(c => prune(c, proj)).filter(Boolean);
    const self = !t.dim && keep(t, proj) && (filt.done || t.status !== "done");
    return self || children.length ? { ...t, children, dim: !self } : null;
  };
  const flat = list => list.filter(t => keep(t, t.project));
  const shown = t => filt.done || t.status !== "done";     // Projects and Timeline list done tasks unless "Show done tasks" is off
  const u = d.upcoming;
  return { ...d, filtered: true,
    projects: d.projects.map(sec => ({ ...sec,
      projects: sec.projects.map(p => ({ ...p, tasks: p.tasks.map(t => prune(t, p.name)).filter(Boolean) }))
        .filter(p => p.tasks.length) })).filter(sec => sec.projects.length),
    timeline: { ...d.timeline, rows: flat(d.timeline.rows).filter(shown), unscheduled: flat(d.timeline.unscheduled).filter(shown) },
    people: d.people.filter(g => !filt.who || g.name === filt.who)
      .map(g => ({ ...g, tasks: flat(g.tasks) })).filter(g => g.tasks.length),
    upcoming: { ...u, overdue: flat(u.overdue), due: flat(u.due), reminders: flat(u.reminders), doing: flat(u.doing), habits: flat(u.habits || []) },
    planner: { ...d.planner, columns: d.planner.columns.map(x => ({ ...x, tasks: flat(x.tasks).filter(shown) })),
      projects: d.planner.projects.map(g => ({ ...g, tasks: flat(g.tasks).filter(shown) })).filter(g => g.tasks.length),
      backlog: d.planner.backlog.map(g => ({ ...g, tasks: flat(g.tasks) })).filter(g => g.tasks.length),
      priorities: flat(d.planner.priorities).filter(shown), habits: flat(d.planner.habits) } };
}

/* ---------- period: All dates / Month / Season, stepped with ‹ › (the server does the date math) ---------- */
try { state.period = JSON.parse(store.get("period", "null")); } catch (e) { state.period = null; }
const icon = (d, size = 15) => {                // a small stroke icon (inline SVG, no library)
  const n = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  n.setAttribute("width", size); n.setAttribute("height", size); n.setAttribute("viewBox", "0 0 24 24");
  n.setAttribute("aria-hidden", "true");
  n.innerHTML = `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  return n;
};
const pPrev = h("button", "", "‹"), pNext = h("button", "", "›"), pMid = h("button", "pmid"), pCaret = h("button", "pcaret", "▾");
const pMenu = h("div", "menu hidden"), pctl = h("span", "pctl", pPrev, pMid, pNext, h("span", "pop", pCaret, pMenu));
pCaret.setAttribute("aria-haspopup", "menu"); pCaret.setAttribute("aria-label", "All dates, by month or by season");
pCaret.title = "Show all dates, one month or one season";
popup(pCaret, pMenu);
pMid.onclick = e => {                            // the date: back to this month / season; already there (or All dates): the menu
  const per = state.data && state.data.period;
  if (per && !per.current) return setPeriod(per.now);
  e.stopPropagation(); pCaret.click();
};
function setPeriod(p) {
  state.period = p ? { kind: p.kind, year: p.year, index: p.index } : null;
  store.set("period", JSON.stringify(state.period));
  render(false);
}
pPrev.onclick = () => state.data.period && setPeriod(state.data.period.prev);
pNext.onclick = () => state.data.period && setPeriod(state.data.period.next);
function showPeriod(per) {       // ‹ › name where they go (on hover); the date says what is showing and returns to now
  const unit = per && per.kind;                   // week, month or season
  pctl.classList.toggle("on", !!per);
  pctl.classList.toggle("away", !!per && !per.current);
  pPrev.classList.toggle("hidden", !per); pNext.classList.toggle("hidden", !per);
  pMid.textContent = per ? per.short : "All dates";   // "Fall 2026"; the line above the list gives the months
  pMid.title = !per ? "Show all dates, one week, one month or one season"
    : per.current ? `This ${unit}. Use ‹ › to step, ▾ for all dates, weeks, months or seasons` : `Back to this ${unit}: ${per.now.label}`;
  const item = (label, note, on, pick, disabled) => {
    const b = h("button", "mi", label, span("k", note)); b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", !!on); b.disabled = !!disabled;
    b.onclick = () => { closePops(); pick(); };
    return b;
  };
  const kind = per ? per.kind : "";
  pMenu.replaceChildren(
    item("All dates", kind === "" ? "✓" : "", kind === "", () => kind && setPeriod(null)),
    item("By week", kind === "week" ? "✓" : "Mon-Sun", kind === "week", () => kind !== "week" && setPeriod({ kind: "week" })),
    item("By month", kind === "month" ? "✓" : "", kind === "month", () => kind !== "month" && setPeriod({ kind: "month" })),
    item("By season", kind === "season" ? "✓" : "Winter, Summer, Fall", kind === "season", () => kind !== "season" && setPeriod({ kind: "season" })),
    ...(per ? [h("div", "sep"), item("This " + unit, per.current ? "you're here" : per.now.label, false, () => setPeriod(per.now), per.current)] : []));
  if (!per) return;
  for (const [b, dir, to] of [[pPrev, "Previous", per.prev], [pNext, "Next", per.next]]) {
    b.title = `${dir} ${unit}: ${to.label}`; b.setAttribute("aria-label", b.title);
  }
}

/* ---------- Planner: Year / Season / Month / Week / Day, then ‹ Oct 12-18 › (the server does the date math). The level is
   remembered ("planKind"); the period is not, so the Planner opens on the current week, month, season or year ---------- */
const PLAN_LEVELS = [["year", "Year"], ["season", "Season"], ["month", "Month"], ["week", "Week"], ["day", "Day"]];
const PLAN_UNIT = { day: "day", week: "week", month: "month", season: "season", year: "year" };
const COLUMN_UNIT = { day: "day", week: "week", month: "month", season: "trimester" };
const PLAN_RANK = { day: 0, week: 1, month: 2, season: 3, year: 4 };
state.plan = { kind: PLAN_LEVELS.some(([k]) => k === store.get("planKind", "")) ? store.get("planKind", "") : "week" };
const wPrev = h("button", "", "‹"), wNext = h("button", "", "›"), wMid = h("button", "pmid"), wSeg = h("span", "seg wlevels");
const wctl = h("span", "pctl on", wPrev, wMid, wNext), wbox = h("span", "wbox hidden", wSeg, wctl);
wSeg.setAttribute("role", "radiogroup"); wSeg.setAttribute("aria-label", "Plan by");
for (const [k, label] of PLAN_LEVELS) {
  const b = h("button", "", label);
  b.dataset.kind = k; b.setAttribute("role", "radio");
  b.onclick = () => {                            // Week again: work week (Mon-Fri) <-> full week (2.0.23)
    if (k === "week" && !isHabitsPage() && state.data && state.data.planner && state.data.planner.kind === "week") {
      store.set("workWeek", workWeek() ? "0" : "1"); return plannerView();
    }
    store.set("planKind", k); setPlan({ kind: k });
  };
  wSeg.append(b);
}
const workWeek = () => store.get("workWeek", "0") === "1";
const weekend = c => [0, 6].includes(new Date(c.start + "T12:00:00").getDay());   // the Sat/Sun column
state.habitWeek = { kind: "week" };                       // the Habits page has its own week (not remembered)
const isHabitsPage = () => !!(state.folio && !state.all && state.file && /^[^/]+\/habits\.kf$/.test(state.file.path));
const planFor = () => isHabitsPage() ? state.habitWeek : state.plan;
const setPlan = p => {
  const v = p.year != null ? { kind: p.kind, year: p.year, index: p.index } : { kind: p.kind };
  if (isHabitsPage()) state.habitWeek = v; else state.plan = v;
  render(false);
};
wPrev.onclick = () => setPlan(state.data.planner.prev);
wNext.onclick = () => setPlan(state.data.planner.next);
wMid.onclick = () => { if (!state.data.planner.current) setPlan(state.data.planner.now); };
function showPlan(pl, on) {
  wbox.classList.toggle("hidden", !on); pctl.classList.toggle("hidden", on);
  wSeg.classList.toggle("hidden", isHabitsPage());          // Habits: one week at a time
  printBtn.classList.toggle("hidden", isHabitsPage());      // 2.0.27: print the Planner (not the Habits page)
  if (!on) return;
  const unit = PLAN_UNIT[pl.kind];
  for (const b of wSeg.children) { const sel = b.dataset.kind === pl.kind; b.classList.toggle("on", sel); b.setAttribute("aria-checked", String(sel)); }
  const wk = wSeg.querySelector('[data-kind="week"]'), ww = workWeek() && !isHabitsPage();
  wk.textContent = ww ? "Work week" : "Week";
  wk.title = pl.kind !== "week" ? "Plan by week" : ww ? "Monday to Friday. Click for the full week" : "The full week. Click for the work week (Mon-Fri)";
  wctl.classList.toggle("away", !pl.current);
  wMid.textContent = pl.label;
  wMid.title = pl.current ? `This ${unit}. Use ‹ › to step` : `Back to this ${unit}: ${pl.now.label}`;
  for (const [b, dir, to] of [[wPrev, "Previous", pl.prev], [wNext, "Next", pl.next]]) {
    b.title = `${dir} ${unit}: ${to.label}`; b.setAttribute("aria-label", b.title);
  }
}

/* ---------- tool row: tabs, then search, Filter (person, project, show done) and the period ---------- */
const fQ = h("input"), fWho = h("select"), fProj = h("select"), fDone = h("input");
const fClear = h("button", "ghost", "Clear filters"), fCount = span("badge", "");
fQ.type = "search"; fQ.placeholder = "Search"; fQ.value = filt.q; fQ.setAttribute("aria-label", "Search tasks, notes and projects");
fDone.type = "checkbox"; fDone.checked = filt.done;
const fBtn = h("button", "", icon("M4 6h16M7 12h10M10 18h4"), " Filter ", fCount);
fBtn.setAttribute("aria-haspopup", "dialog");
fBtn.style.cssText = "display: inline-flex; align-items: center; gap: 4px";
const fPanel = h("div", "menu panel hidden",
  h("label", "field", "Person", fWho), h("label", "field", "Project", fProj),
  h("label", "check", fDone, "Show done tasks"), h("div", "", fClear));
fPanel.lastChild.style.cssText = "display: flex; justify-content: flex-end";
popup(fBtn, fPanel);
const tabsBox = h("span", "tabs"), tabsRow = h("div", "toolbar", tabsBox,
  h("span", "tools", h("label", "search", icon("M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5"), fQ),
    h("span", "pop", fBtn, fPanel), pctl, wbox));
const contextLine = h("div", "context"), plannerBody = h("div"), contentBox = h("div", "content", contextLine, plannerBody);
const toast = h("div", "toast hidden");
toast.setAttribute("role", "status");
document.body.append(toast);
function setFilt(k, v) {
  filt[k] = v; store.set(FKEYS[k], k === "done" ? (v ? "1" : "0") : v);
  plannerView();
}
fQ.oninput = () => setFilt("q", fQ.value);
fQ.onkeydown = e => { if (e.key === "Escape") { fQ.value = ""; setFilt("q", ""); } };
fWho.onchange = () => setFilt("who", fWho.value);
fProj.onchange = () => setFilt("proj", fProj.value);
fDone.onchange = () => setFilt("done", fDone.checked);
fClear.onclick = () => {
  fWho.value = ""; fProj.value = ""; fDone.checked = true;
  for (const [k, v] of [["who", ""], ["proj", ""]]) { filt[k] = v; store.set(FKEYS[k], v); }
  setFilt("done", true);
};
function options(sel, names, current, all) {     // a chosen name stays listed even if it has no tasks right now
  const list = [...new Set([...names, ...(current ? [current] : [])])];
  const key = list.join("\n");
  if (sel.dataset.opts !== key) {
    sel.replaceChildren(h("option", "", all), ...list.map(n => h("option", "", n)));
    sel.firstChild.value = "";
    sel.dataset.opts = key;
  }
  sel.value = current;
}

/* An edit's message hides by itself after TOAST_MS (fading out); pointing at it or focusing it holds it, so Undo stays in
   reach. Error messages (bad) stay until dismissed. The timer belongs to the message: redraws don't restart it. */
const TOAST_MS = 6000;
let toastTimer = null, toastFor = null;
function toastLater(m, ms) {
  clearTimeout(toastTimer);
  toastTimer = m.bad ? null : setTimeout(() => {
    if (state.msg !== m || toast.matches(":hover, :focus-within")) return;
    toast.classList.add("leaving");                        // fade out, then drop it (unless something replaced it meanwhile)
    toastTimer = setTimeout(() => { if (state.msg === m) { state.msg = null; showToast(); } }, 200);
  }, ms);
}
toast.addEventListener("pointerenter", () => { clearTimeout(toastTimer); toast.classList.remove("leaving"); });
toast.addEventListener("focusin", () => { clearTimeout(toastTimer); toast.classList.remove("leaving"); });
toast.addEventListener("pointerleave", () => { if (state.msg && !toast.matches(":focus-within")) toastLater(state.msg, 2500); });
toast.addEventListener("focusout", e => { if (state.msg && !toast.contains(e.relatedTarget) && !toast.matches(":hover")) toastLater(state.msg, 2500); });
function showToast() {                           // the last edit's message, with Undo while it still applies
  const m = state.msg;
  toast.classList.toggle("hidden", !m);
  if (m !== toastFor) { toastFor = m; toast.classList.remove("leaving"); if (m) toastLater(m, TOAST_MS); else clearTimeout(toastTimer); }
  if (!m) return toast.replaceChildren();
  toast.classList.toggle("bad", !!m.bad);
  const close = h("button", "", "×"); close.setAttribute("aria-label", "Dismiss");
  close.onclick = () => { state.msg = null; showToast(); };
  const undoBtn = m.undo && h("button", "", "Undo");
  if (undoBtn) undoBtn.onclick = undo;
  toast.replaceChildren(...[span("", m.text), undoBtn, close].filter(Boolean));
}

function plannerView() {
  state.shown = null;                                // set again below once it is drawn
  if (state.switched) {                             // another file: drop a person or project filter it doesn't have
    state.switched = false;
    if (filt.who && filt.who !== "(unassigned)" && !state.data.people.some(g => g.name === filt.who)) { filt.who = ""; store.set(FKEYS.who, ""); }
    if (filt.proj && !state.data.targets.some(t => t.name === filt.proj)) { filt.proj = ""; store.set(FKEYS.proj, ""); }
  }
  const view = $("viewPane"), d = filtered(state.data);
  options(fWho, state.data.people.map(g => g.name), filt.who, "Everyone");
  options(fProj, state.data.projects.flatMap(sec => sec.projects.map(p => p.name)), filt.proj, "All projects");
  const n = [filt.who, filt.proj, !filt.done].filter(Boolean).length;
  fCount.textContent = n ? String(n) : "";
  fBtn.title = n ? `${n} filter${n > 1 ? "s" : ""} on` : "Filter by person or project, or hide done tasks";
  fClear.disabled = !n;
  showPeriod(state.data.period);
  const habitsPage = isHabitsPage();
  showPlan(state.data.planner, state.tab === "planner" || habitsPage);
  if (archiveYear()) pctl.classList.add("hidden");   // an archive page is one year; no period
  contentBox.classList.toggle("wide", state.tab === "planner" || habitsPage);
  contentBox.classList.toggle("fit", state.tab === "projects" && !habitsPage);   // as wide as its titles need (2.1.12)
  showCrumbs();
  const tabs = [];
  for (const [id, label] of TABS) {
    const b = h("button", "tab" + (id === state.tab ? " on" : ""), label);
    b.onclick = () => {
      const back = state.all && state.tab === "planner" && id !== "planner" && state.back;
      state.tab = id; store.set("tab", id);
      if (back) return openPage(back);               // the Planner was opened from a project's page: its other tabs go back there
      if (id === "planner" && state.folio && !state.all) {   // a portfolio has one Planner, for every project
        state.back = state.file && state.file.path;
        return showAll();
      }
      plannerView(); drawDrawer();
    };
    tabs.push(b);
  }
  tabsBox.replaceChildren(...(habitsPage ? [h("button", "tab on", "Habits")] : tabs));
  const per = d.period, bits = [];               // say only what isn't obvious: a pinned Today, a period
  if (archiveYear()) bits.push(`The archive for ${archiveYear()}: finished tasks, as they were moved here`);
  else if ($("today").value.trim()) bits.push("As of " + d.today_label);
  if (habitsPage) bits.push("Tick a day when you've done it · each habit repeats on the days its frequency says");
  else if (state.tab === "planner") {
    const pl = d.planner, unit = COLUMN_UNIT[pl.column_kind];
    bits.push((pl.kind === "day" ? "Drag a task from the backlog onto the day, or use its Plan cell"
      : `Drag a task onto a ${unit}, or use its Plan cell (⌥/Shift-drag a card to plan it there as well)`)
      + ` · ☆ marks a top priority for this ${PLAN_UNIT[pl.star.kind]}`
      + (per ? " · the period doesn't apply here" : ""));
    if (pl.kind === "week" && workWeek()) {       // work week: say what the hidden Sat/Sun holds
      const n = pl.columns.filter(weekend).reduce((a, c) => a + c.tasks.length, 0);
      bits.push("Work week: Sat/Sun hidden" + (n ? ` (${n} planned there)` : "") + ", click Week for the full week");
    }
  }
  else if (per) bits.push(per.label + (per.current ? ` (this ${per.kind})` : ""),
    state.tab === "upcoming" ? "Upcoming always shows the next " + d.upcoming.days + " days" : "undated tasks are hidden");
  contextLine.textContent = bits.join(" · ");
  plannerBody.replaceChildren((habitsPage ? vHabits : { projects: vProjects, timeline: vTimeline, people: vPeople, upcoming: vUpcoming, planner: vPlanner }[state.tab])(d));
  showToast();
  if (view.children.length !== 2 || view.firstChild !== tabsRow) view.replaceChildren(tabsRow, contentBox);
  state.shown = { key: shownKey(), data: state.data, msg: state.msg };
}

const BELL = "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0";
const guides = depth => Array.from({ length: depth }, () => span("g"));

/* one task row: [guides][status][@project][title] | Who | Effort | Date | + ; the last four are click-to-edit cells */
/* Tab between a row's editable parts: title → Who → Effort → Date → Plan → the next row's title (Shift-Tab goes back).
   `applied` is the edit being saved (or nothing); the views are redrawn after it, so the row is found again by its line. */
const TAB_ORDER = ["title", "who", "size", "date", "plan"];
const TAB_CELL = { title: ".ttl", who: ".cell.who", size: ".cell.size", date: ".cell.date", plan: ".cell.plan" };
function findAgain(row) {                         // -> () => the same task's row after a redraw (by line, and which copy)
  const rows = () => [...plannerBody.querySelectorAll(".task")];
  const line = row.dataset.line, nth = rows().filter(r => r.dataset.line === line).indexOf(row);
  return () => { const same = rows().filter(r => r.dataset.line === line); return same[nth] || same[0]; };
}
async function tabTo(row, kind, dir, applied) {
  const again = findAgain(row);
  const ok = await applied;
  if (applied && ok === false) return;               // refused: stay put (the message says why)
  const here = again();
  if (!here) return;
  const all = [...plannerBody.querySelectorAll(".task")];
  let i = TAB_ORDER.indexOf(kind) + dir, to = here;
  if (i >= TAB_ORDER.length) { to = all[all.indexOf(here) + 1]; i = 0; }
  else if (i < 0) { to = all[all.indexOf(here) - 1]; i = TAB_ORDER.length - 1; }
  if (to && to.open) to.open[TAB_ORDER[i]]();
}

function taskNode(t, { project = false, span: useSpan = false, depth = 0, date, rem, week } = {}) {
  const row = h("div", "task s-" + t.status + (t.notable ? " notable" : "") + (t.held ? " held" : ""));
  row.style.setProperty("--d", depth);
  row.title = "line " + t.line;                         // hover shows where the task is in the text
  row.dataset.line = t.line;
  const lead = h("div", "lead", ...guides(depth), statusBox(t));
  if (project) lead.append(span("proj", "@" + t.project));
  const ttl = span("ttl", t.title);
  ttl.tabIndex = -1;                                    // focused again after its edit, so Tab goes on to Who
  lead.append(ttl);
  const open = row.open = {};                           // each editable part's editor, so Tab can move between them
  const tabber = kind => (dir, v) => tabTo(row, kind, dir, open[kind].apply(v));
  const stay = kind => v => {                           // Enter or a pick: save, then focus that part of the row again (2.1.11)
    const again = findAgain(row);                       // so Tab carries on from there
    Promise.resolve(open[kind].apply(v)).then(ok => {
      const r = ok !== false && again(), el = r && r.querySelector(TAB_CELL[kind]);
      if (el) el.focus();
    });
  };
  row.addEventListener("keydown", e => {               // Tab on a part that isn't being edited: open the next one's editor
    if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey || e.target.closest(".task") !== row) return;
    const kind = TAB_ORDER.find(k => e.target.matches(TAB_CELL[k]));
    if (!kind) return;
    e.preventDefault();
    tabTo(row, kind, e.shiftKey ? -1 : 1);
  });
  open.title = () => {                                  // edit the task's text
    if (typeof t.text !== "string") {                   // a server started before title editing existed sends no `text`
      state.msg = { text: "To edit a task's text, restart the server (python3 planner.py --serve).", bad: true };
      return showToast();
    }
    editCell(ttl, "task, like  draft (KA) (m) Oct24", t.text, stay("title"), false, true, tabber("title"));
  };
  open.title.apply = v => {
    v = v.trim();
    if (!v || v === t.text) return;
    return editTask(t, "text", v, null, `Changed "${t.title}".`);
  };
  ttl.onclick = e => {                                  // with Edit alongside the click jumps to the line instead
    if ($("viewPane").classList.contains("jump") || String(getSelection())) return;
    e.stopPropagation();
    open.title();
  };

  const current = t.assignees.join(", ");
  const who = cellButton("who r", "Change initials", current ? `${current}. Click to change (empty removes)` : "Assign: add initials",
    [current ? span("t", current) : ADD()],
    cell => editCell(cell, "initials: KA, RT (empty removes)", current, stay("who"), false, false, tabber("who")));
  open.who = () => who.click();
  open.who.apply = v => {
    const next = v.trim().split(/[\s,]+/).filter(Boolean).join(", ");
    if (next === current) return;
    return editTask(t, "who", v, null, next ? `Set "${t.title}" to ${next}.` : `Removed the initials from "${t.title}".`);
  };

  const eff = t.effort && span("eff", t.effort.toUpperCase());
  const size = cellButton("size mid", "Set effort", t.effort ? `effort: ${pts(t.points)}. Click to change` : "Set effort: XS, S, M, L or XL",
    [eff || ADD()],
    cell => pickCell(cell, "Effort", [...EFFORTS.map(([v, n]) => ({ value: v, text: v.toUpperCase(), note: pts(n), badge: true })),
      { value: "", text: "None" }], t.effort || "", stay("size"), tabber("size")));
  open.size = () => size.click();
  open.size.apply = v => {
    if (v === (t.effort || "")) return;
    return editTask(t, "effort", v, null, v ? `Set the effort of "${t.title}" to ${v.toUpperCase()}.` : `Cleared the effort of "${t.title}".`);
  };

  // Date: own dates, or (in People / Upcoming) the span, which may come from the parent or the subtasks (italic)
  const sp = t.span, inherited = useSpan && !date && sp && sp.how !== "own";
  const full = date ?? (useSpan ? sp && sp.label : t.when);
  const shown = !date && t.loose && (!useSpan || (sp && sp.how === "own")) ? "~" + t.loose : full;
  const rems = rem ? [rem] : t.reminders.map(r => "*" + r.spec);
  const content = [];
  if (rems.length) { const bell = icon(BELL, 12); content.push(bell); }
  content.push(shown ? span("t", shown) : ADD());
  if (t.overdue) content.push(span("sr", " (overdue)"));
  const tip = [full && (inherited ? `${full} (from its ${sp.how === "parent" ? "parent" : "subtasks"})` : full),
    t.overdue && "overdue", rems.length && "reminder " + rems.join(", "), "click to change"].filter(Boolean).join(" · ");
  const dateCell = cellButton("date r" + (t.overdue ? " late" : "") + (inherited ? " inh" : ""), "Set date", tip, content,
    cell => editCell(cell, "Oct24, Oct23--26, ~Q1, ~T1 (empty clears)", t.date_text, stay("date"), false, false, tabber("date")));
  open.date = () => dateCell.click();
  open.date.apply = v => {
    v = v.trim();
    if (v === (t.date_text || "")) return;
    return editTask(t, "date", v, null, v ? `Set "${t.title}" to ${v}.` : `Cleared the date of "${t.title}".`);
  };

  const sub = cellButton("sub mid", "Add a subtask", "Add subtasks (Enter adds one and opens the next; Esc ends)", [ADD()],
    () => open.sub(""));
  open.sub = (initial = "") => editCell(sub, "new subtask, like  draft (KA) Oct24 (Esc ends)", initial, v => {
    v = v.trim();
    if (!v) return;
    const again = findAgain(row);
    const dw = store.get("defWho", "").trim(), de = store.get("defEffort", "");   // 2.1.11: My initials and Default effort,
    const value = dw || de ? { title: v, def_who: dw, def_effort: de } : v;       // unless the subtask has its own
    editTask(t, "subtask", value, null, `Added "${v}" under "${t.title}".`)
      .then(ok => { const here = again(); if (here) here.open.sub(ok ? "" : v); });   // keep adding; refused: as typed
  }, true);

  // Plan (2.1.11 outside the Planner's backlog): the columns of the period the Planner shows (this week, unless moved)
  const pl = week || state.data.planner, unit = pl && COLUMN_UNIT[pl.column_kind];
  const ps = t.plans || [], planShown = ps.length > 1 ? `${t.plan_label} +${ps.length - 1}` : t.plan_label;   // the earliest, and how many more
  const plan = cellButton("plan r", "Plan", (ps.length ? `Planned for ${t.plan_labels}. ` : "") + (pl ? `Click to plan it for a ${unit} in ${pl.label}` : ""),
    [ps.length ? span("t", planShown) : week ? span("add", "Plan") : ADD()],
    cell => pl && planPick(cell, t, pl, { tab: tabber("plan"), apply: stay("plan") }));
  open.plan = () => plan.click();
  open.plan.apply = v => {                               // v: the columns ticked (null: unchanged)
    const c = v && pl && planChange(t, pl, v);
    if (c) return editTask(t, "plan", c[0], null, `"${t.title}": ${c[1]}.`);
  };

  if (week) {                                            // the Planner's backlog: a ☆, and no + (subtask)
    row.classList.add("wrow");
    lead.insertBefore(starButton(t, week), ttl);
    row.append(lead, who, size, dateCell, plan, moreCell(t));
    return row;
  }
  row.append(lead, who, size, dateCell, plan, sub, moreCell(t));
  return row;
}

/* ⋯ at the end of a task row: circle it in purple (notable), archive it (in a portfolio), or delete it */
function canArchive() {                          // a portfolio project's .kf page (not an archive), or All projects
  if (!state.folio) return false;
  if (state.all) return true;
  const p = state.file && state.file.path;
  return !!p && p.endsWith(".kf") && p.split("/")[1] !== "archive";
}
function archiveYears() {                        // this year and last year (the server's today)
  const y = +String(state.data.today).slice(0, 4);
  return [y, y - 1];
}
function moreCell(t) {
  const kids = countTasks(t.children || []);
  return cellButton("more mid", "More", "Put on hold, circle in purple, archive or delete", [span("add", "⋯")], cell => {
    const choices = [{ value: "hold", text: t.status === "hold" ? "Take off hold" : "Put on hold" },
      { value: "notable", text: t.notable ? "Remove the purple circle" : "Circle in purple" }];
    if (canArchive()) for (const y of archiveYears()) choices.push({ value: "archive:" + y, text: "Archive to " + y });
    choices.push({ value: "delete", text: kids ? `Delete, with ${tasksN(kids).replace("task", "subtask")}` : "Delete" });
    pickCell(cell, "Task", choices, null, v => {
      if (v === "hold") editTask(t, "status", t.status === "hold" ? "open" : "hold", null,
        t.status === "hold" ? `Took "${t.title}" off hold.` : `Put "${t.title}" on hold.`);
      else if (v === "notable") editTask(t, "notable", t.notable ? "" : "on", null, t.notable ? `Removed the purple circle from "${t.title}".` : `Circled "${t.title}" in purple.`);
      else if (v === "delete") {
        if (kids && !confirm(`Delete "${t.title}" and its ${tasksN(kids).replace("task", "subtask")}?`)) return;
        editTask(t, "delete", "", null, `Deleted "${t.title}"` + (kids ? ` and its ${tasksN(kids).replace("task", "subtask")}.` : "."));
      } else if (v && v.startsWith("archive:")) archiveOp({ line: t.line, title: t.title }, t, +v.slice(8));
    });
  });
}

/* Archive: the server moves the task (or every finished task) into the project's archive/YEAR.kf, writing the archive first.
   On a page, its unsaved edits are saved first and the text box then shows the file as the server left it.
   Undo puts both files back (each only if it hasn't changed since). */
async function archiveOp(body, target, year) {
  let path, version;
  if (state.all && target) { path = target.path; version = state.data.versions[path]; }
  else {
    const f = state.file;
    clearTimeout(autoTimer);
    while (f.saving) await new Promise(ok => setTimeout(ok, 50));
    if (unsaved() && !f.blocked) await save();
    if (unsaved() || f.blocked) { state.msg = { text: "Not archived: this page has changes that aren't saved yet.", bad: true }; return showToast(); }
    path = f.path; version = f.version;
  }
  const seq = ++state.seq;
  let res;
  try {
    const r = await fetch("api/archive", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, path, version, archive_year: year, all: !!state.all, hide: allHide(), name: folioName(),
        today: $("today").value.trim() || null, period: state.period, planner: planFor() }) });
    res = await r.json();
    if (!r.ok) throw new Error(res.conflict ? "that project changed on disk; the view is up to date now, so try again" : res.error || r.statusText);
  } catch (err) {
    state.msg = { text: "Not archived: " + err.message, bad: true };
    if (state.file && !state.all) { const [r2, d2] = await fetchFile(state.file); if (r2.ok && !unsaved()) setFile(d2.text, d2.version); }
    return render(false);
  }
  setFolio(res.tree); drawDrawer();
  if (!state.all && state.file && state.file.path === path) setFile(res.text, res.version);
  if (seq !== state.seq) return;
  state.data = res.data;
  const what = body.habit_log ? `${year}'s habit ticks` : body.done ? tasksN(res.moved).replace(/^1 task$/, "1 finished task") : `"${body.title}"` + (res.moved > 1 ? ` and its ${tasksN(res.moved - 1).replace("task", "subtask")}` : "");
  state.msg = { text: `Archived ${what} to ${year}.`, undo: { files: res.undo } };
  plannerView();
}
const pts = n => n + (n === 1 ? " pt" : " pts");
const EFFORTS = [["xs", 1], ["s", 2], ["m", 3], ["l", 5], ["xl", 8]];   // the choices in the Effort cell (planner.py's EFFORT)
const sumPts = tasks => tasks.reduce((n, t) => n + t.points, 0);   // simple sum of what the server sent
const tasksN = n => n + (n === 1 ? " task" : " tasks");

function noteNode(text, depth) { return h("div", "note", ...guides(depth), span("pad"), text); }
const countTasks = list => list.reduce((n, c) => n + 1 + countTasks(c.children), 0);
function treeNode(t, depth = 0, key = "") {      // a task and its subtree; a task with subtasks folds (key: its path of titles)
  const row = taskNode(t, { depth });
  if (t.dim) { row.classList.add("dim"); row.title += " (shown because a subtask matches the filter)"; }
  key += "\n" + t.title;
  let shut = false;
  if (t.children.length && !filterOn()) {          // while searching or filtering, everything is open
    const set = foldSet("collapsedTasks"), n = countTasks(t.children);
    shut = set.has(key);
    const tog = h("button", "tog", icon(CHEVRON, 12));
    tog.title = shut ? `Show ${tasksN(n).replace("task", "subtask")}` : "Hide the subtasks";
    tog.setAttribute("aria-label", tog.title); tog.setAttribute("aria-expanded", String(!shut));
    tog.onclick = e => {
      e.stopPropagation();
      set[set.has(key) ? "delete" : "add"](key);
      store.set("collapsedTasks", JSON.stringify([...set]));
      plannerView();
    };
    row.prepend(tog);
    if (shut) { row.classList.add("shut"); row.querySelector(".lead").append(span("hidden-n", tasksN(n).replace("task", "subtask"))); }
  }
  return h("div", "node", row, ...(shut ? [] : [...t.notes.map(n => noteNode(n, depth)), ...t.children.map(c => treeNode(c, depth + 1, key))]));
}
function colHead(title, when, week) {            // a section heading that also labels the right-hand columns (week: the Planner's backlog, no +)
  return h("div", "sechead" + (week ? " wrow" : ""), h("h2", "", title, when && span("when", when)),
    span("c r", "Who"), span("c mid", "Effort"), span("c r", "Date"), span("c r", "Plan"), ...(week ? [] : [span("c", "")]), span("c", ""));
}

/* folds, remembered per browser: in Projects, sections ("collapsedSections"), projects ("collapsed") and tasks with
   subtasks ("collapsedTasks", by section, project and the path of titles); in People, people ("collapsedPeople") */
const folds = {};
function foldSet(name) {
  if (!folds[name]) try { folds[name] = new Set(JSON.parse(store.get(name, "[]"))); } catch (e) { folds[name] = new Set(); }
  return folds[name];
}
const CHEVRON = "M9 6l6 6-6 6";
/* a heading that folds its rows away: returns [heading, shut]. While searching or filtering, everything is open. */
/* a fold button: returns [button, shut]. While searching or filtering, everything is open and the button is inactive. */
function foldButton(name, key, what, label) {
  const set = foldSet(name), open = filterOn(), shut = !open && set.has(key);
  const fold = h("button", "fold", icon(CHEVRON, 14), ...label);
  fold.setAttribute("aria-expanded", String(!shut));
  fold.title = open ? `${what[0].toUpperCase() + what.slice(1)}s stay open while a search or filter is on`
    : (shut ? "Show" : "Hide") + ` this ${what}'s tasks`;
  fold.disabled = open;
  fold.onclick = () => {
    set[set.has(key) ? "delete" : "add"](key);
    store.set(name, JSON.stringify([...set]));
    plannerView();
  };
  return [fold, shut];
}
function foldHead(name, key, what, label, count) {   // a project or person heading that folds its rows away
  const [fold, shut] = foldButton(name, key, what, label);
  return [h("h3", "ph" + (shut ? " shut" : ""), fold, count), shut];
}
/* All projects: one heading per project (its folder), which folds everything in it ("collapsedFolders"); inside, its
   tasks by section, and its @ sub-groups with their own fold. A project with no tasks yet still shows, with + Add task. */
function vAllProjects(d) {
  const out = h("div", "ptree"), by = new Map(folioShown().map(f => [f.name, []]));
  for (const sec of d.projects)
    for (const p of sec.projects) {
      const f = p.folder || p.name;
      if (!by.has(f)) by.set(f, []);
      by.get(f).push({ sec, p });
    }
  const add = (n, f) => n.reduce((a, x) => a + f(x), 0);
  for (const [folder, items] of by) {
    if (d.filtered && !items.length) continue;
    const ps = items.map(x => x.p), ptot = add(ps, p => p.points.total);
    const count = `${add(ps, p => p.done)}/${add(ps, p => p.total)} done` + (ptot ? ` · ${add(ps, p => p.points.left)} of ${pts(ptot)} left` : "");
    const [fold, shut] = foldButton("collapsedFolders", folder, "project", [folder]);
    const head = colHead(fold, null);
    head.classList.add("fhead");
    head.firstChild.append(span("when", count));
    const backlog = ps.find(p => p.path) || d.targets.find(t => t.folder === folder);
    if (canArchive() && add(ps, p => p.done) && !d.filtered && backlog)   // Archive done: the project's whole backlog
      head.firstChild.append(archiveDoneButton({ line: null, path: backlog.path }));
    if (!d.filtered && backlog && ps.some(p => p.tasks.length > 1))     // sort every group in the backlog
      head.firstChild.append(sortButton({ line: 0, name: null, path: backlog.path }, folder, true));
    out.append(head);
    if (shut) { head.classList.add("shut"); continue; }
    const body = h("div", "lvl");                 // each level's contents are indented under its heading
    out.append(body);
    if (!items.length) {                          // no tasks yet: + Add task for the project itself
      const own = d.targets.find(t => t.folder === folder && t.name === folder);
      body.append(own ? addTaskRow(own) : h("div", "empty", "No tasks yet."));
      continue;
    }
    let lastSec = null, box = body;
    for (const { sec, p } of items) {
      if (sec !== lastSec) {
        box = body;
        if (sec.title) body.append(h("div", "subsec", sec.title, sec.when ? span("when", sec.when) : null), box = h("div", "lvl"));
      }
      lastSec = sec;
      let into = box;
      const key = folder + "\n" + (sec.title || "") + "\n" + p.name;
      if (p.name !== folder) {                     // an @ sub-group: its own heading and fold
        const effort = p.points.total ? ` · ${p.points.left} of ${pts(p.points.total)} left` : "";
        const [ph, pshut] = foldHead("collapsed", key, "group", [span("at", "@"), p.name], span("count", p.done + "/" + p.total + " done" + effort));
        if (canArchive() && p.done && !d.filtered) ph.append(archiveDoneButton(p));
        if (p.tasks.length > 1 && !d.filtered) ph.append(sortButton(p, "@" + p.name));
        box.append(ph);
        if (pshut) continue;
        box.append(into = h("div", "lvl"));
      }
      for (const n of p.notes) into.append(noteNode(n, 0));
      for (const t of p.tasks) into.append(treeNode(t, 0, key));
      into.append(addTaskRow(p));
    }
  }
  if (!out.children.length) out.append(d.filtered ? h("div", "empty", "No matching tasks.") : folioWelcome());
  return out;
}
function vProjects(d) {
  if (state.all && state.folio) return vAllProjects(d);
  const out = h("div", "ptree");
  for (const sec of d.projects) {
    const [sfold, sshut] = foldButton("collapsedSections", sec.title || "", "section", [sec.title || "Projects"]);
    const head = colHead(sfold, sec.when);
    if (sec.title) head.classList.add("fhead");    // the top level: stands out from the projects in it
    out.append(head);
    if (sshut) {                                   // folded: just the heading, with how many projects it holds
      head.classList.add("shut");
      head.firstChild.append(span("when", sec.projects.length + (sec.projects.length === 1 ? " project" : " projects")));
      continue;
    }
    const body = h("div", "lvl");                  // each level's contents are indented under its heading
    out.append(body);
    for (const p of sec.projects) {
      const effort = p.points.total ? ` · ${p.points.left} of ${pts(p.points.total)} left` : "";
      const label = p.folder && p.folder !== p.name ? [span("at", p.folder + " · @"), p.name] : [span("at", "@"), p.name];
      const [head, shut] = foldHead("collapsed", (sec.title || "") + "\n" + (p.folder ? p.folder + "\n" : "") + p.name, "project", label,
        span("count", p.done + "/" + p.total + " done" + effort));
      if (canArchive() && p.done && !d.filtered) head.append(archiveDoneButton(p));
      if (p.tasks.length > 1 && !d.filtered) head.append(sortButton(p, p.name === "(no project)" ? p.name : "@" + p.name));
      body.append(head);
      if (shut) continue;
      body.append(h("div", "lvl", ...p.notes.map(n => noteNode(n, 0)),
        ...p.tasks.map(t => treeNode(t, 0, (sec.title || "") + "\n" + p.name)), addTaskRow(p)));
    }
  }
  if (!out.children.length) out.append(d.filtered ? h("div", "empty", "No matching tasks.") : welcome());
  return out;
}
/* a project heading's sort button (2.0.19): moves its top-level tasks in the notes, done first, then in progress, then
   open (op "sort"; each keeps its subtasks and notes, and each group its order). `all`: every group in that backlog. */
const SORT_ICON = "M20 11a8 8 0 0 0-14.9-4M4 4v4h4M4 13a8 8 0 0 0 14.9 4M20 20v-4h-4";
const ALREADY_SORTED = "Already in order: done, in progress, then open.";
function sortButton(p, label, all) {
  const b = h("button", "ghost sorttasks", icon(SORT_ICON, 14));
  b.title = (all ? "Sort each group's tasks" : "Sort the tasks") + ": done first, then in progress, then open (moves them in the notes)";
  b.setAttribute("aria-label", "Sort " + label + "'s tasks by status");
  b.onclick = e => {
    e.stopPropagation();
    editTask({ line: p.line, title: p.name, path: p.path }, "sort", all ? "all" : "", b,
      `Sorted ${label}: done, in progress, then open.`);
  };
  return b;
}
function archiveDoneButton(p) {                  // a project heading's "Archive done": every finished task (and its subtasks)
  const b = h("button", "ghost archdone", "Archive done");
  b.title = "Move this project's finished tasks (done, with all their subtasks done) to the archive";
  b.onclick = e => {
    e.stopPropagation();
    pickCell(b, "Archive finished tasks to", archiveYears().map(y => ({ value: y, text: "Archive done to " + y })), null,
      y => archiveOp({ done: true, project_line: p.line || null }, p, y));   // (line null: the whole file)
  };
  return b;
}
function welcome() {                             // no notes yet
  if (state.folio) return folioWelcome();
  return h("div", "welcome", h("h2", "", editor.value.trim() ? "No projects or tasks found" : "No notes yet"),
    h("p", "", "Write tasks in Text mode, like  - finish proposal (KA) (m) Oct24"));
}

function vTimeline(d) {
  const tl = d.timeline, out = h("div");
  const doneTog = h("button", "ghost donetog" + (filt.done ? " on" : ""), filt.done ? "Hide done" : "Show done");   // 2.0.22: the Filter's "Show done tasks", at hand
  doneTog.title = filt.done ? "Hide the finished tasks" : "Show the finished tasks too (faded)";
  doneTog.setAttribute("aria-pressed", String(filt.done));
  doneTog.onclick = () => { fDone.checked = !filt.done; setFilt("done", !filt.done); };
  out.append(h("div", "tlbar", h("span", "tlkey", h("i", "kbar"), "dates", h("b", "kplan"), "planned"), doneTog));
  if (!tl.rows.length) out.append(h("div", "empty", d.filtered ? "Nothing scheduled matches." : "Nothing scheduled."));
  else {
    const head = h("tr", "", h("th", "", "Task"));
    for (const c of tl.columns) { const th = h("th", "m", c.head); th.title = c.start + " to " + c.end; head.append(th); }
    head.append(h("th", "", "When"));
    const table = h("table", "tl", head);
    for (const t of tl.rows) {
      const label = t.title + (t.assignees.length ? " (" + t.assignees.join(", ") + ")" : "");
      const nm = h("td", "name", h("span", "lead s-" + t.status, statusBox(t), span("proj", "@" + t.project), span("ttl", label)));
      nm.title = "@" + t.project + "  " + label;
      if (t.notable) nm.classList.add("notable");
      const tr = h("tr", (t.status === "done" ? "done" : "") + (t.held ? " held" : ""), nm);
      tr.dataset.line = t.line;
      t.bar.forEach((on, i) => {
        const prev = t.bar[i - 1], next = t.bar[i + 1];
        const cell = h("i", on ? "on" : "");
        if (on && !prev) cell.classList.add("s");           // round only the bar's two ends
        if (on && !next) cell.classList.add("e");
        const td = h("td", "c", cell);
        if (t.planned && t.planned[i]) {                    // a plan falls in this column: a mark over the track
          td.append(h("b", "pmark"));
          td.title = "planned " + t.plan_labels;
        }
        tr.append(td);
      });
      const plan = t.plan_labels ? "planned " + t.plan_labels : "";
      const w = t.span ? h("td", "w" + (t.overdue ? " late" : ""), (t.loose && t.span.how === "own" ? "~" + t.loose : t.span.label) + (t.overdue ? " · overdue" : ""))
        : h("td", "w plan", plan);                           // no date, only plans
      w.title = t.span ? t.span.label + (t.span.how === "parent" ? " (from its parent)" : t.span.how === "rollup" ? " (from its subtasks)" : "")
        + (plan ? " · " + plan : "") : plan;
      if (t.span && t.span.how !== "own") w.style.fontStyle = "italic";
      tr.append(w);
      table.append(tr);
    }
    out.append(h("div", "tlwrap", table));
  }
  if (tl.unscheduled.length) {
    out.append(h("h4", "grp", "Unscheduled"));
    for (const t of tl.unscheduled) out.append(taskNode(t, { project: true }));
  }
  if (d.targets.length) out.append(addTaskRow(null));
  return out;
}

function vPeople(d) {
  const out = h("div");
  for (const g of d.people) {
    const effort = sumPts(g.tasks);                // the tasks shown, so it follows the filters
    if (!out.children.length) out.append(colHead("People"));
    const [head, shut] = foldHead("collapsedPeople", g.name, "person", [g.name],
      span("count", tasksN(g.tasks.length) + (effort ? ", " + pts(effort) : "")));
    out.append(head);
    if (shut) continue;
    for (const t of g.tasks) out.append(taskNode(t, { project: true, span: true }));
    out.append(addTaskRow(null, g.name === "(unassigned)" ? "" : g.name));
  }
  if (!d.people.length) out.append(h("div", "empty", d.filtered ? "No matching tasks." : "No open tasks."));
  if (!d.people.length && d.targets.length) out.append(addTaskRow(null));
  return out;
}

function vUpcoming(d) {
  const u = d.upcoming, out = h("div", "", colHead(`Next ${u.days} days`, "to " + u.horizon));
  const group = (title, items, row) => {          // empty groups are left out
    if (!items.length) return;
    out.append(h("h4", "grp", title));
    for (const t of items) out.append(row(t));
  };
  group("Overdue", u.overdue, t => taskNode(t, { project: true, span: true }));
  group("In progress", u.doing, t => taskNode(t, { project: true, span: true }));
  group("Due soon", u.due, t => taskNode(t, { project: true, span: true }));
  group("Reminders", u.reminders, t => taskNode(t, { project: true, date: t.date, rem: "*" + t.spec }));
  group("Habits", u.habits || [], t => {          // 2.0.25: each habit's next day due; due today: its tick box (ticked stays here)
    const dueToday = t.due.length > 0, now = t.next === u.today.date, row = h("div", "urow");   // no data-line: its line is in habits.kf
    row.append(...[dueToday ? tickButton(t, u.today, true) : span("utick"), habitMark(), span("wt", t.title),
      span("wd", projLabel({ name: t.project, folder: t.folder }) + " · " + (t.every_label || "")),
      t.effort ? span("weff", t.effort.toUpperCase()) : null, span("unext" + (now ? " now" : ""), now ? "today" : (dueToday ? "next " : "") + t.next_label)].filter(Boolean));
    row.title = `${t.title}: ${t.every_label || ""}, ` + (dueToday && !now ? "done today; " : "") + `next ${now ? "today" : t.next_label}`
      + (t.effort ? ` · ${pts(t.points)} each time` : "");
    return row;
  });
  if (out.children.length === 1) out.append(h("div", "empty", d.filtered ? "Nothing matches in the next " + u.days + " days."
    : "Nothing due, overdue or in progress in the next " + u.days + " days."));
  if (d.targets.length) out.append(addTaskRow(null));
  return out;
}

/* ---------- Planner: plan tasks for a column (>Oct14 / >wk45 / >Nov / >T3 in the task's line, op "plan"), mark top
   priorities for the period (^wk45 / ^Nov / ^T3 / ^yr, op "priority"); the server groups them ---------- */
let dragged = null;                              // {t, via}: the task being dragged, and the plan its card stands for
const plansIn = (t, c, pl) => (t.plans || []).filter(p => PLAN_RANK[p.kind] <= PLAN_RANK[pl.column_kind] && c.start <= p.start && p.end <= c.end);
const inPeriod = (t, pl) => (t.plans || []).filter(p => p.start <= pl.end && p.end >= pl.start)   // earliest first
  .sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.end < b.end ? -1 : a.end > b.end ? 1 : 0);
function inColumn(t, c, pl) { return plansIn(t, c, pl).length > 0; }   // planned for this column (or a part of it)?
/* the plan edit for the columns ticked now (`chosen`, tokens) -> [value, what it does], or null if nothing changes */
function planChange(t, pl, chosen) {
  const cols = pl.columns.filter(c => c.ok), head = v => cols.find(c => c.token === v).head;
  const ticked = cols.filter(c => inColumn(t, c, pl)).map(c => c.token);
  const add = chosen.filter(v => !ticked.includes(v)), off = ticked.filter(v => !chosen.includes(v));
  if (!add.length && !off.length) return null;
  const remove = off.flatMap(v => plansIn(t, cols.find(c => c.token === v), pl).map(p => p.token));
  const both = xs => xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0];
  const says = [add.length && `planned for ${both(add.map(head))}`, off.length && `taken off ${both(off.map(head))}`].filter(Boolean).join("; ");
  return [{ add, remove, past: !inPeriod(t, pl).length }, says];   // not planned in this period yet: plans already past go too
}
/* The column list for a task: tick the columns (days, weeks, months, trimesters) to plan it for. `full` (a calendar card,
   2.1.11): the task's text, size and due date too, saved with the plan as one edit (op fields). The text is the
   server's `card`: the line without its size, date and plans, which have their own fields here (the server puts them
   back). `tab`, `apply`: from a task row. */
function planPick(cell, t, pl, { tab, full, apply } = {}) {
  const cols = pl.columns.filter(c => c.ok);
  const ticked = cols.filter(c => inColumn(t, c, pl)).map(c => c.token);
  const n = (t.plans || []).length, unit = COLUMN_UNIT[pl.column_kind];
  const opts = { tab, extra: n ? { text: n > 1 ? "Unplan all" : "Unplan", run: () => planTask(t, "", pl, "clear") } : null };
  let text = null, due = null, size = t.effort || "";
  const dueWas = t.date_text || "";
  const short = typeof t.card === "string", textWas = short ? t.card : t.text;   // a server before `card`: the whole line
  if (full && typeof t.text === "string") {      // a server started before title editing sends no `text`: the plan only
    text = h("input");
    text.type = "text"; text.value = textWas; text.placeholder = "task, like  draft report (KA)"; text.setAttribute("aria-label", "Task");
    const sizes = [...EFFORTS.map(([v, p]) => [v, v.toUpperCase(), pts(p)]), ["", "None", "no size"]].map(([v, label, tip]) => {
      const b = h("button", "", label);
      b.type = "button"; b.title = tip; b.setAttribute("aria-pressed", String(v === size));
      b.onclick = () => { size = v; for (const x of sizes) x.setAttribute("aria-pressed", String(x === b)); };
      return b;
    });
    due = h("input", "pdue");
    due.type = "text"; due.value = dueWas; due.placeholder = "Oct24, Oct23--26, ~Q1"; due.setAttribute("aria-label", "Due date (empty clears)");
    text.classList.add("ptext");
    opts.head = [h("div", "pedit", text, h("div", "pfields",           // labelled rows under the text: Size, Due
      span("plab", "Size"), h("div", "psize", ...sizes),
      span("plab", "Due"), due))];
    opts.dirty = () => (text.value.trim() && text.value.trim() !== textWas) || size !== (t.effort || "") || due.value.trim() !== dueWas;
    opts.ok = "Save";
  }
  pickMany(cell, `Plan for: tick one ${unit} or more`, cols.map(c => ({ value: c.token, text: c.head, note: c.today ? "now" : "" })), ticked,
    apply || (chosen => {
      const plan = planChange(t, pl, chosen), fields = {}, v = text && text.value.trim();
      if (v && v !== textWas) fields[short ? "card" : "text"] = v;
      if (text && size !== (t.effort || "")) fields.effort = size;
      if (due && due.value.trim() !== dueWas) fields.date = due.value.trim();
      if (!Object.keys(fields).length) return plan && editTask(t, "plan", plan[0], null, `"${t.title}": ${plan[1]}.`);
      if (plan) fields.plan = plan[0];
      const says = [(fields.card || fields.text) && "changed its text", "effort" in fields && (size ? `size ${size.toUpperCase()}` : "cleared its size"),
        "date" in fields && (fields.date ? `due ${fields.date}` : "cleared its date"), plan && plan[1]].filter(Boolean).join("; ");
      return editTask(t, "fields", fields, null, `"${t.title}": ${says}.`);
    }), opts);
}
function pickEffort(cell, t) {                   // the size list (XS … XL, None) under a calendar badge (op effort)
  pickCell(cell, "Effort", [...EFFORTS.map(([v, n]) => ({ value: v, text: v.toUpperCase(), note: pts(n), badge: true })),
    { value: "", text: "None" }], t.effort || "", v => {
    if (v === (t.effort || "")) return;
    editTask(t, "effort", v, null, v ? `Set the effort of "${t.title}" to ${v.toUpperCase()}.` : `Cleared the effort of "${t.title}".`);
  });
}
function effortBadge(t) {                        // a calendar item's size: the badge (or a faint "size"); click to change it
  const b = h("button", "weff", t.effort ? span("eff", t.effort.toUpperCase()) : span("add", "size"));
  b.title = t.effort ? `effort: ${pts(t.points)}. Click to change` : "Set effort: XS, S, M, L or XL";
  b.setAttribute("aria-label", b.title);
  b.onclick = e => { e.stopPropagation(); pickEffort(b, t); };
  return b;
}
function planTask(t, token, pl, how, via) {      // how: plan (from the backlog), copy (as well), move (via -> token), remove, clear
  const col = pl.columns.find(c => c.token === token), head = col ? col.head : token, title = `"${t.title}"`;
  if (col && !col.ok) return;
  if (how === "move" && (!via || !col)) how = "plan";
  if (how === "move") {
    if (plansIn(t, col, pl).some(p => p.token === via)) return;   // dropped where it already was
    return editTask(t, "plan", { from: via, to: token }, null, `Moved ${title} to ${head}.`);
  }
  if (how === "copy") return editTask(t, "plan", "+" + token, null, `Also planned ${title} for ${head}.`);
  if (how === "remove") {
    const p = (t.plans || []).find(x => x.token === token);
    return editTask(t, "plan", "-" + token, null, `Took ${title} off ${p ? p.label : token}.`);
  }
  if (how === "clear") return editTask(t, "plan", "", null, `Unplanned ${title}.`);
  editTask(t, "plan", token, null, `Planned ${title} for ${head}.`);
}
const STAR = { on: '<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6-4.4-4.2 6-.8z" fill="currentColor"/>',
  off: '<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6-4.4-4.2 6-.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' };
const starred = (t, pl) => t.priorities.some(p => p.kind === pl.star.kind && p.start === pl.star.start && p.end === pl.star.end);
function starButton(t, pl) {                     // ☆: a top priority for the period shown (^wk45, ^Nov, ^T3, ^yr)
  const on = starred(t, pl), b = h("button", "star" + (on ? " on" : ""));
  b.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">${on ? STAR.on : STAR.off}</svg>`;   // fixed markup
  b.title = on ? `Top priority for ${pl.star.label}. Click to unmark` : pl.star.ok ? `Make it a top priority for ${pl.star.label}`
    : pl.kind === "year" ? "Year priorities can be marked for this year only" : "Too far away to mark (the notes have no years)";
  b.setAttribute("aria-label", b.title); b.setAttribute("aria-pressed", String(on));
  b.disabled = !on && !pl.star.ok;
  b.onclick = e => {
    e.stopPropagation();
    editTask(t, "priority", (on ? "-" : "") + pl.star.token, b,
      on ? `"${t.title}" is no longer a top priority for ${pl.star.label}.` : `Made "${t.title}" a top priority for ${pl.star.label}.`);
  };
  return b;
}

/* The projects on the calendar (chips; remembered per browser as the ones taken off, "plannerHidden", so a new project
   shows up by itself). In a portfolio they are the project folders, otherwise the @ projects. */
const projKey = t => t.folder || t.project || t.name;
function planHidden() { try { return new Set(JSON.parse(store.get("plannerHidden", "[]"))); } catch (e) { return new Set(); } }
function setPlanHidden(set) { store.set("plannerHidden", JSON.stringify([...set])); plannerView(); }
function projectChips(d) {
  const names = state.folio && state.all ? folioShown().map(p => p.name) : [...new Set(d.targets.map(t => t.name))];
  if (names.length < 2) return null;
  const hidden = planHidden(), shown = names.filter(n => !hidden.has(n)), off = names.filter(n => hidden.has(n));
  const chips = shown.map(n => {
    const x = h("button", "", "×");
    x.title = `Take ${n} off the calendar`; x.setAttribute("aria-label", x.title);
    x.onclick = () => { hidden.add(n); setPlanHidden(hidden); };
    return h("span", "pchip", span("", n), x);
  });
  const box = h("div", "pchips", span("plabel", "On the calendar"), ...chips);
  if (off.length) {
    const add = h("select", "", h("option", "", "+ Add project"), ...off.map(n => h("option", "", n)));
    add.firstChild.value = ""; [...add.options].slice(1).forEach((o, i) => { o.value = off[i]; });
    add.setAttribute("aria-label", "Add a project to the calendar");
    add.onchange = () => { if (add.value) { hidden.delete(add.value); setPlanHidden(hidden); } };
    box.append(add);
    if (off.length > 1) {
      const all = h("button", "ghost", "Show all");
      all.onclick = () => setPlanHidden(new Set());
      box.append(all);
    }
  }
  return box;
}
function draggable(el, t, via, due) {            // via: the plan a card stands for (a backlog row has none); due: a date card
  el.draggable = true;
  el.addEventListener("dragstart", e => { dragged = { t, via, due }; e.dataTransfer.effectAllowed = "copyMove"; e.dataTransfer.setData("text/plain", t.title); });
  el.addEventListener("dragend", () => { dragged = null; });
}
const copying = e => e.altKey || e.shiftKey;     // ⌥/Alt or Shift while dropping a card: plan it there as well
function dropZone(el, onDrop) {
  el.addEventListener("dragover", e => {
    if (!dragged) return;
    e.preventDefault(); el.classList.add("over");
    e.dataTransfer.dropEffect = dragged.due || dragged.via && copying(e) ? "copy" : "move";
  });
  el.addEventListener("dragleave", e => { if (!el.contains(e.relatedTarget)) el.classList.remove("over"); });
  el.addEventListener("drop", e => { e.preventDefault(); el.classList.remove("over"); const d = dragged; dragged = null; if (d) onDrop(d, copying(e)); });
}
function weekItem(cls, t, w, extra, via) {      // a planned task: status, ☆, title (+ meta); a click opens the column list, drag moves it
  const body = h("span", "wbody", span("wt", t.title), ...extra);
  const due = cls === "wcard" && t.due;          // a date card (2.0.21): here because of its own date, not a plan
  const el = h("div", cls + " s-" + t.status + (t.notable ? " notable" : "") + (t.held ? " held" : "") + (due ? " due" : ""), statusBox(t), starButton(t, w), body);
  el.dataset.line = t.line;
  el.title = projLabel({ name: t.project, folder: t.folder }) + "  " + t.title + (due ? "  · due " + t.when : "") + (t.plan_labels ? "  · planned " + t.plan_labels : "")
    + "  (line " + t.line + ")" + (due ? "\nOn the calendar because of its date. Drag it to plan it for another day too (the date stays)"
    : via ? "\nDrag to move this day; hold ⌥/Alt or Shift to plan it there as well" : "");
  el.onclick = e => {
    if ($("viewPane").classList.contains("jump") || e.target.closest("button")) return;   // Edit alongside: the click jumps instead
    e.stopPropagation(); planPick(el, t, w, { full: true });   // 2.1.11: its text and size too
  };
  if (due) draggable(el, t, null, true);         // dropped on a column: planned there as well
  else draggable(el, t, via === undefined ? (inPeriod(t, w)[0] || {}).token : via);   // a line, not a card: its first plan here
  return el;
}
/* ---------- Habits (a project's habits.kf): tasks with a frequency (*daily, *weekdays, *weekly Mon, Wed, *monthly 1st).
   Ticking a day writes it in the habit's log note (-- done Nov02 Nov03, op "tick"); a day not yet come can't be ticked. ---------- */
const TICK = { on: '<rect x="2.5" y="2.5" width="13" height="13" rx="3.5" fill="currentColor"/><path d="M5.6 9.3l2.2 2.2 4.6-4.8" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  off: '<rect x="3" y="3" width="12" height="12" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.5"/>' };
function tickButton(t, day, due) {               // one habit on one day: ticked, to do (due), or extra (not due)
  const done = t.done.includes(day.date), b = h("button", "tick" + (done ? " on" : due ? " due" : " extra"));
  b.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${done ? TICK.on : TICK.off}</svg>`;   // fixed markup
  b.title = `${t.title}, ${day.head}: ` + (done ? "done. Click to untick" : day.future ? "not yet" : due ? "due. Click when done" : "not due (click to tick anyway)");
  b.setAttribute("aria-label", b.title); b.setAttribute("aria-pressed", String(done));
  b.disabled = day.future && !done || !!t.held;   // a held habit is paused
  if (t.held) b.title = `${t.title} is on hold`;
  b.onclick = e => {
    e.stopPropagation();
    editTask(t, "tick", (done ? "-" : "") + day.token, b, done ? `Unticked "${t.title}" for ${day.head}.` : `Ticked "${t.title}" for ${day.head}.`);
  };
  return b;
}
/* 2.0.25: a habit from a to b (ISO days): the days it was done, the days it counts for (due or ticked), and their
   points (its effort per day). The same rule as planner.habit_count. */
function habitCount(t, a, b) {
  const inr = x => x >= a && x <= b, done = new Set(t.done.filter(inr)), days = new Set([...done, ...t.due.filter(inr)]);
  return { done: done.size, days: days.size, pd: done.size * t.points, pt: days.size * t.points };
}
function habitsSum(hs, a, b) {                   // [points done, points due] of some habits from a to b
  return hs.reduce(([d, n], t) => { const c = habitCount(t, a, b); return [d + c.pd, n + c.pt]; }, [0, 0]);
}
const habitMark = () => { const e = span("hmark", "🔁"); e.title = "a habit (repeats)"; e.setAttribute("aria-label", "habit"); return e; };   // 2.0.25
const clip = (c, pl) => ({ start: c.start < pl.start ? pl.start : c.start, end: c.end > pl.end ? pl.end : c.end });   // a column inside the period
const habitsOf = (pl, c, on) => (pl.habits || []).filter(on).filter(t => habitCount(t, c.start, c.end).days);
function habitsIn(pl, c0, on) {                  // a Planner column's habits: ticks per day (Day, Week), or each one's count
  const c = clip(c0, pl), hs = habitsOf(pl, c, on);   // a month's first and last weeks: only their days in the month
  if (!hs.length) return null;
  const box = h("div", "whab");
  const effort = t => t.effort ? span("weff", t.effort.toUpperCase()) : null;
  if (pl.days.length) {
    for (const day of pl.days.filter(x => x.date >= c.start && x.date <= c.end))
      for (const t of hs) {
        const due = t.due.includes(day.date);
        if (!due && !t.done.includes(day.date)) continue;
        const row = h("div", "whrow" + (t.held ? " held" : ""), tickButton(t, day, due), habitMark(), span("wt", t.title),
          c.start !== c.end ? span("wd", day.head.split(" ")[0]) : null, effort(t));
        row.title = projLabel({ name: t.project, folder: t.folder }) + " · " + (t.every_label || "") + (t.effort ? ` · ${pts(t.points)} a day` : "");
        box.append(row);
      }
  } else {                                       // 2.0.25: Month, Season, Year: each habit, done of due here (11/12)
    for (const t of hs) {
      const n = habitCount(t, c.start, c.end), row = h("div", "whrow", habitMark(), span("wt", t.title), span("wd", `${n.done}/${n.days}`), effort(t));
      row.title = `${t.title} (${t.every_label || ""}): done ${n.done} of ${n.days} days here` + (t.points ? ` · ${n.pd}/${pts(n.pt)}` : "");
      box.append(row);
    }
  }
  return box.children.length ? box : null;
}
function vHabits(d) {
  const pl = d.planner, out = h("div", "habits");
  for (const y of pl.log_years) {               // last year's ticks: move them to the archive (on the user's click)
    const b = h("button", "", `Move ${y}'s ticks to the archive`);
    b.onclick = () => archiveOp({ habit_log: true }, null, y);
    out.append(h("div", "hbanner", span("", `Your habits still hold ticks from ${y}. `), b));
  }
  const table = h("div", "htable");
  table.style.setProperty("--ndays", pl.days.length);
  table.append(h("div", "hrow hhead", span("hname", "Habit"), span("hevery", "Every"), span("heff", "Effort"),
    ...pl.days.map(x => span("hday" + (x.today ? " today" : ""), x.head)), span("hcount", "Done"), span("", "")));
  for (const t of pl.habits) {
    const row = h("div", "hrow s-" + t.status + (t.notable ? " notable" : "") + (t.held ? " held" : ""));
    row.dataset.line = t.line; row.title = "line " + t.line;
    const name = span("hname", t.title);
    name.prepend(habitMark(), " ");
    name.onclick = e => {                          // the habit's text, like a task's title (Edit alongside: jump instead)
      if ($("viewPane").classList.contains("jump")) return;
      e.stopPropagation();
      editCell(name, "habit, like  stretch (KA) *daily", t.text, v => { v = v.trim(); if (v && v !== t.text) editTask(t, "text", v, null, `Changed "${t.title}".`); }, false, true);
    };
    const every = cellButton("hevery", "How often", t.every.length ? `${t.every_label}. Click to change` : "Set how often it repeats",
      [t.every.length ? span("t", t.every_label) : span("add", "Set")],
      cell => editCell(cell, "daily, weekdays, weekly Mon, Wed, monthly 1st", t.every.join(", "),
        v => { v = v.trim(); if (v !== t.every.join(", ")) editTask(t, "every", v, null, v ? `"${t.title}" repeats ${v} now.` : `"${t.title}" doesn't repeat now.`); }, true));
    const size = cellButton("heff mid", "Set effort", t.effort ? `effort: ${pts(t.points)} each time. Click to change` : "Set effort: XS, S, M, L or XL (counts each day it's due)",
      [t.effort ? span("eff", t.effort.toUpperCase()) : span("add", "+")],
      cell => pickCell(cell, "Effort", [...EFFORTS.map(([v, n]) => ({ value: v, text: v.toUpperCase(), note: pts(n), badge: true })),
        { value: "", text: "None" }], t.effort || "", v => { if (v !== (t.effort || ""))
          editTask(t, "effort", v, null, v ? `Set the effort of "${t.title}" to ${v.toUpperCase()}.` : `Cleared the effort of "${t.title}".`); }));
    const due = pl.days.filter(x => t.due.includes(x.date) && !x.future).length;
    const done = pl.days.filter(x => t.done.includes(x.date)).length;
    row.append(name, every, size, ...pl.days.map(x => h("span", "hday" + (x.today ? " today" : ""), tickButton(t, x, t.due.includes(x.date)))),
      span("hcount", t.every.length ? `${done}/${due}` : ""), moreCell(t));
    table.append(row);
  }
  if (!pl.habits.length) table.append(h("div", "empty", "No habits yet: add one below, like  stretch  every  daily."));
  out.append(table);
  out.append(addHabitRow(d));
  return out;
}
function addHabitRow(d) {                        // + Add habit: a title and how often (the server writes the line)
  const own = d.targets[0], btn = h("button", "addtask", span("plus", "+"), "Add habit");
  btn.dataset.key = "habit";
  const row = h("div", "addrow", btn);
  btn.onclick = () => {
    const title = h("input"), every = h("input", "fevery"), list = h("datalist");
    title.type = every.type = "text"; title.placeholder = "new habit"; every.placeholder = "every: daily";
    title.setAttribute("aria-label", "New habit"); every.setAttribute("aria-label", "How often");
    list.id = "everyList";
    for (const v of ["daily", "weekdays", "weekly Mon", "weekly Mon, Wed, Fri", "weekly Sat", "monthly 1st"]) { const o = h("option"); o.value = v; list.append(o); }
    every.setAttribute("list", "everyList");
    const form = h("div", "addform", title, every, list);
    let closed = false;
    const cancel = () => { if (!closed) { closed = true; form.replaceWith(btn); } };
    form.addEventListener("focusout", () => setTimeout(() => { if (!form.contains(document.activeElement)) cancel(); }));
    form.onkeydown = e => {
      e.stopPropagation();
      if (e.key === "Escape") { cancel(); btn.focus(); }
      else if (e.key === "Enter") {
        e.preventDefault();
        const v = title.value.trim(), ev = every.value.trim();
        cancel();
        if (!v || !own) return;
        editTask({ line: own.line, title: own.name }, "task", ev ? { title: v, every: ev } : v, null, `Added the habit "${v}".`)
          .then(ok => { const again = plannerBody.querySelector('.addtask[data-key="habit"]'); if (again && ok) again.click(); });
      }
    };
    btn.replaceWith(form);
    title.focus();
  };
  return row;
}
/* starred (☆ for the period shown) first: in a list, and a backlog's starred task with its subtasks under it */
const starFirst = (tasks, pl) => [...tasks.filter(t => starred(t, pl)), ...tasks.filter(t => !starred(t, pl))];
function starBlocksFirst(items, pl) {
  const top = [], rest = [];
  for (let i = 0; i < items.length; i++) {
    const t = items[i];
    if (!starred(t, pl)) { rest.push(t); continue; }
    let j = i + 1;
    while (j < items.length && items[j].depth > t.depth) j++;
    for (const x of items.slice(i, j)) top.push({ ...x, depth: x.depth - t.depth });
    i = j - 1;
  }
  return [...top, ...rest];
}
const groupsStarFirst = (groups, pl) => [...groups.filter(g => g.tasks.some(t => starred(t, pl))), ...groups.filter(g => !g.tasks.some(t => starred(t, pl)))];
/* copy a column's tasks (2.0.24): each task's line as written in the notes (without its indentation), one per line */
async function copyTasks(tasks, head) {
  const seen = new Set(), lines = [];
  for (const t of tasks) {
    const k = (t.path || "") + ":" + t.line;
    if (seen.has(k) || !t.raw) continue;
    seen.add(k); lines.push(t.raw);
  }
  if (!lines.length) { state.msg = { text: "To copy tasks, restart the server (python3 planner.py --serve).", bad: true }; return showToast(); }
  const text = lines.join("\n") + "\n";
  let ok = true;
  try { await navigator.clipboard.writeText(text); }
  catch (e) {                                    // no clipboard API: the old way
    const ta = h("textarea"); ta.value = text; ta.style.cssText = "position: fixed; opacity: 0";
    document.body.append(ta); ta.select();
    try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
    ta.remove();
  }
  state.msg = ok ? { text: `Copied ${tasksN(lines.length)} from ${head}.` } : { text: "Couldn't copy to the clipboard.", bad: true };
  showToast();
}
/* on hold (2.0.20): hidden from the Planner unless "Show on hold" is on (remembered per browser, "showHeld") */
const showHeld = () => store.get("showHeld", "0") === "1";
function withoutHeld(pl) {                       // -> [planner data without held tasks, how many tasks were left out]
  const gone = new Set(), keep = t => !t.held || (gone.add(t.path + ":" + t.line), false);
  const groups = gs => gs.map(g => ({ ...g, tasks: g.tasks.filter(keep) })).filter(g => g.tasks.length);
  const out = { ...pl, columns: pl.columns.map(c => ({ ...c, tasks: c.tasks.filter(keep) })), projects: groups(pl.projects),
    backlog: groups(pl.backlog), priorities: pl.priorities.filter(keep) };
  return [out, gone.size];
}
function heldToggle(n) {
  const on = showHeld(), b = h("button", "ghost heldtog" + (on ? " on" : ""), on ? "Hide on hold" : `Show on hold (${n})`);
  b.title = on ? "Hide the tasks on hold" : "Show the tasks on hold, greyed";
  b.setAttribute("aria-pressed", String(on));
  b.onclick = () => { store.set("showHeld", on ? "0" : "1"); plannerView(); };
  return b;
}
function plannerShown(d) {                      // the Planner as shown: hold, the work week; -> [planner data, held left out]
  const [pl0, nHeld] = showHeld() ? [d.planner, (d.planner.backlog.flatMap(g => g.tasks).concat(d.planner.projects.flatMap(g => g.tasks)))
    .filter(t => t.held).length] : withoutHeld(d.planner);
  return [pl0.kind === "week" && workWeek() ? { ...pl0, columns: pl0.columns.filter(c => !weekend(c)) } : pl0, nHeld];   // work week: no Sat/Sun
}
function vPlanner(d) {
  if (!d.targets.length && !d.filtered) return welcome();   // no notes yet
  const [pl, nHeld] = plannerShown(d);
  const out = h("div"), hidden = planHidden(), on = t => !hidden.has(projKey(t));
  const unit = PLAN_UNIT[pl.kind], where = pl.kind === "day" ? (pl.current ? "today" : pl.label) : pl.current ? "this " + unit : pl.label;
  const starWhere = pl.star.kind === pl.kind ? where : pl.current ? "this week" : "the week of " + pl.star.label;   // a day's are its week's
  const chips = projectChips(d) || (nHeld || showHeld() ? h("div", "pchips") : null);
  if (chips) out.append(chips);
  if (nHeld || showHeld()) chips.append(heldToggle(nHeld));
  const meta = (t, c) => { const p = (t.plans || []).find(x => x.token === t.via);   // a plan finer than the column: say which
    const dueWhen = t.due ? " · due" + (c.start === c.end && t.span && t.span.start === t.span.end ? "" : " " + t.when) : "";
    const text = projLabel({ name: t.project, folder: t.folder }) + (p && p.kind !== pl.column_kind ? " · " + p.label : "") + dueWhen;
    return h("span", "wmeta", ...(t.effort ? [effortBadge(t), text] : [text, effortBadge(t)])); };   // the size badge first
  const where1 = t => !inPeriod(t, pl).length ? "due " + t.when : [...new Set(inPeriod(t, pl).map(p => { const c = pl.columns.find(x => plansIn(t, x, pl).includes(p));
    return c && p.kind === pl.column_kind ? (pl.kind === "day" ? "" : c.head.split(" ")[0]) : p.label; }))].filter(Boolean).join(", ");
  const prios = pl.priorities.filter(on);         // Top priorities for exactly this period
  const top = h("div", "wprio", h("h4", "grp", "Top priorities", span("when", " " + starWhere)));
  if (prios.length) top.append(...prios.map(t => weekItem("wline", t, pl, [effortBadge(t), span("wd", projLabel({ name: t.project, folder: t.folder }))])));
  else top.append(h("div", "wempty", pl.star.ok ? `Mark a task with ☆ to make it a top priority for ${starWhere}.`
    : pl.kind === "year" ? "Year priorities can be marked for this year only." : "Too far away to mark priorities (the notes have no years)."));
  out.append(top);
  const days = h("div", "wdays");
  days.style.setProperty("--ncols", pl.columns.length);   // the stylesheet stacks them in a narrow pane
  for (const c of pl.columns) {
    const shown = starFirst(c.tasks.filter(on), pl);
    const head = h("div", "whead", span("", c.head + (c.today ? " · now" : "")));
    if (shown.length) {                            // 2.0.24: click the heading to copy its tasks' lines, as written
      head.classList.add("copyable");
      head.title = `Copy the ${tasksN(shown.length)} here, as written in the notes`;
      head.onclick = e => { e.stopPropagation(); copyTasks(shown, c.head); };
    }
    const col = h("div", "wday" + (c.today ? " today" : "") + (c.ok ? "" : " off"), head);
    col.title = c.ok ? `${c.start} to ${c.end}: plan with >${c.token}` : "Too far away to plan here (the notes have no years)";
    for (const t of shown) col.append(weekItem("wcard", t, pl, [meta(t, c)], t.via));
    const hab = habitsIn(pl, c, on);
    if (hab) col.append(hab);
    const cc = clip(c, pl), [hd, ht] = habitsSum(habitsOf(pl, cc, on), cc.start, cc.end);
    if (shown.length || ht) {                      // 2.0.24: effort done / planned in this column (every card shown, and
      const total = sumPts(shown) + ht, done = sumPts(shown.filter(t => t.status === "done")) + hd;   // 2.0.25: habits per day)
      head.append(span("wpts", `${done}/${pts(total)}`));
      head.title += ` · ${pts(done)} done of ${pts(total)} here` + (ht ? ` (habits ${hd}/${pts(ht)})` : "");
    }
    if (c.ok && d.targets.length) col.append(addTaskRow(null, "", c));   // a new task, planned for this column
    if (c.ok) dropZone(col, (d, copy) => planTask(d.t, c.token, pl, d.due ? "copy" : !d.via ? "plan" : copy ? "copy" : "move", d.via));
    days.append(col);
  }
  const side = h("div", "wside", h("h4", "grp", where[0].toUpperCase() + where.slice(1)));
  const sideTotal = side.firstChild;                // 2.0.24: the period's effort done / planned, each task once (filled below)
  const groups = groupsStarFirst(pl.projects.filter(g => !hidden.has(projKey(g))), pl);
  for (const g of groups) {
    const total = sumPts(g.tasks), done = sumPts(g.tasks.filter(t => t.status === "done"));   // the tasks shown (follows the filters)
    const sum = h("div", "wsum", `${done}/${pts(total)}`);
    sum.title = `${pts(done)} done of ${pts(total)} planned`;
    side.append(h("div", "wproj", h("div", "wpname", projLabel(g)),
      ...starFirst(g.tasks, pl).map(t => weekItem("wline", t, pl, [effortBadge(t), span("wd", where1(t))])),
      sum));
  }
  if (!groups.length) side.append(h("div", "wempty", d.filtered ? "Nothing planned matches." : "Nothing planned yet."));
  // 2.0.25: the habits over the columns shown (a work week: Mon-Fri), each one's days done of due, and their effort
  const span0 = pl.columns.length ? clip({ start: pl.columns[0].start, end: pl.columns[pl.columns.length - 1].end }, pl) : null;
  const habs = span0 ? habitsOf(pl, span0, on) : [];
  const [hd, ht] = habitsSum(habs, span0 && span0.start, span0 && span0.end);
  if (habs.length) {
    const box = h("div", "wproj whabs", h("div", "wpname", "Habits"));
    for (const t of habs) {
      const n = habitCount(t, span0.start, span0.end);
      const row = h("div", "whrow" + (t.held ? " held" : ""), habitMark(), span("wt", t.title), span("wd", `${n.done}/${n.days}`),
        t.effort ? span("weff", t.effort.toUpperCase()) : null);
      row.title = `${projLabel({ name: t.project, folder: t.folder })} · ${t.every_label || ""}: done ${n.done} of ${n.days} days`
        + (t.points ? ` · ${n.pd}/${pts(n.pt)}` : "");
      box.append(row);
    }
    if (ht) { const sum = h("div", "wsum", `${hd}/${pts(ht)}`); sum.title = `${pts(hd)} done of ${pts(ht)} in habits`; box.append(sum); }
    side.append(box);
  }
  if (groups.length || ht) {
    const all = groups.flatMap(g => g.tasks), total = sumPts(all) + ht, done = sumPts(all.filter(t => t.status === "done")) + hd;
    const e = span("wtotal", `${done}/${pts(total)}`);
    e.title = `${pts(done)} done of ${pts(total)} planned for ${where}` + (ht ? ` (habits ${hd}/${pts(ht)})` : "");
    sideTotal.append(e);
  }
  out.append(h("div", "wtop", days, side));
  const back = h("div", "wback", colHead("Backlog", `open tasks not planned or due ${where.startsWith("this") || where === "today" ? "" : "in "}${where}`, true));
  const bgroups = groupsStarFirst(pl.backlog.filter(g => !hidden.has(projKey(g))), pl);
  for (const g of bgroups) {                     // each project folds, as in Projects ("collapsedBacklog"; open while filtering)
    const n = g.tasks.length, [head, shut] = foldHead("collapsedBacklog", (g.folder || "") + "\n" + (g.path || "") + "\n" + g.name, "project",
      g.folder && g.folder !== g.name ? [span("at", g.folder + " · @"), g.name] : [span("at", "@"), g.name],
      span("count", `${n} open task${n === 1 ? "" : "s"}`));
    back.append(head);
    if (shut) continue;
    for (const t of starBlocksFirst(g.tasks, pl)) {   // drag by the title side (the row's inputs stay selectable)
      const row = taskNode(t, { depth: t.depth, week: pl });
      draggable(row.querySelector(".lead"), t, null);
      back.append(row);
    }
    back.append(addTaskRow(g));                   // like Projects: a new task at the end of this project
  }
  if (!bgroups.length) back.append(h("div", "empty", hidden.size && !groups.length && !bgroups.length ? "No projects on the calendar: add one above."
    : d.filtered ? "No matching open tasks." : `Every open task is planned or due ${where.startsWith("this") || where === "today" ? "" : "in "}${where}.`));
  if (d.targets.length) back.append(addTaskRow(null));   // any project (one with nothing in the backlog, too)
  dropZone(back, d => d.via && planTask(d.t, d.via, pl, "remove"));   // drop a card here: take that plan off
  out.append(back);
  return out;
}

/* ---------- Print the Planner (2.0.27): the period shown on one landscape page, to print or save as a PDF.
   It follows what the Planner shows (filters, the projects on the calendar, the work week, on hold) and only reads
   the data; the notes in the app stay the truth, the paper is a copy to keep beside you. ---------- */
const printBtn = h("button", "ghost printbtn", icon("M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M7 14h10v7H7z"));
printBtn.title = "Print this plan on one page (or save it as a PDF)"; printBtn.setAttribute("aria-label", printBtn.title);
printBtn.onclick = () => printPlanner();
wbox.append(printBtn);
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const isoDay = iso => new Date(iso + "T12:00:00");
function printHead(c, pl) {                      // -> [name, dates] of a column: Monday / Oct 12, Sat/Sun / Oct 17-18
  if (pl.kind !== "week" && pl.kind !== "day") return [c.head, ""];
  const a = isoDay(c.start), b = isoDay(c.end);
  if (c.start === c.end) return [DAY_LONG[a.getDay()], `${MON3[a.getMonth()]} ${a.getDate()}`];
  return ["Sat/Sun", `${MON3[a.getMonth()]} ${a.getDate()}-` + (b.getMonth() !== a.getMonth() ? MON3[b.getMonth()] + " " : "") + b.getDate()];
}
function printSheet(d) {
  const [pl] = plannerShown(d), hidden = planHidden(), on = t => !hidden.has(projKey(t));
  const unit = PLAN_UNIT[pl.kind], cols = pl.columns, n = cols.length;
  const title = pl.kind === "week" ? `Week ${pl.index}` : pl.kind === "day" ? DAY_LONG[isoDay(pl.start).getDay()] : pl.label;
  const sub = pl.kind === "week" ? `${pl.label}, ${pl.year}` + (workWeek() ? " · work week" : "") : pl.kind === "day" ? pl.label.replace(/^\w+ /, "") + ", " + pl.year : "";
  const box = t => span("pbox" + (t.status === "done" ? " on" : t.status === "doing" ? " half" : ""));
  const eff = t => t.effort ? span("peff", t.effort.toUpperCase()) : null;
  const item = (t, meta, mark) => h("div", "pitem" + (t.status === "done" ? " done" : "") + (t.held ? " held" : "") + (t.notable ? " notable" : ""),
    box(t), mark || null, h("span", "pt", t.title, meta ? span("pm", meta) : ""), eff(t));   // the note goes under the title
  const cell = (cls, ...kids) => h("div", "pcell " + cls, ...kids.filter(Boolean));
  const grid = h("div", "pgrid");
  grid.style.setProperty("--n", n);
  // heading row: the columns, today's tinted
  grid.append(cell("pcorner"), ...cols.map(c => { const [a, b] = printHead(c, pl);
    return cell("phead" + (c.today ? " today" : ""), span("pday", a), b ? span("pdate", b) : null); }));
  const rows = [];                               // [label, kind] per body row, for the grid's row sizes
  // habits: a tick box per day it's due (Week, Day), or each one's days in the column (Month, Season, Year)
  const anyHabits = cols.some(c => habitsOf(pl, clip(c, pl), on).length);
  if (anyHabits) {
    grid.append(cell("plabel phab", span("", "Habits")));
    for (const c0 of cols) {
      const c = clip(c0, pl), hs = habitsOf(pl, c, on), out = cell("phabs" + (c0.today ? " today" : ""));
      if (pl.days.length) {
        for (const day of pl.days.filter(x => x.date >= c.start && x.date <= c.end))
          for (const t of hs) {
            const due = t.due.includes(day.date);
            if (due || t.done.includes(day.date))
              out.append(item({ ...t, status: t.done.includes(day.date) ? "done" : "open" }, c.start !== c.end ? day.head.split(" ")[0] : "", span("pmark", "🔁")));
          }
      } else for (const t of hs) { const k = habitCount(t, c.start, c.end);
        out.append(h("div", "pitem", span("pmark", "🔁"), span("pt", t.title), span("pm", `__/${k.days}`), eff(t))); }
      grid.append(out);
    }
    rows.push("auto");
  }
  // a row per project on the calendar with something planned or due here
  const keys = [...new Set([...pl.projects.map(projKey), ...cols.flatMap(c => c.tasks.map(projKey))])].filter(k => !hidden.has(k));
  const sideGroups = [];
  for (const k of keys) {
    grid.append(cell("plabel", span("", k)));
    for (const c of cols) {
      const ts = starFirst(c.tasks.filter(t => projKey(t) === k), pl), out = cell(c.today ? "today" : "");
      for (const t of ts) {
        const p = (t.plans || []).find(x => x.token === t.via);
        const meta = [t.folder && t.project !== t.folder ? "@" + t.project : "", p && p.kind !== pl.column_kind ? p.label : "",
          t.due ? "due" + (c.start === c.end && t.span && t.span.start === t.span.end ? "" : " " + t.when) : ""].filter(Boolean).join(" · ");
        out.append(item(t, meta, starred(t, pl) ? span("pstar", "★") : null));
      }
      grid.append(out);
    }
    rows.push("P");                              // a project row: its room to write in is set by fitSheet
    const gs = pl.projects.filter(g => projKey(g) === k), all = gs.flatMap(g => g.tasks);
    const inCol = new Set(cols.flatMap(c => c.tasks).map(t => t.path + ":" + t.line));
    sideGroups.push([k, all.filter(t => !inCol.has(t.path + ":" + t.line)), sumPts(all.filter(t => t.status === "done")), sumPts(all)]);
  }
  // a free row to write in
  grid.append(cell("plabel pother", span("", "Other")), ...cols.map(c => cell(c.today ? "today" : "")));
  rows.push("minmax(0.55in, 1fr)");
  grid.dataset.rows = ["auto", ...rows].join(" ");
  // the side panel: the period, top priorities, what's planned for the whole period, habits, effort, notes
  const side = h("div", "pside");
  side.append(h("div", "ptitle", span("pbig", title), sub ? span("psub", sub) : null));
  const prios = pl.priorities.filter(on), proj = t => keys.length > 1 ? projKey(t) : "";
  side.append(h("div", "psec", h("div", "psh", "Top priorities ", span("pstar", "★")),   // and lines to add a few by hand
    ...prios.map(t => item(t, proj(t))), ...Array.from({ length: Math.max(1, 3 - prios.length) }, () => h("div", "pline"))));
  const loose = sideGroups.flatMap(g => g[1]);    // planned for the whole period, not one column (>wk42 in a week)
  if (loose.length) side.append(h("div", "psec", h("div", "psh", "Any time " + (pl.kind === "day" ? "today" : "this " + unit)),
    ...loose.map(t => item(t, proj(t)))));
  const span0 = cols.length ? clip({ start: cols[0].start, end: cols[n - 1].end }, pl) : null;
  const habs = span0 ? habitsOf(pl, span0, on) : [];
  const [, ht] = habitsSum(habs, span0 && span0.start, span0 && span0.end);
  if (habs.length) side.append(h("div", "psec", h("div", "psh", "Habits"),
    ...habs.map(t => { const k = habitCount(t, span0.start, span0.end);
      return h("div", "pitem", span("pmark", "🔁"), span("pt", t.title), span("pm", `__/${k.days}`), eff(t)); })));
  const effort = h("div", "psec peffort", h("div", "psh", "Effort"));
  for (const [k, , , total] of sideGroups) if (total) effort.append(h("div", "prow", span("", k), span("pn", `___/${total}`)));
  if (ht) effort.append(h("div", "prow", span("", "Habits"), span("pn", `___/${ht}`)));
  const total = sideGroups.reduce((s, g) => s + g[3], 0) + ht;
  effort.append(h("div", "prow ptot", span("", "Done of planned"), span("pn", `___/${pts(total)}`)));
  side.append(effort, h("div", "psec pnotes", h("div", "psh", "Notes"), ...Array.from({ length: 40 }, () => h("div", "pline"))));   // clipped to the room left
  // the top and the foot
  const scope = state.folio ? (scopeName() || "All projects") : (state.file && state.file.name) || "";
  const head = h("div", "phdr", h("span", "pbrand", h("b", "", "KAFEEN"), " Planner"), scope ? span("pscope", scope) : null,
    span("pprinted", "Printed " + (d.today ? fmtIso(d.today) : "")));
  const foot = h("div", "pfoot",
    h("div", "pq", span("", "Top lesson of last " + unit + ":"), h("span", "pfill")),
    h("div", "pq", span("", "Top priority this " + unit + ":"), h("span", "pfill")),
    span("pkey", "Effort: XL 8 · L 5 · M 3 · S 2 · XS 1 pts   ☐ open  ◪ in progress  ☑ done  ★ top priority"));
  return h("div", "psheet", head, h("div", "pmain", grid, side), foot);
}
const fmtIso = iso => { const a = isoDay(iso); return `${DAY_LONG[a.getDay()].slice(0, 3)} ${MON3[a.getMonth()]} ${a.getDate()}`; };
function fitSheet(sheet) {                       // fit on the page: first less room to write in each project row, then smaller type
  const grid = sheet.querySelector(".pgrid"), over = () => [sheet, grid, sheet.querySelector(".pside")].some(e => e.scrollHeight > e.clientHeight + 1);
  let room = 1.4, fz = 9;
  const set = () => { grid.style.gridTemplateRows = grid.dataset.rows.replace(/\bP\b/g, `minmax(${room.toFixed(2)}in, auto)`); sheet.style.fontSize = fz + "pt"; };
  set();
  while (over() && room > 0.45) { room -= 0.1; set(); }
  while (over() && fz > 5) { fz -= 0.25; set(); }
}
function printPlanner() {
  if (!state.data || !state.data.planner) return;
  document.querySelectorAll(".psheet").forEach(e => e.remove());
  const sheet = printSheet(filtered(state.data)), was = document.title;
  document.body.append(sheet);
  fitSheet(sheet);
  document.title = "Plan " + state.data.planner.label.replace(/\s+/g, " ");   // the PDF's file name
  const done = () => { sheet.remove(); document.title = was; window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
}

/* ---------- markdown (small, safe: everything is escaped before any tag is added) ---------- */
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function inline(s) {
  s = esc(s);
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => "\u0000" + (codes.push("<code>" + c + "</code>") - 1) + "\u0000");
  s = s.replace(/!?\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
       .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => "<strong>" + (a || b) + "</strong>")
       .replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?!\w)|(^|[^\w_])_([^_\s][^_]*?)_(?!\w)/g,
                (m, p1, a, p2, b) => (p1 ?? p2) + "<em>" + (a || b) + "</em>")
       .replace(/~~(.+?)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[+i]);
}
function markdown(src) {
  const lines = src.replace(/\r\n?/g, "\n").split("\n"), out = [];
  let i = 0;
  const isBlock = l => /^(#{1,6}\s|```|>|\s*([-*+]|\d+\.)\s|(-{3,}|\*{3,})\s*$|\|)/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if (/^```/.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++; out.push("<pre><code>" + esc(buf.join("\n")) + "</code></pre>");
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) {
      out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++;
    } else if (/^(-{3,}|\*{3,})\s*$/.test(l)) { out.push("<hr>"); i++; }
    else if (/^>/.test(l)) {
      const buf = [];
      while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push("<blockquote>" + markdown(buf.join("\n")) + "</blockquote>");
    } else if (/^\|/.test(l) && /^\|?\s*:?-+/.test(lines[i + 1] || "")) {
      const row = r => r.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      let t = "<table><tr>" + row(l).map(c => "<th>" + inline(c) + "</th>").join("") + "</tr>"; i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) t += "<tr>" + row(lines[i++]).map(c => "<td>" + inline(c) + "</td>").join("") + "</tr>";
      out.push(t + "</table>");
    } else if (/^\s*([-*+]|\d+\.)\s/.test(l)) {
      const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s/.test(lines[i])) items.push(lines[i++]);
      out.push(list(items));
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !(buf.length && isBlock(lines[i]))) buf.push(lines[i++]);
      out.push("<p>" + buf.map(inline).join("<br>") + "</p>");
    }
  }
  return out.join("\n");
}
function list(items) {                                  // nested by indent (tab = 4 spaces)
  const parse = l => { const m = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(l.replace(/\t/g, "    ")); return { d: m[1].length, ord: /\d/.test(m[2]), text: m[3] }; };
  const rows = items.map(parse);
  let pos = 0;
  function build(depth) {
    const ord = rows[pos].ord;
    const tasks = rows[pos] && /^\[[ xX]\]\s/.test(rows[pos].text);
    let html = `<${ord ? "ol" : "ul"}${tasks ? ' class="tasks"' : ""}>`;
    while (pos < rows.length && rows[pos].d >= depth) {
      if (rows[pos].d > depth) { html = html.replace(/<\/li>$/, "") + build(rows[pos].d) + "</li>"; continue; }
      let text = rows[pos++].text, box = "";
      const c = /^\[([ xX])\]\s+(.*)$/.exec(text);
      if (c) { box = `<input type="checkbox" disabled${c[1] === " " ? "" : " checked"}> `; text = c[2]; }
      html += "<li>" + box + inline(text) + "</li>";
    }
    return html + `</${ord ? "ol" : "ul"}>`;
  }
  return build(rows[0].d);
}

/* ---------- portfolio (python planner.py --serve: the Projects folder): the drawer, project pages and All projects ----------
   The logo opens a drawer: All projects (the views over every project's backlog), then the projects. A project
   shows its Quick note, Backlog, Notes (sections and pages, like OneNote), Habits and Archive. Each is a file in the
   project's folder, opened in the text box (autosaved, drafts, conflicts). All projects has no
   text box: the server reads every backlog and edits the task's own file (version-checked). The page shown last is
   remembered in "folioActive" ("" = All projects); open projects in "folioOpen". */
const FOLIO_FILES = [["quicknote", "Quick note", "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"],
  ["backlog", "Backlog", "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"]];
const HABITS_ICON = "M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3";
const NOTES_ICON = "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5";
const ARCHIVE_ICON = "M21 8v13H3V8M1 3h22v5H1zM10 12h4";
const ALL_ICON = "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z";
const PLANNER_ICON = "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z";
/* Planner mode exists for a project's Backlog and its Archive, and Habits (its page of tick boxes is drawn in that mode).
   Everything else (the Quick note, notes pages) opens in Markdown if it is a .md, else in Text, with Planner greyed out. */
const pageHasPlanner = path => /^[^/]+\/(backlog\.kf|habits\.kf|archive\/\d{4}\.kf)$/.test(path);
const plannerOK = () => !state.folio || state.all || !state.file || pageHasPlanner(state.file.path);
const modeOf = path => pageHasPlanner(path) ? "planner" : /\.(md|markdown)$/i.test(path) ? "markdown" : "plain";
const extOf = p => ((/\.([^./]+)$/.exec(p) || [])[1] || "").toLowerCase();
const folioName = () => state.folio && state.file ? state.file.path.split("/")[0] : null;   // tasks before any @ belong to it
const archiveYear = () => {                       // an archive page's year: its dates are read in that year
  const m = state.folio && !state.all && state.file && /^[^/]+\/archive\/(\d{4})\.kf$/.exec(state.file.path);
  return m ? +m[1] : null;
};
const projLabel = p => (p.folder && p.folder !== p.name ? p.folder + " · " : "") + "@" + p.name;

const drawer = h("aside", "drawer"), scrim = h("div", "scrim"), dNav = h("nav", "dnav"), dQ = h("input");
const dClose = h("button", "ghost", "×"), dTitle = h("b"), dMenu = h("div", "menu dmenu hidden");
dQ.type = "search"; dQ.placeholder = "Find a project"; dQ.setAttribute("aria-label", "Find a project");
dClose.title = "Close (Esc)"; dClose.setAttribute("aria-label", dClose.title);
const dNew = h("button", "", "+ New project");
drawer.setAttribute("role", "dialog"); drawer.setAttribute("aria-label", "Projects");
drawer.append(h("div", "dhead", dTitle, dClose), h("label", "dsearch", icon("M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5", 14), dQ),
  dNav, h("div", "dfoot", dNew));
document.body.append(scrim, drawer);
pops.push(open => { if (!open) { dMenu.classList.add("hidden"); const b = dMenu.parentNode && dMenu.parentNode.querySelector(".dmore"); if (b) b.setAttribute("aria-expanded", "false"); } });
function openDrawer(open = true) {
  document.body.classList.toggle("drawer-open", open);
  $("brand").setAttribute("aria-expanded", String(open));
  if (open) { drawDrawer(); dQ.focus(); } else closePops();
}
$("brand").onclick = () => state.folio && openDrawer(!document.body.classList.contains("drawer-open"));
scrim.onclick = () => openDrawer(false);
dClose.onclick = () => openDrawer(false);
dQ.oninput = () => drawDrawer();
dQ.onkeydown = e => { if (e.key === "Escape" && dQ.value) { e.stopPropagation(); dQ.value = ""; drawDrawer(); } };
dNew.onclick = () => ask(dNew.parentNode, "project name", "", 0, async v => {
  const path = await folioOp({ op: "project", name: v });
  foldSet("folioOpen").add(path); store.set("folioOpen", JSON.stringify([...foldSet("folioOpen")]));
  openPage(path + "/backlog.kf");
}, true);

async function folioOp(body) {                     // POST /api/portfolio; -> the new path (the tree is updated)
  const [r, d] = await fileApi(body, "api/portfolio");
  if (!r.ok) throw new Error(d.error || r.statusText);
  setFolio(d.tree);
  return d.path;
}
async function refreshFolio() {                     // the folder may have changed outside the page
  try { const [r, d] = await fileApi(null, "api/portfolio"); if (r.ok && d.name) setFolio(d); } catch (e) {}
}

/* a one-line form in the drawer (new or rename): Enter submits (a refusal is shown on the field), Esc or leaving cancels */
function ask(after, placeholder, initial, depth, submit, inside, suggest) {   // suggest: `initial` is a default, fine as it is
  const input = h("input"), form = h("form", "dask", input);
  input.type = "text"; input.placeholder = placeholder; input.value = initial; input.setAttribute("aria-label", placeholder);
  form.style.setProperty("--dd", depth);
  let busy = false;
  const cancel = () => { if (!busy && form.isConnected) { form.remove(); drawDrawer(); } };
  const submitIt = async () => {
    const v = input.value.trim();
    if (!v || (v === initial && !suggest)) return cancel();
    busy = true;
    try { await submit(v); busy = false; form.remove(); drawDrawer(); }
    catch (err) { busy = false; input.setCustomValidity(err.message); input.reportValidity(); }
  };
  form.onsubmit = e => { e.preventDefault(); submitIt(); };
  input.oninput = () => input.setCustomValidity("");
  input.onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); submitIt(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
  };
  input.onblur = () => setTimeout(cancel, 150);
  if (inside) after.prepend(form); else after.after(form);
  input.focus(); input.select();
}

const isUnder = (path, dir) => path === dir || path.startsWith(dir + "/");
async function renameItem(path, row, depth) {
  const name = path.split("/").pop(), stem = extOf(name) ? name.slice(0, -extOf(name).length - 1) : name;
  ask(row, "new name", stem, depth, async v => {
    const f = state.file, here = f && isUnder(f.path, path);
    if (here) await leaveFile();
    const to = await folioOp({ op: "rename", path, name: v });
    const opened = foldSet("folioOpen");
    if (!path.includes("/") && opened.delete(path)) { opened.add(to); store.set("folioOpen", JSON.stringify([...opened])); }   // stays open
    if (here) {                                      // the shown page moved: follow it (and its draft)
      const next = to + f.path.slice(path.length), draft = store.get(draftKey(f.path), null);
      if (draft) { store.set(draftKey(next), draft); store.del(draftKey(f.path)); }
      f.path = next; f.name = baseName(next);
      store.set("folioActive", next);
      showFile();
    }
  });
}
async function trashItem(path, what) {
  if (!confirm(`Delete ${what} "${baseName(path)}"? It moves to the .trash folder in Projects, so you can get it back from there.`)) return;
  const here = state.file && isUnder(state.file.path, path);
  if (here) await leaveFile();
  try {
    await folioOp({ op: "trash", path });
    if (here) { store.del(draftKey(state.file.path)); state.file = null; await showAll(); }
    drawDrawer();
  } catch (e) { state.msg = { text: "Not deleted: " + e.message, bad: true, anyMode: true }; showToast(); }
}
function moreButton(row, items) {                   // ⋯ on a drawer row: a small menu (Rename, Delete, New page…)
  const b = h("button", "dmore", "⋯");
  b.title = "More"; b.setAttribute("aria-label", "More"); b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", "false");
  b.onclick = e => {
    e.stopPropagation();
    const open = dMenu.parentNode === row && !dMenu.classList.contains("hidden");
    closePops();
    if (open) return;
    dMenu.replaceChildren(...items.map(([label, fn]) => { const m = h("button", "mi", label); m.onclick = ev => { ev.stopPropagation(); closePops(); fn(); }; return m; }));
    row.append(dMenu); dMenu.classList.remove("hidden"); b.setAttribute("aria-expanded", "true");
    dMenu.firstChild.focus();
  };
  return b;
}
function dRow(depth, iconPath, label, { active, go, more, type, chev, disabled, title } = {}) {
  const item = h("button", "ditem", ...(chev !== undefined ? [icon(CHEVRON, 12)] : []), iconPath ? icon(iconPath, 15) : null, span("", label),
    type ? span("type", type) : null);
  if (chev !== undefined) item.firstChild.classList.add("chev", ...(chev ? ["open"] : []));
  item.style.setProperty("--dd", depth);
  item.disabled = !!disabled;
  if (title) item.title = title;
  if (active) item.setAttribute("aria-current", "page");
  const row = h("div", "drow" + (active ? " on" : ""), item);
  if (more) row.append(moreButton(row, more(row)));
  item.onclick = go || (more ? e => { e.stopPropagation(); row.querySelector(".dmore").click(); } : null);   // no page: its menu
  return row;
}
function drawDrawer() {
  if (!state.folio) return;
  const f = state.folio, here = state.all ? "" : state.file ? state.file.path : null, q = dQ.value.trim().toLowerCase();
  const opened = foldSet("folioOpen");
  dTitle.textContent = f.name; dTitle.title = "Each folder in " + f.name + " is a project";
  const plan = state.all && state.tab === "planner", scope = scopeName();
  const toTab = tab => () => { setScope(""); state.tab = tab; store.set("tab", tab); state.back = null; showAll(); };   // every project again
  const rows = [dRow(0, PLANNER_ICON, "Planner", { active: here === "" && plan && !scope, go: toTab("planner"), title: "Plan every project's tasks by year, season, month or week" }),
    dRow(0, ALL_ICON, "All projects", { active: here === "" && !plan && !scope, go: toTab(state.tab === "planner" ? "projects" : state.tab),
      title: "Every project's backlog together" }),
    h("div", "dlabel", "Projects")];
  for (const p of f.projects) {
    if (q && !p.name.toLowerCase().includes(q)) continue;
    const open = !!q || opened.has(p.name);
    const toggle = () => {
      opened[opened.has(p.name) ? "delete" : "add"](p.name);
      store.set("folioOpen", JSON.stringify([...opened]));
      drawDrawer();
    };
    const head = dRow(0, null, p.name, { chev: open, go: toggle, active: (!open && here && isUnder(here, p.name)) || (here === "" && scope === p.name),
      more: row => [["New page", () => newPage(p.name, null, row, 1)], ["New section", () => newSection(p.name, row)],
        ["Rename", () => renameItem(p.path, row, 0)], ["Hide", () => hideProject(p.name, true)],
        ["Delete", () => trashItem(p.path, "the project")]] });
    rows.push(head);
    if (!open) continue;
    for (const [key, label, ic] of FOLIO_FILES)
      rows.push(dRow(1, ic, label, { active: here === p.files[key], go: () => openPage(p.files[key]) }));
    rows.push(dRow(1, NOTES_ICON, "Notes", { title: p.notes.length ? "Pages and sections" : "No pages yet: click to add one",
      more: row => [["New page", () => newPage(p.name, null, row, 2)], ["New section", () => newSection(p.name, row)]] }));
    for (const n of p.notes) {
      if (n.kind === "section") {
        rows.push(dRow(2, FOLDER, n.name, { title: n.path,
          more: row => [["New page here", () => newPage(p.name, n.name, row, 3)], ["Rename", () => renameItem(n.path, row, 2)],
            ["Delete", () => trashItem(n.path, "the section")]] }));
        for (const pg of n.pages) rows.push(pageRow(pg, 3, here));
      } else rows.push(pageRow(n, 2, here));
    }
    rows.push(dRow(1, HABITS_ICON, "Habits", { active: here === p.files.habits, go: () => openPage(p.files.habits),
      title: "Repeating tasks (habits.kf)" }));
    if (p.archive.length) {
      rows.push(dRow(1, ARCHIVE_ICON, "Archive", { disabled: true }));
      for (const a of p.archive) rows.push(dRow(2, null, String(a.year), { active: here === a.path, go: () => openPage(a.path) }));
    } else rows.push(dRow(1, ARCHIVE_ICON, "Archive", { disabled: true, title: "Nothing archived yet" }));
  }
  const hidden = state.folioAll.projects.filter(p => hiddenProjects().includes(p.name));
  const shownHidden = hidden.filter(p => !q || p.name.toLowerCase().includes(q));
  if (!f.projects.length) rows.push(h("div", "empty", hidden.length ? "Every project is hidden." : "No projects yet."));
  else if (q && rows.length === 3 && !shownHidden.length) rows.push(h("div", "empty", "No project matches."));
  if (shownHidden.length) {                      // hidden projects: folded away at the bottom, ⋯ › Show brings one back
    const open = !!q || store.get("folioHiddenOpen", "0") === "1";
    rows.push(dRow(0, null, `Hidden (${hidden.length})`, { chev: open, title: "Projects you hid: they stay in the Projects folder",
      go: () => { store.set("folioHiddenOpen", open ? "0" : "1"); drawDrawer(); } }));
    rows[rows.length - 1].classList.add("dhidden");
    if (open) for (const p of shownHidden) {
      const r = dRow(1, null, p.name, { title: `${p.name} is hidden from the list, All projects and the Planner`,
        more: row => [["Show", () => hideProject(p.name, false)], ["Delete", () => trashItem(p.path, "the project")]] });
      r.classList.add("dhidden");
      rows.push(r);
    }
  }
  dNav.replaceChildren(...rows);
}
function pageRow(pg, depth, here) {
  return dRow(depth, DOC, pg.name, { active: here === pg.path, go: () => openPage(pg.path), type: pg.type === "kf" ? "" : pg.type,
    title: pg.file, more: row => [["Rename", () => renameItem(pg.path, row, depth)], ["Delete", () => trashItem(pg.path, "the page")]] });
}
function newPage(project, section, row, depth) {
  ask(row, "page name (ends .kf, or .md / .txt)", "", depth, async v => {
    const path = await folioOp({ op: "page", project, name: v, section });
    openPage(path);
  });
}
function newSection(project, row) {
  ask(row, "section name", "", 2, async v => { await folioOp({ op: "section", project, name: v }); });
}

function inTree(path) {                              // is this page still in the portfolio? (for "folioActive")
  const parts = path.split("/"), p = state.folio.projects.find(x => x.name === parts[0]);
  if (!p) return false;
  if (Object.values(p.files).includes(path)) return true;
  if (p.archive.some(a => a.path === path)) return true;
  return p.notes.some(n => n.path === path || (n.pages || []).some(pg => pg.path === path));
}
/* Hidden projects (per browser, "hiddenProjects": a list of folder names). Hide one from its ⋯ in the drawer; it leaves the project list, All projects and the Planner (the
   server leaves it out of All projects: `hide`) and waits under "Hidden" at the bottom of the drawer, where its ⋯ shows
   it again. Its folder is untouched. */
if (store.get("hideExample", null) !== null) {       // 2.0.12 kept only the Example project's choice
  if (store.get("hideExample", "0") === "1") store.set("hiddenProjects", JSON.stringify(["Example"]));
  store.del("hideExample");
}
function hiddenSet() { try { return new Set(JSON.parse(store.get("hiddenProjects", "[]"))); } catch (e) { return new Set(); } }
const hiddenProjects = () => state.folioAll ? state.folioAll.projects.map(p => p.name).filter(n => hiddenSet().has(n)) : [];
/* the project held across tabs (2.0.24, "folioScope"): opening a project's page sets it, and All projects and the
   Planner then show only that project, until Planner / All projects in the drawer or the × in the breadcrumb clear it */
const scopeName = () => { const s = store.get("folioScope", "");
  return s && state.folio && state.folio.projects.some(p => p.name === s) ? s : ""; };
const setScope = n => store.set("folioScope", n || "");
const allHide = () => { const s = scopeName();      // the server leaves these out of All projects' data
  return s && state.folioAll ? state.folioAll.projects.map(p => p.name).filter(n => n !== s) : hiddenProjects(); };
const folioShown = () => { const s = scopeName(); return s ? state.folio.projects.filter(p => p.name === s) : state.folio.projects; };
function setFolio(tree) {                            // keep the whole tree, show the projects not hidden
  state.folioAll = tree;
  const hide = hiddenProjects();
  state.folio = { ...tree, projects: tree.projects.filter(p => !hide.includes(p.name)) };
}
async function hideProject(name, hide) {             // hide (true) or show a project again
  const set = hiddenSet();
  set[hide ? "add" : "delete"](name);
  store.set("hiddenProjects", JSON.stringify([...set]));
  putSetting("hiddenProjects", [...set]);
  if (!state.folioAll) return;
  setFolio(state.folioAll);
  if (hide && state.file && state.file.path && state.file.path.split("/")[0] === name) await showAll();   // its page was open
  else if (state.all) render(false);
  drawDrawer();
}
async function startPortfolio(tree) {
  setFolio(tree);
  await pullSettings();
  $("brand").disabled = false; $("brand").title = "Projects and pages";
  const last = store.get("folioActive", "");
  if (last && inTree(last)) await openPage(last); else await showAll();
  if (!last && !state.folio.projects.length) openDrawer(true);
}
async function openPage(path) {                      // show one of a project's files in the text box (autosaved)
  await leaveFile();
  let r, d;
  try { [r, d] = await fileApi(null, "api/file?path=" + encodeURIComponent(path)); }
  catch (e) { r = { ok: false }; d = { error: "can't reach the planner server" }; }
  if (!r.ok) {
    state.msg = { text: "Can't open " + baseName(path) + ": " + (d.notOpen ? "it isn't in the portfolio any more" : d.error), bad: true, anyMode: true };
    await refreshFolio(); drawDrawer();
    return showToast();
  }
  state.all = false; state.back = null;
  if (state.tab === "planner") { state.tab = "projects"; store.set("tab", "projects"); }   // 2.1.7: the Planner is All projects' only
  state.mode = modeOf(path); store.set("mode", state.mode);
  store.set("folioActive", path);
  setScope(path.split("/")[0]);                       // this project is held across the tabs
  useFile(d);
  layout();
  openDrawer(false);
  drawDrawer();
}
async function showAll() {                           // All projects: every backlog together, no text box
  await leaveFile();
  state.file = null; state.all = true; state.switched = true; state.msg = null; clearTimeout(autoTimer);
  editor.value = "";
  store.set("folioActive", "");
  openDrawer(false);
  showFile();
  render(true);
  drawDrawer();
}
const unscopeBtn = h("button", "unscope hidden", "×");
unscopeBtn.onclick = () => { setScope(""); render(false); drawDrawer(); };
function pathParts(path) {                           // a portfolio path as the page names it: [HDC, Notes, Client, Plan]
  const [proj, kind, ...rest] = path.split("/");
  const named = { "backlog.kf": "Backlog", "quicknote.kf": "Quick note", "habits.kf": "Habits" }[kind];
  const strip = n => extOf(n) === "kf" ? n.slice(0, -3) : n;
  if (named) return [proj, named];
  if (kind === "notes" && rest.length) return [proj, "Notes", ...rest.slice(0, -1), strip(rest[rest.length - 1])];
  if (kind === "archive" && rest.length) return [proj, "Archive", rest[0].slice(0, 4)];
  return path.split("/");
}
function showCrumbs() {                              // the header: Project › Notes › Section › Page (click: the drawer)
  const c = $("crumbs");
  c.classList.toggle("hidden", !state.folio);
  if (!state.folio) return unscopeBtn.classList.add("hidden");
  let parts;
  const scope = scopeName();
  if ((state.all || !state.file) && scope) parts = [scope, TABS.find(x => x[0] === state.tab)[1]];   // a held project's tab
  else if (state.all || !state.file) parts = [state.tab === "planner" ? "Planner" : "All projects"];
  else parts = pathParts(state.file.path);
  const kids = [];
  parts.forEach((t, i) => {
    if (i) kids.push(span("sep", "›"));
    kids.push(i === parts.length - 1 ? h("b", "", t) : span("", t));
  });
  if (!unscopeBtn.isConnected) c.after(unscopeBtn);   // × after the breadcrumb (a button can't hold one): every project again
  unscopeBtn.classList.toggle("hidden", !(scope && state.all));
  unscopeBtn.title = `Show every project, not just ${scope}`; unscopeBtn.setAttribute("aria-label", unscopeBtn.title);
  c.replaceChildren(...kids);
  c.title = (state.file ? state.file.path : scope && state.all ? scope + ", every tab" : parts[0]) + " (click for the projects)";
  c.onclick = () => openDrawer(true);
}
function folioWelcome() {                            // an empty page, or All projects with no tasks yet
  const out = h("div", "welcome");
  if (state.all) {
    const any = state.folio.projects.length;
    out.append(h("h2", "", any ? "No tasks yet" : "No projects yet"),
      h("p", "", any ? "Add the first one, or open a project's Backlog from the drawer (click the logo)." : "Start one from the drawer."));
    if (any && state.data.targets.length) out.append(addTaskRow(null));
    else { const b = h("button", "", "Open the drawer"); b.onclick = () => openDrawer(true); out.append(b); }
    return out;
  }
  out.append(h("h2", "", editor.value.trim() ? "No tasks here" : "Nothing here yet"),
    h("p", "", "Add a task, or write in Text mode, like  - finish proposal (KA) (m) Oct24"));
  const own = state.data.targets[0];
  if (own) out.append(addTaskRow(own));
  return out;
}

/* ---------- start ---------- */
if (!["plain", "planner", "markdown"].includes(state.mode)) state.mode = "plain";
render(true);
startFileMode();
showLogout();
