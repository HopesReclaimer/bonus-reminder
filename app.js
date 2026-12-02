const $ = (id) => document.getElementById(id);
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const DEFAULT_URL = "https://www.facebook.com/professional_dashboard/monetization";

let urls = load("urls", { bonus: DEFAULT_URL, mon: DEFAULT_URL });
let bonuses = load("bonuses", []);
let cfg = load("cfg", { goal: 25, payDay: 21 });

const MON = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)[a-z]*\\.?";
const D = "(?:" + MON + "\\s+\\d{1,2}(?:,?\\s+\\d{4})?|\\d{1,2}\\s+" + MON + "(?:,?\\s+\\d{4})?|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4})";
const SEP = "\\s*(?:-|\u2013|\u2014|to|until|through)\\s*";
const RANGE = new RegExp("(" + D + ")" + SEP + "(" + D + ")", "i");
const SHORT = new RegExp("(" + MON + "\\s+\\d{1,2})" + SEP + "(\\d{1,2})(?:,?\\s+(\\d{4}))?\\b", "i");
const MONEY = /\$\s?\d[\d,]*(?:\.\d{1,2})?/;
const LABEL = /(estimated|earning|revenue|balance|payout|this month|total|approximate)/i;
const DEAD = /(ended|expired|no longer|not eligible|not available)/i;

function dayRange(text) {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const FULL = new RegExp("^(?:from\\s+|days?\\s+)?(\\d{1,2})(?:st|nd|rd|th)?" + SEP + "(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(" + MON + "))?(?:,?\\s+(\\d{4}))?$", "i");
  const LOOSE = /(?<![$\d\/.:-])\b(\d{1,2})\s*(?:-|\u2013|\u2014|to)\s*(\d{1,2})\b(?![\d%\/.:-]|\s*(?:%|videos?|views?|posts?|reels?|minutes?|mins?|seconds?|hours?|followers?|days?|k\b))/i;
  for (const seg of text.split(" | ")) {
    let m = seg.match(FULL), mon = null, yr = null;
    if (m) { mon = m[3] || null; yr = m[4] || null; }
    else if (!seg.includes("$")) m = seg.match(LOOSE);
    if (!m) continue;
    const a = +m[1], b = +m[2];
    if (a < 1 || b > 31 || b < a) continue;
    let name = mon ? mon.slice(0, 3) : names[new Date().getMonth()];
    name = name[0].toUpperCase() + name.slice(1).toLowerCase();
    return { start: name + " " + a, end: name + " " + b + (yr ? ", " + yr : ""), approx: !mon };
  }
  return null;
}
function findRange(text) {
  let m = text.match(RANGE);
  if (m) return { start: m[1].trim(), end: m[2].trim() };
  m = text.match(SHORT);
  if (m) { const mon = m[1].split(/\s+/)[0]; return { start: m[1].trim(), end: mon + " " + m[2] + (m[3] ? ", " + m[3] : "") }; }
  return dayRange(text);
}
function parseDate(s) {
  if (!s || !/[a-z]/i.test(s)) return null;
  const y = new Date().getFullYear();
  let d = new Date(/\d{4}/.test(s) ? s : s + ", " + y);
  if (isNaN(d)) return null;
  if (!/\d{4}/.test(s) && d < new Date(Date.now() - 60 * 864e5)) d = new Date(s + ", " + (y + 1));
  return d;
}
const isoDate = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function rangeText(r) {
  if (!r) return "";
  const end = parseDate(r.end);
  let t = r.start + " \u2192 " + r.end;
  if (end) { end.setHours(23, 59, 59); const n = Math.ceil((end - Date.now()) / 864e5); t += n < 0 ? " (ended)" : n === 0 ? " (ends today)" : " (" + n + " days left)"; }
  return t;
}
function parsePage(text) {
  const lines = text.split("\n").map((s) => s.trim()).filter(Boolean);
  let money = null, moneyRange = null;
  for (let i = 0; i < lines.length && money === null; i++) {
    const m = lines[i].match(MONEY);
    if (!m || /bonus/i.test(lines[i])) continue;
    const ctx = [lines[i - 2], lines[i - 1], lines[i], lines[i + 1]].filter(Boolean).join(" ");
    if (LABEL.test(ctx)) { money = parseFloat(m[0].replace(/[$,\s]/g, "")); moneyRange = findRange(lines.slice(Math.max(0, i - 3), i + 4).join(" | ")); }
  }
  const out = [], seen = new Set();
  lines.forEach((l, i) => {
    if (!/bonus/i.test(l) || l.length > 90) return;
    let end = i + 1; while (end < lines.length && end < i + 5 && !/bonus/i.test(lines[end])) end++;
    const ctx = lines.slice(i, end).join(" | ");
    if (DEAD.test(ctx) || seen.has(l.toLowerCase())) return;
    seen.add(l.toLowerCase());
    const amt = ctx.match(MONEY);
    out.push({ title: l, amount: amt ? amt[0] : "", range: findRange(ctx) });
  });
  return { money, moneyRange, bonuses: out.slice(0, 6) };
}

