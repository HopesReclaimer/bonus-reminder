const $ = (id) => document.getElementById(id);
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const DEFAULT_URL = "https://www.facebook.com/professional_dashboard/monetization";

let urls = load("urls", { bonus: DEFAULT_URL, mon: DEFAULT_URL });
let bonuses = load("bonuses", []);
let cfg = load("cfg", { goal: 25, payDay: 21 });
let marks = load("daymarks", {});

/* ---------- reading text ---------- */
const MON = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)[a-z]*\\.?";
const D = "(?:" + MON + "\\s+\\d{1,2}(?:,?\\s+\\d{4})?|\\d{1,2}\\s+" + MON + "(?:,?\\s+\\d{4})?|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4})";
const SEP = "\\s*(?:-|\u2013|\u2014|to|until|through)\\s*";
const RANGE = new RegExp("(" + D + ")" + SEP + "(" + D + ")", "i");
const SHORT = new RegExp("(" + MON + "\\s+\\d{1,2})" + SEP + "(\\d{1,2})(?:,?\\s+(\\d{4}))?\\b", "i");
const MONEY = /\$\s?\d[\d,]*(?:\.\d{1,2})?/;
const LABEL = /(estimated|earning|revenue|balance|payout|this month|total|approximate)/i;
const DEAD = /(ended|expired|no longer|not eligible|not available)/i;
const FLUFF = /(learn more|what is|how to|how it works|eligib|terms|about|invitation|tips|view all|see all|requirement|guideline|policy)/i;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const hash = (s) => { let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36); };

