const api = globalThis.browser ?? chrome;
const isChrome = !!globalThis.chrome?.offscreen;
const PAGE = "https://maksratm2-hub.github.io/doystik/";
const WORDS = ["cats", "space", "synthwave", "retro games", "street food", "drift", "speedrun", "lego", "deep sea",
  "arduino", "parkour", "abandoned places", "stand up", "magic tricks", "tokyo walk", "drum solo", "robots", "volcano"];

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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const name = t => t.title || t.url || "Вкладка";
const MEDIA = { playpause: "Пауза / пуск", seekback: "−10 секунд", seekfwd: "+10 секунд", mute: "Звук вкл / выкл" };

globalThis.handlePhone = async function (m) {
  const tab = await activeTab();
  if (!tab) return "Нет открытого окна";
  if (m.t === "hello") { toTab(tab.id, { toast: "Телефон подключён" }); return name(tab); }
  if (m.t === "tilt") { await toTab(tab.id, { tilt: m.v, k: m.k }); return; }
  if (m.t !== "act") return;

  if (MEDIA[m.a]) {
    const r = await toTab(tab.id, { media: m.a });
    return r?.text || "Видео на странице не нашлось";
  }
  switch (m.a) {
    case "next": case "prev": {
      const tabs = await api.tabs.query({ windowId: tab.windowId });
      tabs.sort((a, b) => a.index - b.index);
      const i = tabs.findIndex(t => t.id === tab.id);
      const to = tabs[(i + (m.a === "next" ? 1 : -1) + tabs.length) % tabs.length];
      await api.tabs.update(to.id, { active: true });
      return name(to);
    }
    case "close": {
      const tabs = await api.tabs.query({ windowId: tab.windowId });
      if (tab.pinned) return "Закреплённую не закрываю";
      if (tabs.length < 2) return "Последнюю вкладку не закрываю";
      await api.tabs.remove(tab.id);
      return "Закрыто: " + name(tab);
    }
    case "restore": {
      const last = (await api.sessions.getRecentlyClosed({ maxResults: 5 })).find(s => s.tab);
      if (!last) return "Возвращать нечего";
      await api.sessions.restore(last.tab.sessionId);
      return "Вернул: " + name(last.tab);
    }
    case "back":
      try { await api.tabs.goBack(tab.id); return "Назад"; } catch { return "Назад некуда"; }
    case "top": await toTab(tab.id, { top: 1 }); return "Наверх";
    case "fullscreen": {
      const w = await api.windows.get(tab.windowId);
      await api.windows.update(w.id, { state: w.state === "fullscreen" ? "maximized" : "fullscreen" });
      return "Весь экран";
    }
    case "random": return randomVideo(tab);
  }
};

let randomBusy = false;
async function randomVideo(tab) {
  if (randomBusy) return "Уже ищу…";
  randomBusy = true;
  try {
    let id = tab.id;
    const onYT = /^https:\/\/(www|m)\.youtube\.com\//.test(tab.url || "");
    let r = onYT ? await toTab(id, { pick: 1 }) : null;
    if (!r?.url) {
      const url = "https://www.youtube.com/results?search_query=" + encodeURIComponent(WORDS[Math.floor(Math.random() * WORDS.length)]);
      if (onYT) await api.tabs.update(id, { url });
      else id = (await api.tabs.create({ url })).id;
      for (let i = 0; i < 24 && !r?.url; i++) { await sleep(500); r = await toTab(id, { pick: 1 }); }
    }
    if (!r?.url) return "YouTube не отдал видео";
    await api.tabs.update(id, { url: r.url });
    return "Случайное: " + (r.title || "видео");
  } finally { randomBusy = false; }
}