function daysToPayout(day) {
  const n = new Date(), today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  let t = new Date(n.getFullYear(), n.getMonth(), day);
  if (t < today) t = new Date(n.getFullYear(), n.getMonth() + 1, day);
  return Math.round((t - today) / 864e5);
}
function renderSummary() {
  const s = load("snap", null);
  if (!s || s.money == null) return;
  $("money").textContent = "$" + s.money.toFixed(2);
  $("period").textContent = s.moneyRange ? "Period: " + s.moneyRange.start + " \u2192 " + s.moneyRange.end : "";
  $("fill").style.width = Math.min(100, (s.money / cfg.goal) * 100) + "%";
  const left = Math.max(0, cfg.goal - s.money);
  $("goalText").textContent = (left > 0 ? "$" + left.toFixed(2) + " to reach $" + cfg.goal : "Goal of $" + cfg.goal + " reached") +
    " \u00b7 payout on the " + cfg.payDay + "th in " + daysToPayout(cfg.payDay) + " day(s) \u00b7 updated " + new Date(s.seenAt).toLocaleString();
}
function applyParsed(p) {
  const old = load("snap", null);
  if (p.money === null && !p.bonuses.length) { $("pasteMsg").textContent = "Could not find earnings or bonuses in that text."; return; }
  const oldTitles = new Set(((old && old.bonuses) || []).map((b) => b.title));
  const snap = { ...p, money: p.money !== null ? p.money : old ? old.money : null, moneyRange: p.moneyRange || (old && old.moneyRange) || null, seenAt: Date.now() };
  save("snap", snap);
  const prevDone = {}; bonuses.filter((b) => b.auto).forEach((b) => (prevDone[b.title] = b.done));
  bonuses = bonuses.filter((b) => !b.auto);
  p.bonuses.forEach((b) => {
    const end = b.range && parseDate(b.range.end);
    const title = b.title + (b.amount ? " " + b.amount : "");
    bonuses.push({ id: "a" + btoa(unescape(encodeURIComponent(b.title))).slice(0, 10), title, due: end ? isoDate(end) : "", auto: true, range: b.range, done: !!prevDone[title] });
  });
  save("bonuses", bonuses);
  const fresh = p.bonuses.filter((b) => !oldTitles.has(b.title));
  if (old && fresh.length) notify("New extra bonus", fresh.map((b) => b.title).join(", "), "new-bonus");
  $("pasteMsg").textContent = "Updated: " + (p.money !== null ? "$" + p.money.toFixed(2) + ", " : "") + p.bonuses.length + " bonus(es) found.";
  markChecked(); renderSummary(); render(); checkDue();
}

