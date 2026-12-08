/*
 * TaraKanta - app logic (no build step, no framework).
 *
 * Architecture
 *   Host browser = source of truth (queue + songbook). Guests send requests over a
 *   PeerJS data connection; the host validates them, updates its state and broadcasts it.
 *
 * Messages (JSON over PeerJS)
 *   guest -> host   { t: "add", title, vid, by, uid }   add a song to the queue
 *                   { t: "rm",  id, uid }               remove own song
 *                   { t: "q",   q, uid }                search request (host calls the API)
 *   host  -> guest  { t: "s", q: queue, b: songbook, s: searchEnabled }   full state
 *                   { t: "r", res, e }                  search results or error code
 *                   { t: "e", m }                       error message
 *
 * Settings live in js/config.js. Local storage keys are prefixed "vk-".
 */

const MAX = CONFIG.MAX_QUEUE, PREFIX = CONFIG.PEER_PREFIX, CH = CONFIG.CODE_ALPHABET;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } };
const rid = () => Math.random().toString(36).slice(2, 10);
const vidId = u => { u = (u || "").trim(); const m = u.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/); if (m) return m[1]; return /^[\w-]{11}$/.test(u) ? u : ""; };
const ic = { skip: '<path d="M5 4l10 8-10 8z"/><path d="M19 5v14"/>', pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M6 4l14 8-14 8z"/>', tv: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', quit: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>' };
const ico = p => '<svg class="ico" viewBox="0 0 24 24">' + p + "</svg>";
const I = { mic: ico('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'), search: ico('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>'), sl: ico('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'), x: ico('<path d="M6 6l12 12M18 6L6 18"/>'), note: ico('<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2.5"/><circle cx="17" cy="16" r="2.5"/>'), plus: ico('<path d="M12 5v14M5 12h14"/>') };
/* Brand mark (same artwork as assets/icon.svg) and wordmark with an accented second half. */
const LOGO = '<svg aria-hidden="true" viewBox="0 0 64 64"><defs><linearGradient id="tkg" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse"><stop stop-color="#7f9a6b"/><stop offset="1" stop-color="#3f5034"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#tkg)"/><rect x="24" y="10" width="16" height="26" rx="8" fill="#fbfaf6"/><path d="M28 18h8M28 23h8M28 28h8" stroke="#4a5d3e" stroke-opacity=".35" stroke-width="2" stroke-linecap="round"/><path d="M16 30c0 9 7 16 16 16s16-7 16-16" fill="none" stroke="#fbfaf6" stroke-width="3.5" stroke-linecap="round"/><path d="M32 46v8M24 54h16" stroke="#fbfaf6" stroke-width="3.5" stroke-linecap="round"/></svg>';
const brandName = () => esc(CONFIG.APP_NAME).replace(CONFIG.APP_NAME_ACCENT, "<em>" + CONFIG.APP_NAME_ACCENT + "</em>");
const svg = n => '<svg viewBox="0 0 24 24">' + ic[n] + "</svg>";
let uid = store("vk-uid") || rid(); store("vk-uid", uid);
let nick = store("vk-nick") || "", peer = null, conn = null, conns = [], code = "", isHost = false, items = [], status = "", built = "";
let yt = null, ytReady = false, curVid = "", paused = false;

/* ======== ROUTING  -  #host-CODE = host screen, #r-CODE = guest screen, anything else = landing ======== */
function route() {
  try { if (peer) peer.destroy(); } catch (e) {}
  try { if (yt && yt.destroy) yt.destroy(); } catch (e) {}
  book = []; bookBuf = []; bookLoaded = false; peer = conn = yt = null; conns = []; items = []; built = ""; status = ""; ytReady = false; curVid = ""; paused = false; $("#modal").style.display = "none";
  const h = location.hash, mh = h.match(/^#host-([A-Z0-9]{5})$/), mg = h.match(/^#r-([A-Z0-9]{5})$/);
  if (mh) { code = mh[1]; isHost = true; try { book = JSON.parse(store("vk-book") || "[]"); } catch (e) { book = []; } try { items = JSON.parse(store("vk-q-" + code) || "[]"); } catch (e) { items = []; } openHost(); render(); }
  else if (mg) { code = mg[1]; isHost = false; openGuest(); render(); }
  else landing();
}

function landing() {
  code = "";
  $("#app").innerHTML = '<div class="lx"><header class="bar"><div class="brand"><span class="mark">' + LOGO + '</span>' + brandName() + '</div></header><main class="lhero"><div><span class="eyebrow">Shared karaoke queue</span><h1>Everyone sings.<br><em>One queue.</em></h1><p class="sub">Start a room, put the QR code on the TV, and let every guest pick songs from their own phone. No app, no sign-up.</p><div class="cta"><button class="btn" id="mk" style="padding:16px 30px">' + I.mic + 'Start a Room</button><div class="jbox"><input id="jc" maxlength="5" placeholder="CODE" autocomplete="off"><button class="btn sec" id="jb">Join Room</button></div></div><div class="err" id="je" style="margin-top:10px"></div></div><div class="lart" aria-hidden="true"><div class="tk"><span class="n">01</span><div><i></i><i></i></div></div><div class="tk"><span class="n">02</span><div><i></i><i></i></div></div><div class="tk"><span class="n">03</span><div><i></i><i></i></div></div></div></main><section class="lsteps"><div><em>01</em><b>Open</b><span>The host opens this page on a laptop or smart TV and starts a room.</span></div><div><em>02</em><b>Scan</b><span>Guests scan the QR code, add a nickname and pick a song from the songbook.</span></div><div><em>03</em><b>Sing</b><span>Songs play in order and move on by themselves. Up to 8 in the queue.</span></div></section></div>';
  $("#mk").onclick = () => { location.hash = "host-" + Array.from({ length: 5 }, () => CH[Math.floor(Math.random() * 32)]).join(""); };
  const join = () => { const v = $("#jc").value.trim().toUpperCase(); if (!/^[A-Z0-9]{5}$/.test(v)) { $("#je").textContent = "Enter the 5-character room code."; return; } location.hash = "r-" + v; };
  $("#jb").onclick = join; $("#jc").onkeydown = e => { if (e.key === "Enter") join(); };
}

/* ======== PEER-TO-PEER  -  the host browser is the server; guests connect to it with PeerJS ======== */
function openHost() {
  peer = new Peer(PREFIX + code);
  peer.on("open", () => { status = "live"; render(); });
  peer.on("connection", c => { conns.push(c); let greeted = false; const hello = () => { if (greeted) return; greeted = true; c.send(stateMsg()); sendBook(c); };
    c.on("open", hello); if (c.open) hello(); c.on("data", m => handle(m, c)); c.on("close", () => { conns = conns.filter(x => x !== c); }); });
  peer.on("error", e => { status = e.type === "unavailable-id" ? "retry" : "err"; render(); if (e.type === "unavailable-id") setTimeout(() => { try { peer.destroy(); } catch (x) {} openHost(); }, 3000); });
}
function openGuest() { peer = new Peer(); peer.on("open", connect); peer.on("error", e => { status = e.type === "peer-unavailable" ? "nohost" : "err"; render(); if (e.type === "peer-unavailable") setTimeout(connect, 3000); }); }
function connect() {
  if (!peer || peer.destroyed) return;
  status = "connecting"; render();
  conn = peer.connect(PREFIX + code, { reliable: true });
  conn.on("open", () => { status = "live"; render(); conn.send({ t: "hi", uid }); });
  conn.on("data", m => { if (m.t === "s") { items = m.q; searchOn = !!m.s; render(); } else if (m.t === "b") { if (m.o === 0) bookBuf = []; bookBuf = bookBuf.concat(m.b); if (bookBuf.length >= m.n) { book = bookBuf; bookLoaded = true; render(); } } else if (m.t === "e") flash(m.m); else if (m.t === "r") showResults(m); });
  conn.on("close", () => { status = "lost"; render(); setTimeout(connect, 3000); });
}

/* ======== STATE AND ACTIONS  -  every change goes through handle() on the host, then commit() broadcasts it ======== */
function flash(t, ok) { const m = $("#msg"); if (m) { m.textContent = t; m.style.color = ok ? "var(--acc)" : ""; } }
/* The songbook can be large, so it travels in small chunks (25 songs per message) instead of inside the state message. */
const stateMsg = () => ({ t: "s", q: items, s: !!store("vk-key") });
function sendBook(c) {
  const n = book.length;
  if (!n) { c.send({ t: "b", o: 0, n: 0, b: [] }); return; }
  for (let o = 0; o < n; o += 25) c.send({ t: "b", o, n, b: book.slice(o, o + 25) });
}
function commit(withBook) {
  store("vk-q-" + code, JSON.stringify(items));
  conns.forEach(c => { if (c.open) { c.send(stateMsg()); if (withBook) sendBook(c); } });
  render();
}
async function resolveTitle(it) { it.title = await fetchTitle(it.vid); commit(); }
function handle(m, c) {
  const err = t => { if (c) c.send({ t: "e", m: t }); else flash(t); };
  if (m.t === "hi") { if (c) { c.send(stateMsg()); sendBook(c); } return; }
  if (m.t === "q") { ytSearch(String(m.q).slice(0, 80), String(m.uid)).then(res => c.send({ t: "r", res }), e => c.send({ t: "r", res: [], e: e.message })); return; }
  if (m.t === "add") {
    const v = String(m.vid || "");
    if (!/^[\w-]{11}$/.test(v)) return err("That doesn’t look like a valid YouTube link.");
    if (items.length >= MAX) return err("The queue is full (8 max).");
    if (items.some(s => s.vid === v)) return err("That song is already in the queue.");
    const it = { id: rid(), title: String(m.title || "").slice(0, 80), vid: v, by: String(m.by).slice(0, 20), byId: String(m.uid) };
    items.push(it); if (!it.title) resolveTitle(it);
    
  } else if (m.t === "rm") {
    const i = items.findIndex(s => s.id === m.id);
    if (i > 0 && (!c || items[i].byId === m.uid)) items.splice(i, 1);
  }
  commit();
}
function act(m) { m.uid = uid; if (isHost) handle(m, null); else if (conn && conn.open) conn.send(m); else flash("Not connected yet. Please wait a moment."); }
const next = () => { if (items.length) { items.shift(); commit(); } };

function render() {
  if (!code) return;
  if (!isHost && !nick) { modal('<h2 style="margin:0 0 6px">What’s your nickname?</h2><p class="mut" style="margin-top:0">So everyone knows who’s singing.</p><input id="nickIn" maxlength="20" placeholder="Your nickname" autocomplete="off"><button class="btn full" id="nickGo">Continue</button>', true); $("#nickIn").focus(); const go = () => { const v = $("#nickIn").value.trim(); if (!v) return; nick = v.slice(0, 20); store("vk-nick", nick); closeModal(); render(); }; $("#nickGo").onclick = go; $("#nickIn").onkeydown = e => { if (e.key === "Enter") go(); }; return; }
  const key = code + (isHost ? "H" : "G");
  if (built !== key) { isHost ? buildHost() : buildGuest(); built = key; }
  update();
}

let modalLocked = false;
function modal(html, lock) { const m = $("#modal"); m.innerHTML = '<div class="card" role="dialog" aria-modal="true">' + html + "</div>"; modalLocked = !!lock; m.style.display = "grid"; m.onclick = lock ? null : e => { if (e.target === m) closeModal(); }; }
function closeModal() { $("#modal").style.display = "none"; }
const dec = h => { const t = document.createElement("textarea"); t.innerHTML = h; return t.value; };
/* ======== YOUTUBE SEARCH  -  optional Data API key, cached results, daily and per-guest limits ======== */
let cache = {}; try { cache = JSON.parse(store("vk-cache") || "{}"); } catch (e) {}
function localHits(q) {
  const w = q.toLowerCase().replace(/karaoke/g, "").split(/\s+/).filter(Boolean); if (!w.length) return [];
  const seen = {}, out = [];
  Object.values(cache).concat([book]).forEach(l => l.forEach(r => { const t = (r.title + " " + r.ch).toLowerCase(); if (!seen[r.vid] && w.every(x => t.includes(x))) { seen[r.vid] = 1; out.push(r); } }));
  return out;
}
const PT = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const TOTAL = CONFIG.SEARCH_DAILY_LIMIT, CAP = CONFIG.SEARCH_PER_GUEST;
function usage() { let u; try { u = JSON.parse(store("vk-use") || "{}"); } catch (e) { u = {}; } if (u.d !== PT()) u = { d: PT(), n: 0, g: {} }; return u; }
async function ytSearch(q, who) {
  const k = q.toLowerCase(); if (cache[k]) return cache[k];
  const lh = localHits(q); if (lh.length >= 3) return lh.slice(0, 8);
  const key = store("vk-key") || ""; if (!key) { if (lh.length) return lh; throw new Error("nokey"); }
  const u = usage();
  if (u.n >= TOTAL) { if (lh.length) return lh; throw new Error("quotaExceeded"); }
  if (who && (u.g[who] || 0) >= CAP) { if (lh.length) return lh; throw new Error("guestcap"); }
  const r = await fetch("https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q=" + encodeURIComponent(/karaoke/i.test(q) ? q : q + " karaoke") + "&key=" + encodeURIComponent(key));
  u.n++; if (who) u.g[who] = (u.g[who] || 0) + 1; store("vk-use", JSON.stringify(u));
  const j = await r.json();
  if (j.error) { if (lh.length) return lh; throw new Error((j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || "err"); }
  const res = (j.items || []).map(i => ({ vid: i.id.videoId, title: dec(i.snippet.title), ch: dec(i.snippet.channelTitle) }));
  cache[k] = res; const ks = Object.keys(cache); if (ks.length > 80) delete cache[ks[0]];
  store("vk-cache", JSON.stringify(cache)); return res;
}
/* ======== SONGBOOK, SEARCH AND REQUEST FORM ======== */
const formHtml = () => '<div class="tabs" id="tabs"></div><div id="pnl"></div><div class="err" id="msg" role="status"></div>';
let lastRes = [], tab = "book", tabSet = false, book = [], searchOn = false, bookBuf = [], bookLoaded = false;
const hasSearch = () => isHost ? !!store("vk-key") : searchOn;
const fetchTitle = async vid => { const u = "https://www.youtube.com/watch?v=" + vid; for (const base of ["https://www.youtube.com/oembed?format=json&url=", "https://noembed.com/embed?url="]) { try { const j = await (await fetch(base + encodeURIComponent(u))).json(); if (j.title) return j.title; } catch (e) {} } return "YouTube song"; };
function saveBook() { store("vk-book", JSON.stringify(book)); commit(true); }
function addBook(e) {
  if (!e.vid || book.some(b => b.vid === e.vid)) return false;
  book.push({ vid: e.vid, title: e.title || "", ch: e.ch || "" }); saveBook();
  if (!e.title) fetchTitle(e.vid).then(t => { const b = book.find(x => x.vid === e.vid); if (b) { b.title = t; saveBook(); } });
  return true;
}
function wireForm() { tab = book.length ? "book" : hasSearch() ? "search" : isHost ? "link" : "book"; tabSet = false; renderForm(); }
function renderForm() {
  if (tab === "search" && !hasSearch()) tab = "book";
  const tabs = [["book", "Songbook"]].concat(hasSearch() ? [["search", "Search"]] : [], isHost ? [["link", "Paste link"]] : []);
  $("#tabs").innerHTML = tabs.map(t => '<button data-tab="' + t[0] + '" class="' + (tab === t[0] ? "on" : "") + '">' + t[1] + "</button>").join("");
  document.querySelectorAll("#tabs [data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; tabSet = true; flash(""); renderForm(); });
  const p = $("#pnl");
  if (tab === "book") { p.innerHTML = '<input id="bf" placeholder="Filter songbook" autocomplete="off"><div id="blist" class="res" style="margin-top:4px"></div>'; $("#bf").oninput = renderBook; renderBook(); }
  else if (tab === "search") { p.innerHTML = '<div class="srch"><input id="sIn" placeholder="Search a song or artist" autocomplete="off"><button class="btn" id="sGo">' + I.search + 'Search</button></div><div id="res" class="res"></div>'; $("#sGo").onclick = doSearch; $("#sIn").onkeydown = e => { if (e.key === "Enter") doSearch(); }; }
  else {
    p.innerHTML = '<input id="tIn" placeholder="Song title (optional)"><input id="uIn" placeholder="Paste a YouTube link"><div class="row"><button class="btn" id="add" style="flex:1">Add to queue</button><button class="btn sec" id="sv" style="flex:1">Save to songbook</button></div><div class="lbl" style="margin:26px 0 12px">Import a playlist</div><input id="pIn" placeholder="Paste a YouTube playlist link"><button class="btn sec full" id="pi">Import into songbook</button><p class="mut" style="margin:10px 0 0">Adds every song in a public or unlisted playlist (up to 200). Uses almost none of the search limit.</p>';
    $("#pi").onclick = importList;
    const get = () => { const id = vidId($("#uIn").value); if (!id) flash("That doesn’t look like a valid YouTube link."); else flash(""); return id; };
    $("#add").onclick = () => { const id = get(); if (!id) return; act({ t: "add", title: $("#tIn").value.trim(), vid: id, by: nick || "Host" }); $("#tIn").value = ""; $("#uIn").value = ""; };
    $("#sv").onclick = () => { const id = get(); if (!id) return; const ok = addBook({ vid: id, title: $("#tIn").value.trim() }); flash(ok ? "Saved to the songbook." : "Already in the songbook.", ok); $("#tIn").value = ""; $("#uIn").value = ""; };
  }
}
function renderBook() {
  const box = $("#blist"); if (!box) return;
  const f = ($("#bf") ? $("#bf").value : "").toLowerCase().split(/\s+/).filter(Boolean), full = items.length >= MAX;
  const all = book.filter(b => f.every(w => (b.title + " " + b.ch).toLowerCase().includes(w))), list = all.slice(0, 60);
  box.innerHTML = list.length ? list.map(b => { const inq = items.some(s => s.vid === b.vid); return '<div class="hit"><img class="thumb" alt="" src="https://i.ytimg.com/vi/' + esc(b.vid) + '/mqdefault.jpg"><div class="t"><b>' + esc(b.title || "Loading title…") + "</b><small>" + esc(b.ch) + '</small></div><button class="btn sm" data-q="' + esc(b.vid) + '"' + (inq || full ? " disabled" : "") + ">" + (inq ? "In queue" : "Add") + "</button>" + (isHost ? '<button class="x" data-del="' + esc(b.vid) + '" title="Remove from songbook" aria-label="Remove from songbook">' + I.x + "</button>" : "") + "</div>"; }).join("") + (all.length > 60 ? '<p class="mut">Showing 60 of ' + all.length + ". Type to filter.</p>" : "") + (isHost ? '<button class="x" id="clr" style="justify-self:start">Clear songbook</button>' : "") : '<p class="mut">' + (book.length ? "No matches." : isHost ? "Your songbook is empty. Import a playlist under Paste link." : (bookLoaded ? "The host hasn’t added songs yet." + (hasSearch() ? " Try Search." : "") : "Loading the songbook…")) + "</p>";
  box.querySelectorAll("[data-q]").forEach(b => b.onclick = () => { const e = book.find(x => x.vid === b.dataset.q); if (e) { act({ t: "add", title: e.title, vid: e.vid, by: nick || "Host" }); b.disabled = true; b.textContent = "Added"; } });
  const cl = $("#clr"); if (cl) cl.onclick = () => { if (confirm("Remove all songs from the songbook?")) { book = []; saveBook(); } };
  box.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { book = book.filter(x => x.vid !== b.dataset.del); saveBook(); });
}
function importKeyless(id) {
  return new Promise((resolve, reject) => {
    if (!(window.YT && YT.Player)) return reject(new Error("noyt"));
    const h = document.createElement("div"); h.style.cssText = "position:fixed;left:-9999px;top:0;width:200px;height:200px"; const d = document.createElement("div"); h.appendChild(d); document.body.appendChild(h);
    let p, tries = 0, done = false;
    const end = (err, ids) => { if (done) return; done = true; try { p.destroy(); } catch (e) {} h.remove(); err ? reject(err) : resolve(ids); };
    p = new YT.Player(d, { width: 200, height: 200, playerVars: { listType: "playlist", list: id }, events: { onReady: () => { const t = setInterval(() => { const l = p.getPlaylist && p.getPlaylist(); if (l && l.length) { clearInterval(t); end(null, l); } else if (++tries > 24) { clearInterval(t); end(new Error("empty")); } }, 500); }, onError: () => end(new Error("err")) } });
  });
}
async function importNoKey(id) {
  flash("Importing… this can take a few seconds.", true);
  try {
    const ids = (await importKeyless(id)).slice(0, CONFIG.IMPORT_MAX).filter(v => !book.some(b => b.vid === v));
    ids.forEach(v => { if (book.length < CONFIG.SONGBOOK_MAX) book.push({ vid: v, title: "", ch: "" }); }); saveBook();
    for (let i = 0; i < ids.length; i += 6) { await Promise.all(ids.slice(i, i + 6).map(async v => { const e = book.find(x => x.vid === v); if (e) e.title = await fetchTitle(v); })); saveBook(); flash("Added " + ids.length + " songs. Loading titles " + Math.min(i + 6, ids.length) + "/" + ids.length + "…", true); }
    flash("Imported " + ids.length + " songs.", true); const pi = $("#pIn"); if (pi) pi.value = "";
  } catch (e) { flash("Couldn’t import that playlist. Check the link and that it isn’t private."); }
}
async function importList() {
  const m = ($("#pIn").value || "").match(/[?&]list=([\w-]+)/) || ($("#pIn").value || "").trim().match(/^(PL[\w-]+)$/);
  if (!m) return flash("That doesn’t look like a playlist link.");
  const key = store("vk-key") || ""; if (!key) return importNoKey(m[1]);
  flash("Importing…", true); let tok = "", n = 0, pages = 0;
  try {
    do {
      const r = await fetch("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=" + encodeURIComponent(m[1]) + "&key=" + encodeURIComponent(key) + (tok ? "&pageToken=" + tok : ""));
      const j = await r.json(); if (j.error) throw new Error(j.error.message || "err");
      (j.items || []).forEach(i => { const sn = i.snippet || {}, v = sn.resourceId && sn.resourceId.videoId; if (v && !/^(Private|Deleted) video$/.test(sn.title) && !book.some(b => b.vid === v) && book.length < CONFIG.SONGBOOK_MAX) { book.push({ vid: v, title: dec(sn.title), ch: dec(sn.videoOwnerChannelTitle || "") }); n++; } });
      tok = j.nextPageToken || ""; pages++;
    } while (tok && pages < 4);
    saveBook(); $("#pIn").value = ""; flash("Imported " + n + " songs into the songbook.", true);
  } catch (e) { if (n) saveBook(); flash("Couldn’t import that playlist. Check the link and that it isn’t private."); }
}
function doSearch() {
  const q = $("#sIn").value.trim(); if (!q) return; flash(""); $("#res").innerHTML = '<p class="mut">Searching…</p>';
  if (isHost) ytSearch(q).then(res => showResults({ res }), e => showResults({ res: [], e: e.message }));
  else if (conn && conn.open) conn.send({ t: "q", q: q.slice(0, 80), uid }); else flash("Not connected yet. Please wait a moment.");
}
function showResults(m) {
  const box = $("#res"); if (!box) return;
  if (m.e) { box.innerHTML = '<p class="err">' + ({ nokey: "Song search isn’t set up yet. Ask the host.", quotaExceeded: "Search limit reached for today. Please pick from the songbook.", guestcap: "You’ve used your " + CAP + " searches. Please pick from the songbook." }[m.e] || "Search failed. Please try again.") + "</p>"; return; }
  lastRes = m.res || [];
  box.innerHTML = lastRes.length ? lastRes.map((r, i) => '<div class="hit"><img class="thumb" alt="" src="https://i.ytimg.com/vi/' + esc(r.vid) + '/mqdefault.jpg"><div class="t"><b>' + esc(r.title) + "</b><small>" + esc(r.ch) + '</small></div><button class="btn sm" data-add="' + i + '"' + (items.length >= MAX ? " disabled" : "") + ">Add</button>" + (isHost ? '<button class="btn sm sec" data-sv="' + i + '"' + (book.some(b => b.vid === r.vid) ? " disabled" : "") + ">" + (book.some(b => b.vid === r.vid) ? "Saved" : "Save") + "</button>" : "") + "</div>").join("") : '<p class="mut">No results. Try another search.</p>';
  box.querySelectorAll("[data-add]").forEach(b => b.onclick = () => { const r = lastRes[+b.dataset.add]; act({ t: "add", title: r.title, vid: r.vid, by: nick || "Host" }); b.disabled = true; b.textContent = "Added"; });
  box.querySelectorAll("[data-sv]").forEach(b => b.onclick = () => { addBook(lastRes[+b.dataset.sv]); b.disabled = true; b.textContent = "Saved"; });
}

/* ======== VIEWS  -  built once per room, then update() patches only what changed ======== */
function buildHost() {
  $("#app").innerHTML = '<div class="hx"><header class="bar"><div class="brand"><span class="mark">' + LOGO + '</span>' + brandName() + '</div><div class="bar-r"><span class="pill"><span class="dot" id="dot"></span><span id="st"></span></span><button class="btn sec sm" id="addb">' + I.plus + 'Add song</button><button class="btn sec sm ib" id="gear" title="Share and settings" aria-label="Share and settings">' + I.sl + '</button></div></header><main class="stage"><div id="stagebox"><div id="ytp"></div><div class="idle" id="idle"><div><b>Ready for the next singer</b><span>Songs will play here.</span></div></div></div></main><section class="deck"><div><div class="lbl">Now singing</div><div id="np"></div><div class="dock"><button id="skip">' + svg("skip") + 'SKIP</button><button id="pz" class="on"></button><button id="tvm">' + svg("tv") + 'TV MODE</button><button id="quit" class="quit">' + svg("quit") + 'QUIT</button></div></div><div class="join"><div id="qr" title="Enlarge"></div><div><div class="lbl" style="margin:0 0 6px">Scan to join</div><div class="code">' + esc(code) + '</div></div></div></section><section class="rail"><div class="lbl" id="qh"></div><div id="qbox"></div></section></div>';
  const link = location.href.split("#")[0] + "#r-" + code;
  try { new QRCode($("#qr"), { text: link, width: 92, height: 92 }); } catch (e) {}
  const share = () => { modal('<div class="lbl">Share this room</div><div style="text-align:center"><div class="big" id="bigqr"></div><div class="code" style="font-size:2.2rem">' + esc(code) + '</div><p class="mut">Guests scan the QR code or open the link and enter the code.</p></div><input id="lk" readonly value="' + esc(link) + '"><button class="btn full" id="cp">Copy link</button><div class="lbl" style="margin:24px 0 12px">Song search key (optional)</div><input id="kIn" type="password" autocomplete="off" placeholder="YouTube Data API key" value="' + esc(store("vk-key") || "") + '"><button class="btn sec full" id="kb">Save key</button><p class="mut" style="margin:10px 0 0">Optional. Turns on the Search tab for guests. Without it, guests pick from the songbook. It stays on this device.</p><p class="mut" style="margin:6px 0 0">Searches used today: ' + usage().n + ' of ' + TOTAL + ' (each guest gets ' + CAP + ').</p>'); try { new QRCode($("#bigqr"), { text: link, width: 240, height: 240 }); } catch (e) {} $("#kb").onclick = () => { store("vk-key", $("#kIn").value.trim()); $("#kb").textContent = "Saved"; commit(); }; $("#cp").onclick = () => { $("#lk").select(); try { navigator.clipboard.writeText(link); } catch (e) { document.execCommand("copy"); } $("#cp").textContent = "Copied!"; }; };
  $("#qr").onclick = share; $("#gear").onclick = share;
  $("#addb").onclick = () => { modal(formHtml(true)); wireForm(true); };
  $("#skip").onclick = next;
  $("#pz").onclick = () => { if (!yt || !ytReady) return; paused ? yt.playVideo() : yt.pauseVideo(); };
  $("#tvm").onclick = () => { const e = $("#stagebox"); if (e.requestFullscreen) e.requestFullscreen(); };
  $("#quit").onclick = () => { if (confirm("End this room? The queue will be cleared.")) { store("vk-q-" + code, null); location.hash = ""; } };
  if (window.YT && YT.Player) mkPlayer(); else { window.onYouTubeIframeAPIReady = mkPlayer; if (!document.getElementById("yta")) { const s = document.createElement("script"); s.id = "yta"; s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s); } }
}
/* ======== PLAYER  -  YouTube IFrame API: autoplay, pause, auto-advance and skip on error ======== */
function mkPlayer() {
  if (!$("#ytp")) return;
  yt = new YT.Player("ytp", { width: "100%", height: "100%", playerVars: { autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1 }, events: {
    onReady: () => { ytReady = true; sync(); },
    onStateChange: e => { paused = e.data === 2; if (e.data === 0) next(); pzUi(); },
    onError: () => { next(); } } });
}
function sync() {
  if (!ytReady || !yt) return;
  const v = items[0] ? items[0].vid : "";
  if (v !== curVid) { curVid = v; if (v) yt.loadVideoById(v); else yt.stopVideo(); }
  const i = $("#idle"); if (i) i.style.display = v ? "none" : "grid";
}
function pzUi() { const b = $("#pz"); if (b) b.innerHTML = svg(paused ? "play" : "pause") + (paused ? "PLAY" : "PAUSE"); }

function buildGuest() {
  $("#app").innerHTML = '<div class="gx"><header class="gbar"><span class="brand"><span class="mark">' + LOGO + '</span>' + brandName() + '</span><span class="pill"><span class="dot" id="dot"></span><b>' + esc(code) + '</b></span></header><div class="gnow"><div class="lbl">Now singing</div><div id="np"></div></div><div class="gbody"><div class="card">' + formHtml(false) + '</div><div class="card"><div class="lbl" id="qh"></div><div id="qbox"></div></div></div></div>';
  wireForm(false);
}

function update() {
  const now = items[0], st = { live: "Live", connecting: "Connecting…", lost: "Reconnecting…", nohost: "Waiting for host…", retry: "Starting…", err: "Connection error" }[status] || "Starting…";
  const dot = $("#dot"); if (dot) dot.className = "dot " + (status === "live" ? "live" : status === "err" ? "err" : ""); const sp = $("#st"); if (sp) sp.textContent = st;
  const ttl = s => esc(s.title || "Loading title…"), th = s => '<img class="thumb" alt="" src="https://i.ytimg.com/vi/' + esc(s.vid) + '/mqdefault.jpg">';
  $("#np").innerHTML = now ? '<div class="row">' + th(now) + '<div class="t"><b>' + ttl(now) + "</b><small>Singer: <b>" + esc(now.by) + "</b></small></div>" + (paused ? "" : '<span class="eq"><s></s><s></s><s></s></span>') + "</div>" : '<p class="mut" style="margin:0">Nothing playing yet.</p>';
  const rest = items.slice(1);
  $("#qh").textContent = isHost ? "Up next" : "Up next · " + items.length + "/" + MAX + " in queue";
  if (isHost) $("#qh").textContent = "Up next · " + items.length + "/" + MAX;
  $("#qbox").innerHTML = rest.length ? '<div class="q">' + rest.map(s => '<div class="row">' + th(s) + '<div class="t"><b>' + ttl(s) + "</b><small>Singer: <b>" + esc(s.by) + "</b></small></div>" + ((isHost || s.byId === uid) ? '<button class="x" data-rm="' + esc(s.id) + '" title="Remove" aria-label="Remove song">' + I.x + '</button>' : "") + "</div>").join("") + "</div>" : '<div class="empty"><i>' + I.note + '</i>Queue is currently empty</div>';
  document.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => act({ t: "rm", id: b.dataset.rm }));
  const full = items.length >= MAX, ab = $("#add"); document.querySelectorAll("[data-add]").forEach(b => { if (full) b.disabled = true; });
  if ($("#pnl")) { if ($("#tabs").children.length !== 1 + (hasSearch() ? 1 : 0) + (isHost ? 1 : 0)) renderForm(); if (!tabSet && book.length && tab !== "book") { tab = "book"; renderForm(); } else if (tab === "book") renderBook(); } if (ab) { ab.disabled = full; ab.textContent = full ? "Queue is full (8/8)" : "Add to queue"; }
  if (isHost) { $("#skip").disabled = !now; pzUi(); sync(); }
}

document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#modal").style.display === "grid" && !modalLocked) closeModal(); });
window.addEventListener("hashchange", route);
route();
