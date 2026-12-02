const $ = (id) => document.getElementById(id);
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const DEFAULT_URL = "https://www.facebook.com/professional_dashboard/monetization";

let urls = load("urls", { bonus: DEFAULT_URL, mon: DEFAULT_URL });
let bonuses = load("bonuses", []);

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
  bonuses.forEach((b) => {
    const row = document.createElement("div"); row.className = "item";
    const left = document.createElement("div");
    const name = document.createElement("div"); name.textContent = b.title; if (b.done) name.className = "done";
    const sub = document.createElement("div"); sub.className = "muted";
    if (b.due) { const n = daysLeft(b.due); sub.textContent = n < 0 ? "Expired" : n === 0 ? "Ends today" : n + " day(s) left"; if (n <= 1 && !b.done) sub.className = "muted late"; }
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
$("saveU").onclick = () => {
  urls = { bonus: $("uBonus").value.trim() || DEFAULT_URL, mon: $("uMon").value.trim() || DEFAULT_URL };
  save("urls", urls);
};

let deferred;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; $("install").hidden = false; });
$("install").onclick = () => deferred && deferred.prompt();

$("uBonus").value = urls.bonus; $("uMon").value = urls.mon;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
if ("Notification" in window && Notification.permission === "granted") $("notif").textContent = "Notifications are on";
render(); renderLast(); checkDue();
setInterval(() => { renderLast(); checkDue(); }, 60000);
