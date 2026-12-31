(() => {
  if (globalThis.__pult) return;
  globalThis.__pult = true;
  const api = globalThis.browser ?? chrome;
  const top = window === window.top;
  let v = 0, kind = "scroll", lastMsg = 0, raf = 0, prev = 0, rest = 0, target = null;

  function scroller() {
    const d = document.scrollingElement || document.documentElement;
    if (d.scrollHeight > d.clientHeight + 4 && getComputedStyle(d).overflowY !== "hidden") return d;
    // Сайты, где листается не страница, а блок внутри
    let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    for (; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return d;
  }
  function video() {
    let best = null, score = 0;
    for (const m of document.querySelectorAll("video")) {
      const r = m.getBoundingClientRect();
      if (r.width < 200 || r.height < 100) continue;
      const s = r.width * r.height * (m.paused ? 1 : 10);
      if (s > score) { best = m; score = s; }
    }
    return best;
  }
  function step(now) {
    raf = 0;
    if (!v || now - lastMsg > 400) { v = 0; return; } // телефон замолчал: стоп
    const dt = Math.min(50, now - prev) / 1000;
    prev = now;
    if (kind === "scroll") {
      rest += v * 2600 * dt;
      const px = Math.trunc(rest);
      rest -= px;
      if (px) target.scrollBy({ top: px, behavior: "instant" });
    } else {
      target.volume = Math.max(0, Math.min(1, target.volume + v * 0.8 * dt));
      if (target.volume > 0 && v > 0) target.muted = false;
      toast("Громкость " + Math.round(target.volume * 100) + "%");
    }
    raf = requestAnimationFrame(step);
  }
  let box, hide;
  function toast(text) {
    if (!box) {
      box = document.createElement("div");
      box.style.cssText = "all:initial;position:fixed;left:50%;bottom:9%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;" +
        "background:#14161c;color:#f1f3f7;font:600 18px system-ui,sans-serif;padding:12px 20px;border-radius:12px;transition:opacity .2s";
    }
    if (!box.isConnected) document.documentElement.append(box);
    box.textContent = text;
    box.style.opacity = "1";
    clearTimeout(hide);
    hide = setTimeout(() => { box.style.opacity = "0"; }, 1100);
  }
  function media(a) {
    const m = video();
    if (!m) return null;
    if (a === "playpause") {
      if (!m.paused) { m.pause(); return "Пауза"; }
      m.play().catch(() => toast("Кликни по странице мышкой один раз, браузер не даёт включить звук сам"));
      return "Играет";
    }
    if (a === "mute") { m.muted = !m.muted; return m.muted ? "Без звука" : "Звук включён"; }
    const d = a === "seekfwd" ? 10 : -10;
    m.currentTime = Math.max(0, Math.min(isFinite(m.duration) ? m.duration : 1e9, m.currentTime + d));
    return d > 0 ? "+10 секунд" : "−10 секунд";
  }
  api.runtime.onMessage.addListener((m, sender, reply) => {
    if (!m?.pult) return;
    if ("tilt" in m) {
      const was = v, k = m.k;
      if (k === "scroll" && !top) return;
      v = m.tilt;
      if (v && (!was || k !== kind || !target?.isConnected)) {
        target = k === "scroll" ? scroller() : video();
        rest = 0;
        prev = performance.now();
      }
      kind = k;
      if (!target) v = 0;
      lastMsg = performance.now();
      if (v && !raf) { prev = lastMsg; raf = requestAnimationFrame(step); }
      if (top) reply({ ok: 1 });
      return;
    }
    if (m.media) {
      const text = media(m.media);
      if (text) { toast(text); reply({ text }); }
      return;
    }
    if (!top) return;
    if (m.toast) toast(m.toast);
    if (m.top) scroller().scrollTo({ top: 0, behavior: "smooth" });
    if (m.pick) {
      const seen = new Map();
      const here = new URLSearchParams(location.search).get("v");
      for (const a of document.querySelectorAll('a[href*="/watch?v="]')) {
        const id = new URL(a.href).searchParams.get("v");
        if (!id || id === here) continue;
        const t = (a.title || a.getAttribute("aria-label") || "").trim();
        if (!seen.get(id)) seen.set(id, t);
      }
      const all = [...seen];
      if (all.length < 4) return reply({});
      const [id, title] = all[Math.floor(Math.random() * all.length)];
      return reply({ url: "https://www.youtube.com/watch?v=" + id, title });
    }
    reply({ ok: 1 });
  });
})();