function openInApp(url) {
  const ua = navigator.userAgent;
  const enc = encodeURIComponent(url);
  if (/Android/i.test(ua)) {
    location.href = `intent://facewebmodal/f?href=${enc}#Intent;scheme=fb;package=com.facebook.katana;S.browser_fallback_url=${enc};end`;
  } else if (/iPhone|iPad/i.test(ua)) {
    location.href = "fb://facewebmodal/f?href=" + enc;
  } else {
    window.open(url, "_blank");
    $("hint").textContent = "The Facebook app can only be opened on a phone. Opened in the browser instead.";
  }
  markChecked();
}

function markChecked() { save("last", Date.now()); renderLast(); }

function renderLast() {
  const t = load("last", 0);
  const el = $("last");
  if (!t) { el.textContent = "Not checked yet."; return; }
  const h = Math.floor((Date.now() - t) / 3.6e6);
  el.textContent = "Last checked: " + (h < 1 ? "less than 1 hour ago" : h + " hours ago");
  el.className = h >= 12 ? "muted late" : "muted";
}

function daysLeft(due) {
  const d = new Date(due + "T23:59:59");
  return Math.ceil((d - Date.now()) / 864e5);
}

function render() {
  const list = $("list"); list.textContent = "";
  bonuses.sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  bonuses.filter((b) => !(b.auto && b.due && daysLeft(b.due) < 0 && !(b.range && b.range.approx))).forEach((b) => {
    const row = document.createElement("div"); row.className = "item";
    const left = document.createElement("div");
    const name = document.createElement("div"); name.textContent = b.title; if (b.done) name.className = "done";
    const sub = document.createElement("div"); sub.className = "muted";
    if (b.range) { sub.textContent = rangeText(b.range); if (b.due && daysLeft(b.due) <= 1 && !b.done) sub.className = "muted late"; } else if (b.due) { const n = daysLeft(b.due); sub.textContent = n < 0 ? "Expired" : n === 0 ? "Ends today" : n + " day(s) left"; if (n <= 1 && !b.done) sub.className = "muted late"; }
    left.append(name, sub);
    const btns = document.createElement("div");
    const d = document.createElement("button"); d.className = "small alt"; d.textContent = b.done ? "Undo" : "Done";
    d.onclick = () => { b.done = !b.done; save("bonuses", bonuses); render(); };
    const x = document.createElement("button"); x.className = "small alt"; x.textContent = "X";
    x.onclick = () => { bonuses = bonuses.filter((i) => i.id !== b.id); save("bonuses", bonuses); render(); };
    btns.append(d, " ", x);
    row.append(left, btns); list.append(row);
  });
  if (!bonuses.length) list.innerHTML = '<div class="muted">No bonuses added yet.</div>';
}

async function notify(title, body, tag) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification(title, { body, tag, icon: "icon-192.png", badge: "icon-192.png" });
}

function checkDue() {
  const sent = load("sent", {});
  bonuses.filter((b) => !b.done && b.due).forEach((b) => {
    const n = daysLeft(b.due);
    if (n >= 0 && n <= 2) {
      const key = b.id + ":" + n;
      if (!sent[key]) { sent[key] = 1; notify("Bonus ending soon", b.title + (n === 0 ? " ends today" : " ends in " + n + " day(s)"), key); }
    }
  });
  save("sent", sent);
}

