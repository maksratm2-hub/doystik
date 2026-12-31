const api = globalThis.browser ?? chrome;
const isChrome = !!globalThis.chrome?.offscreen;
const PAGE = "https://maksratm2-hub.github.io/doystik/";

// ---- включение ----
async function settings() {
  const s = await api.storage.local.get({ enabled: false, id: "", page: PAGE });
  if (!s.id) { s.id = newId(); await api.storage.local.set({ id: s.id }); }
  return s;
}
// Случайный длинный код: кто его не видел, тот не подключится
const newId = () => "pult-" + [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");

let queue = Promise.resolve();
const sync = restart => (queue = queue.then(() => doSync(restart)).catch(e => console.warn("Пульт:", e)));
async function doSync(restart) {
  const s = await settings();
  if (isChrome) {
    const open = await chrome.offscreen.hasDocument();
    if (open && (restart || !s.enabled)) await chrome.offscreen.closeDocument();
    if (s.enabled && (!open || restart)) await chrome.offscreen.createDocument({
      url: "offscreen.html#" + s.id, reasons: ["WEB_RTC"], justification: "Связь с телефоном-пультом"
    });
  } else if (!s.enabled) Hub.stop();
  else if (restart || Hub.id !== s.id) Hub.start(s.id);
}
sync();
api.runtime.onStartup.addListener(() => sync());
api.runtime.onInstalled.addListener(() => sync());

api.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== api.runtime.id || m?.to !== "bg") return;
  const job = m.m ? handlePhone(m.m) : popup(m);
  job.then(reply, e => { console.warn("Пульт:", e); reply(null); });
  return true;
});
async function popup(m) {
  if (m.cmd === "toggle") await api.storage.local.set({ enabled: !!m.on });
  if (m.cmd === "newcode") await api.storage.local.set({ id: newId() });
  if (m.cmd === "toggle" || m.cmd === "newcode") await sync(true);
  return settings();
}

// ---- команды с телефона ----
async function activeTab() {
  const w = await api.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
  const [t] = await api.tabs.query(w && w.type !== "popup" ? { active: true, windowId: w.id } : { active: true, currentWindow: true });
  return t;
}
async function toTab(tabId, msg) {
  msg = { pult: 1, ...msg };
  try { return await api.tabs.sendMessage(tabId, msg); } catch {}
  // Вкладка открыта ещё до установки расширения: добавляем скрипт сами
  try {
    await api.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content.js"] });
    return await api.tabs.sendMessage(tabId, msg);
  } catch { return null; } // служебная страница
}
const name = t => t.title || t.url || "Вкладка";
const MEDIA = new Set(["playpause", "seekback", "seekfwd", "mute", "volup", "voldown"]);
const YT = /^https:\/\/(www|m)\.youtube\.com\//;
let before = "maximized"; // каким было окно до полного экрана

async function setFull(tab, on) {
  const w = await api.windows.get(tab.windowId);
  if (on === (w.state === "fullscreen")) return;
  if (on) before = w.state === "minimized" ? "maximized" : w.state;
  await api.windows.update(w.id, { state: on ? "fullscreen" : before });
}
async function open(tab, url) {
  await setFull(tab, false);
  await api.tabs.update(tab.id, { url });
}

globalThis.handlePhone = async function (m) {
  const tab = await activeTab();
  if (!tab) return "Нет открытого окна";
  if (m.t === "hello") { toTab(tab.id, { toast: "Пульт подключён" }); return name(tab); }
  if (m.t !== "act") return;

  if (MEDIA.has(m.a)) {
    const r = await toTab(tab.id, { media: m.a });
    return r?.text || "На странице нет видео";
  }
  switch (m.a) {
    case "up": case "down": case "left": case "right": case "ok":
      return (await toTab(tab.id, { a: m.a })) ? undefined : "На этой странице стрелки не работают";
    case "next": case "prev": {
      const tabs = await api.tabs.query({ windowId: tab.windowId });
      tabs.sort((a, b) => a.index - b.index);
      const i = tabs.findIndex(t => t.id === tab.id);
      const to = tabs[(i + (m.a === "next" ? 1 : -1) + tabs.length) % tabs.length];
      await api.tabs.update(to.id, { active: true });
      return name(to);
    }
    case "back": { // сначала выходим из полного экрана, потом листаем историю
      const w = await api.windows.get(tab.windowId);
      const r = await toTab(tab.id, { unbig: 1 });
      if (r?.was || w.state === "fullscreen") { await setFull(tab, false); return name(tab); }
      try { await api.tabs.goBack(tab.id); return "Назад"; } catch { return "Назад некуда"; }
    }
    case "fullscreen": {
      const w = await api.windows.get(tab.windowId);
      const full = w.state === "fullscreen";
      const r = await toTab(tab.id, full ? { unbig: 1 } : { big: 1 });
      await setFull(tab, !full);
      return full ? "Обычный экран" : r?.on ? "Видео на весь экран" : "Браузер на весь экран";
    }
    case "youtube": await open(tab, "https://www.youtube.com/"); return "YouTube";
    case "search": {
      const q = String(m.q || "").trim();
      if (!q) return;
      await open(tab, (YT.test(tab.url || "") ? "https://www.youtube.com/results?search_query=" : "https://www.google.com/search?q=") + encodeURIComponent(q));
      return "Ищу: " + q;
    }
  }
};