function dayRange(text) {
  const FULL = new RegExp("^(?:from\\s+|days?\\s+)?(\\d{1,2})(?:st|nd|rd|th)?" + SEP + "(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(" + MON + "))?(?:,?\\s+(\\d{4}))?$", "i");
  const LOOSE = /(?<![$\d\/.:-])\b(\d{1,2})\s*(?:-|\u2013|\u2014|to)\s*(\d{1,2})\b(?![\d%\/.:-]|\s*(?:%|videos?|views?|posts?|reels?|minutes?|mins?|seconds?|hours?|followers?|days?|k\b))/i;
  for (const seg of text.split(" | ")) {
    let m = seg.match(FULL), mon = null, yr = null;
    if (m) { mon = m[3] || null; yr = m[4] || null; }
    else if (!seg.includes("$")) m = seg.match(LOOSE);
    if (!m) continue;
    const a = +m[1], b = +m[2];
    if (a < 1 || b > 31 || b < a) continue;
    let name = mon ? mon.slice(0, 3) : MONTHS[new Date().getMonth()];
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
function cleanBonuses(list) {
  const out = [], names = new Set(), sigs = new Set();
  list.forEach((b) => {
    const key = norm(b.title || "");
    const sig = (b.range ? b.range.start + "|" + b.range.end : "") + "|" + (b.amount || "");
    if (!key || (!b.range && !b.amount && !b.when && !(b.details && b.details.length >= 2))) return;
    if ([...names].some((k) => k.includes(key) || key.includes(k)) || (sig !== "|" && sigs.has(sig))) return;
    names.add(key); sigs.add(sig); out.push(b);
  });
  return out.slice(0, 4);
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
  const out = [];
  const isTitle = (l) => /bonus/i.test(l) && l.length <= 60 && l.split(/\s+/).length <= 8 && !FLUFF.test(l);
  const pickAmount = (arr) => {
    let first = "";
    for (const x of arr) {
      const m = x && x.match(MONEY); if (!m) continue;
      if (/(earn|up to|bonus|reward|get|receive|win|extra)/i.test(x)) return m[0].replace(/\s/g, "");
      if (!first) first = m[0].replace(/\s/g, "");
    }
    return first;
  };
  lines.forEach((l, i) => {
    if (!isTitle(l)) return;
    let end = i + 1; while (end < lines.length && end < i + 13 && !isTitle(lines[end])) end++;
    const body = lines.slice(i + 1, end);
    const ctx = [l, ...body.slice(0, 6)].join(" | ");
    if (DEAD.test(ctx)) return;
    const near = [lines[i - 2], lines[i - 1]].filter((x) => x && !isTitle(x) && /(earn|up to|reward|bonus)/i.test(x));
    const w = ctx.match(/\d+\s+(?:day|days|hour|hours)\s+(?:left|remaining)/i);
    const details = body.filter((x) => x.length >= 4 && x.length <= 160 && !/^[\s$\d.,|:\u2013\u2014-]+$/.test(x) && !(x.length < 25 && findRange(x)) && !/(learn more|see more|view all|see all|tap to)/i.test(x)).slice(0, 8);
    out.push({ title: l, amount: pickAmount([l, ...body.slice(0, 8), ...near]), when: w ? w[0] : "", range: findRange(ctx) || findRange(near.join(" | ")), details });
  });
  return { money, moneyRange, bonuses: cleanBonuses(out) };
}

/* ---------- earnings card ---------- */
function daysToPayout(day) {
  const n = new Date(), today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  let t = new Date(n.getFullYear(), n.getMonth(), day);
  if (t < today) t = new Date(n.getFullYear(), n.getMonth() + 1, day);
  return Math.round((t - today) / 864e5);
}
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
function renderSummary() {
  const s = load("snap", null);
  if (!s || s.money == null) return;
  $("money").textContent = "$" + s.money.toFixed(2);
  $("period").textContent = s.moneyRange ? "Period: " + s.moneyRange.start + " \u2192 " + s.moneyRange.end : "";
  $("fill").style.width = Math.min(100, (s.money / cfg.goal) * 100) + "%";
  const left = Math.max(0, cfg.goal - s.money);
  $("goalText").textContent = (left > 0 ? "$" + left.toFixed(2) + " to reach $" + cfg.goal : "Goal of $" + cfg.goal + " reached") +
    " \u00b7 payout on the " + ord(cfg.payDay) + " in " + daysToPayout(cfg.payDay) + " day(s) \u00b7 updated " + new Date(s.seenAt).toLocaleString();
}

/* ---------- bonus cards ---------- */
function daysLeft(due) { return Math.ceil((new Date(due + "T23:59:59") - Date.now()) / 864e5); }
function dayInfo(b) {
  if (!b.range) return null;
  const s = parseDate(b.range.start), e = parseDate(b.range.end);
  if (!s || !e || e < s) return null;
  s.setHours(0, 0, 0, 0); e.setHours(0, 0, 0, 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return { s, e, today, n: Math.round((e - s) / 864e5) + 1 };
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

let overrides = load("bonusDays", {});
function taskProgress(lines) {
  const re = /(?<![\d\/])(\d[\d,]*)\s*(?:\/|of)\s*(\d[\d,]*)(?![\d\/]|\.\d)/i;
  for (const l of lines || []) {
    const m = l.match(re);
    if (!m || !/[a-z]{3,}/i.test(l.replace(re, ""))) continue;
    const n = +m[1].replace(/,/g, ""), t = +m[2].replace(/,/g, "");
    if (t >= 2 && n <= t) return { n, t, text: l.length > 70 ? l.slice(0, 70) + "..." : l };
  }
  return null;
}

function renderBonuses() {
  const box = $("bonusCards"); box.textContent = "";
  const list = bonuses.filter((b) => !b.hidden).map((b) => {
    const ov = overrides[b.id];
    return { ...b, orig: b, ov: !!ov, range: ov ? { start: ov.start, end: ov.end, approx: true } : b.range };
  }).filter((b) => { const i = dayInfo(b); return !(i && i.e < i.today && !b.range.approx); });
  list.forEach((b, idx) => {
    const id = b.id;
    const card = el("div", "card bonus" + (idx > 0 ? " small" : ""));
    const head = el("div", "bhead");
    head.append(el("div", "btitle", b.title));
    const x = el("button", "small alt", "\u00d7"); x.title = "Hide this";
    x.onclick = () => { b.orig.hidden = true; save("bonuses", bonuses); renderBonuses(); };
    head.append(x); card.append(head);
    if (b.amount) { card.append(el("div", "muted", "Bonus amount")); card.append(el("div", "bamt", b.amount)); }
    const info = dayInfo(b);
    const sub = el("div", "muted", b.range ? rangeText(b.range) : b.due ? "Ends " + b.due + " (" + daysLeft(b.due) + " days left)" : b.when || "");
    if (info && info.e.getTime() - info.today.getTime() <= 864e5) sub.className = "muted late";
    card.append(sub);
    if (info) {
      let on = 0;
      if (info.n <= 14) {
        const row = el("div", "days");
        for (let i = 0; i < info.n; i++) {
          const d = new Date(info.s.getTime() + i * 864e5);
          const key = id + ":" + isoDate(d);
          const filled = key in marks ? marks[key] : d <= info.today;
          if (filled) on++;
          const seg = el("div", "seg" + (filled ? " on" : "") + (d.getTime() === info.today.getTime() ? " today" : ""), String(d.getDate()));
          seg.onclick = () => { marks[key] = !filled; save("daymarks", marks); renderBonuses(); };
          row.append(seg);
        }
        card.append(row);
      } else {
        on = Math.max(0, Math.min(info.n, Math.round((info.today - info.s) / 864e5) + 1));
        const bar = el("div", "bar"), fill = el("div"); fill.style.width = (on / info.n) * 100 + "%";
        bar.append(fill); card.append(bar);
      }
      card.append(el("div", "muted", on + " of " + info.n + " days" + (info.n <= 14 ? " \u00b7 tap a day to fill or clear it" : "")));
    }
    const pr = taskProgress(b.details);
    if (pr) {
      card.append(el("div", "muted", "Task progress: " + pr.text));
      const bar = el("div", "bar"), fill = el("div"); fill.style.width = Math.min(100, (pr.n / pr.t) * 100) + "%";
      bar.append(fill); card.append(bar);
    }
    const sd = el("details", "how");
    sd.append(el("summary", "", info ? "Change the days" : "No dates found - set the days"));
    const row = el("div", "row");
    const fi = el("input"); fi.type = "number"; fi.min = 1; fi.max = 31; fi.placeholder = "From day (1)";
    const ti = el("input"); ti.type = "number"; ti.min = 1; ti.max = 31; ti.placeholder = "To day (7)";
    const ok = el("button", "small", "Set");
    ok.onclick = () => {
      const a = +fi.value, c = +ti.value;
      if (!a || !c || c < a || c > 31) return;
      const name = MONTHS[new Date().getMonth()];
      overrides[id] = { start: name + " " + a, end: name + " " + c };
      save("bonusDays", overrides); renderBonuses();
    };
    row.append(fi, ti, ok); sd.append(row);
    if (b.ov) {
      const rs = el("button", "small alt", "Use the dates from the page");
      rs.onclick = () => { delete overrides[id]; save("bonusDays", overrides); renderBonuses(); };
      sd.append(rs);
    }
    card.append(sd);
    if (b.details && b.details.length) {
      const dd = el("details", "how"); dd.append(el("summary", "", "How to get this bonus"));
      const ul = el("ul"); b.details.forEach((t) => ul.append(el("li", "", t))); dd.append(ul); card.append(dd);
    }
    box.append(card);
  });
}
const render = renderBonuses;

/* ---------- applying results ---------- */
function applyParsed(p) {
  const old = load("snap", null);
  const list = cleanBonuses(p.bonuses || []);
  if (p.money === null && !list.length) { $("pasteMsg").textContent = "Could not find earnings or bonuses in that text."; return; }
  const oldTitles = new Set(((old && old.bonuses) || []).map((b) => b.title));
  const snap = { ...p, bonuses: list, money: p.money !== null ? p.money : old ? old.money : null, moneyRange: p.moneyRange || (old && old.moneyRange) || null, seenAt: Date.now() };
  save("snap", snap);
  const prevHidden = {}; bonuses.filter((b) => b.auto).forEach((b) => (prevHidden[b.id] = b.hidden));
  bonuses = bonuses.filter((b) => !b.auto);
  list.forEach((b) => {
    const end = b.range && parseDate(b.range.end), id = "a" + hash(norm(b.title));
    bonuses.push({ id, title: b.title, amount: b.amount || "", details: b.details || [], when: b.when || "", due: end ? isoDate(end) : "", auto: true, range: b.range, hidden: !!prevHidden[id] });
  });
  save("bonuses", bonuses);
  const fresh = list.filter((b) => !oldTitles.has(b.title));
  if (old && fresh.length) notify("New extra bonus", fresh.map((b) => b.title).join(", "), "new-bonus");
  $("pasteMsg").textContent = "Updated: " + (p.money !== null ? "$" + p.money.toFixed(2) + ", " : "") + list.length + " bonus(es) found.";
  markChecked(); renderSummary(); renderBonuses(); checkDue();
}

/* ---------- opening Facebook ---------- */
function openInApp(url) {
  const ua = navigator.userAgent, enc = encodeURIComponent(url), style = cfg.linkStyle || "https";
  if (/Android/i.test(ua)) {
    if (style === "browser") window.open(url, "_blank");
    else if (style === "modal") location.href = `intent://facewebmodal/f?href=${enc}#Intent;scheme=fb;package=com.facebook.katana;S.browser_fallback_url=${enc};end`;
    else {
      let u; try { u = new URL(url); } catch { u = null; }
      if (!u) { window.open(url, "_blank"); return; }
      location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.facebook.katana;S.browser_fallback_url=${enc};end`;
    }
  } else if (/iPhone|iPad/i.test(ua)) location.href = "fb://facewebmodal/f?href=" + enc;
  else { window.open(url, "_blank"); $("hint").textContent = "The Facebook app can only be opened on a phone. Opened in the browser instead."; }
  markChecked();
}
function markChecked() { save("last", Date.now()); renderLast(); }
function renderLast() {
  const t = load("last", 0), el2 = $("last");
  if (!t) { el2.textContent = "Not checked yet."; return; }
  const h = Math.floor((Date.now() - t) / 3.6e6);
  el2.textContent = "Last checked: " + (h < 1 ? "less than 1 hour ago" : h + " hours ago");
  el2.className = h >= 12 ? "muted late" : "muted";
}

/* ---------- notifications and calendar ---------- */
async function notify(title, body, tag) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification(title, { body, tag, icon: "icon-192.png", badge: "icon-192.png" });
}
function checkDue() {
  const sent = load("sent", {});
  bonuses.filter((b) => !b.hidden && b.due).forEach((b) => {
    const n = daysLeft(b.due);
    if (n >= 0 && n <= 2) {
      const key = b.id + ":" + n;
      if (!sent[key]) { sent[key] = 1; notify("Bonus ending soon", b.title + (n === 0 ? " ends today" : " ends in " + n + " day(s)"), key); }
    }
  });
  save("sent", sent);
}
function makeIcs(times) {
  const pad = (n) => String(n).padStart(2, "0"), now = new Date();
  const day = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BonusReminder//EN"];
  times.forEach((t, i) => {
    const [h, m] = t.split(":");
    lines.push("BEGIN:VEVENT", "UID:bonus-reminder-" + i + "@local", "DTSTAMP:" + day + "T000000Z", "DTSTART:" + day + "T" + h + m + "00", "DURATION:PT15M", "RRULE:FREQ=DAILY",
      "SUMMARY:Check Facebook extra bonus", "DESCRIPTION:Open Facebook monetization and check for new bonuses.",
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Check Facebook extra bonus", "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

/* ---------- screenshot reading ---------- */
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

/* ---------- buttons ---------- */
$("openBonus").onclick = () => openInApp(urls.bonus);
$("openMon").onclick = () => openInApp(urls.mon);
$("checked").onclick = markChecked;
$("addB").onclick = () => {
  const t = $("bTitle").value.trim(), a = +$("bFrom").value, b = +$("bTo").value;
  if (!t || !a || !b || b < a || b > 31) { alert("Enter a name and a day range like 1 to 7."); return; }
  const name = MONTHS[new Date().getMonth()], end = parseDate(name + " " + b);
  bonuses.push({ id: "m" + Date.now().toString(36), title: t, amount: $("bAmt").value.trim(), details: $("bDetails").value.split("\n").map((s) => s.trim()).filter(Boolean), when: "", due: end ? isoDate(end) : "", manual: true, range: { start: name + " " + a, end: name + " " + b, approx: true } });
  save("bonuses", bonuses);
  $("bTitle").value = $("bFrom").value = $("bTo").value = $("bAmt").value = $("bDetails").value = "";
  renderBonuses(); checkDue();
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
$("readBtn").onclick = () => applyParsed(parsePage($("paste").value));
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
    text = text.replace(/\bS(?=\d)/g, "$");
    $("paste").value = text;
    applyParsed(parsePage(text));
  } catch { msg.textContent = "Could not read the screenshot. Check your internet and try again."; }
  e.target.value = "";
};
$("saveU").onclick = () => {
  urls = { bonus: $("uBonus").value.trim() || DEFAULT_URL, mon: $("uMon").value.trim() || DEFAULT_URL };
  save("urls", urls);
  cfg = { goal: Number($("goal").value) || 25, payDay: Number($("payDay").value) || 21, linkStyle: $("linkStyle").value }; save("cfg", cfg); renderSummary();
};
let deferred;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; $("install").hidden = false; });
$("install").onclick = () => deferred && deferred.prompt();

/* ---------- start ---------- */
$("goal").value = cfg.goal; $("payDay").value = cfg.payDay; $("linkStyle").value = cfg.linkStyle || "https";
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
renderBonuses(); renderLast(); renderSummary(); checkDue();
setInterval(() => { renderLast(); checkDue(); renderBonuses(); }, 60000);