function makeIcs(times) {
  const pad = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const day = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BonusReminder//EN"];
  times.forEach((t, i) => {
    const [h, m] = t.split(":");
    lines.push("BEGIN:VEVENT", "UID:bonus-reminder-" + i + "@local", "DTSTAMP:" + day + "T000000Z",
      "DTSTART:" + day + "T" + h + m + "00", "DURATION:PT15M", "RRULE:FREQ=DAILY",
      "SUMMARY:Check Facebook extra bonus", "DESCRIPTION:Open Facebook monetization and check for new bonuses.",
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Check Facebook extra bonus", "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

$("openBonus").onclick = () => openInApp(urls.bonus);
$("openMon").onclick = () => openInApp(urls.mon);
$("checked").onclick = markChecked;
$("addB").onclick = () => {
  const t = $("bTitle").value.trim(); if (!t) return;
  bonuses.push({ id: Date.now().toString(36), title: t, due: $("bDue").value, done: false });
  save("bonuses", bonuses); $("bTitle").value = ""; $("bDue").value = ""; render(); checkDue();
};
$("notif").onclick = async () => {
  if (!("Notification" in window)) { alert("This browser does not support notifications."); return; }
  const r = await Notification.requestPermission();
  $("notif").textContent = r === "granted" ? "Notifications are on" : "Notifications blocked";
  if (r === "granted") { notify("Bonus Reminder", "Notifications are working.", "test"); checkDue(); }
};
$("ics").onclick = () => {
  const blob = new Blob([makeIcs([$("t1").value, $("t2").value])], { type: "text/calendar" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "bonus-reminder.ics"; a.click();
};
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load")); document.head.append(s); });
}
async function prepImage(file) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext("2d"); x.drawImage(bmp, 0, 0);
  const img = x.getImageData(0, 0, c.width, c.height), d = img.data; let sum = 0;
  for (let i = 0; i < d.length; i += 16) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
  if (sum / (d.length / 16) < 110) { for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } x.putImageData(img, 0, 0); }
  return c;
}
$("shotBtn").onclick = () => $("shot").click();
$("shot").onchange = async (e) => {
  const files = [...e.target.files]; if (!files.length) return;
  const msg = $("pasteMsg");
  try {
    msg.textContent = "Loading reader (first time needs internet)...";
    if (!window.Tesseract) await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js");
    const worker = await Tesseract.createWorker("eng", 1, { logger: (m) => { if (m.status === "recognizing text") msg.textContent = "Reading screenshot... " + Math.round(m.progress * 100) + "%"; } });
    let text = "";
    for (const f of files) { const r = await worker.recognize(await prepImage(f)); text += r.data.text + "\n"; }
    await worker.terminate();
    text = text.replace(/\bS(?=\d[\d,]*\.\d{2}\b)/g, "$");
    $("paste").value = text;
    applyParsed(parsePage(text));
  } catch { msg.textContent = "Could not read the screenshot. Check your internet and try again."; }
  e.target.value = "";
};
$("readBtn").onclick = () => applyParsed(parsePage($("paste").value));
$("saveU").onclick = () => {
  cfg = { goal: Number($("goal").value) || 25, payDay: Number($("payDay").value) || 21 }; save("cfg", cfg); renderSummary();
  urls = { bonus: $("uBonus").value.trim() || DEFAULT_URL, mon: $("uMon").value.trim() || DEFAULT_URL };
  save("urls", urls);
};

let deferred;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; $("install").hidden = false; });
$("install").onclick = () => deferred && deferred.prompt();

$("goal").value = cfg.goal; $("payDay").value = cfg.payDay;
$("uBonus").value = urls.bonus; $("uMon").value = urls.mon;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
if ("Notification" in window && Notification.permission === "granted") $("notif").textContent = "Notifications are on";
if (location.hash.startsWith("#sync=")) {
  try {
    const b64 = location.hash.slice(6).replace(/-/g, "+").replace(/_/g, "/");
    const p = JSON.parse(decodeURIComponent(escape(atob(b64))));
    history.replaceState(null, "", location.pathname);
    applyParsed({ money: p.money ?? null, moneyRange: p.moneyRange || null, bonuses: p.bonuses || [] });
  } catch { $("pasteMsg").textContent = "Could not read that link."; }
}
const shared = new URLSearchParams(location.search);
const sharedText = shared.get("text") || shared.get("title");
if (sharedText) { $("paste").value = sharedText; history.replaceState(null, "", location.pathname); applyParsed(parsePage(sharedText)); }
render(); renderLast(); renderSummary(); checkDue();
setInterval(() => { renderLast(); checkDue(); }, 60000);
