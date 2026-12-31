(() => {
  if (globalThis.__pult) return;
  globalThis.__pult = true;
  const api = globalThis.browser ?? chrome;
  const isTop = window === window.top;

  // ---- подпись внизу экрана ----
  let box, hideBox;
  function toast(text, ms = 1300) {
    if (!box) {
      box = document.createElement("div");
      box.style.cssText = "all:initial;position:fixed;left:50%;bottom:9%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;" +
        "background:#14161c;color:#f1f3f7;font:600 20px system-ui,sans-serif;padding:12px 22px;border-radius:12px";
    }
    (document.fullscreenElement && document.fullscreenElement.tagName !== "VIDEO" ? document.fullscreenElement : document.documentElement).append(box);
    box.textContent = text;
    clearTimeout(hideBox);
    hideBox = setTimeout(() => box.remove(), ms);
  }

  // ---- видео ----
  function video() {
    let best = null, score = 0;
    for (const m of document.querySelectorAll("video,audio")) {
      const r = m.getBoundingClientRect(), big = r.width >= 200 && r.height >= 100;
      if (m.paused && !big) continue;
      const s = (big ? r.width * r.height : 1) * (m.paused ? 1 : 10);
      if (s > score) { best = m; score = s; }
    }
    return best;
  }
  function media(a) {
    const m = video();
    if (!m) return null;
    if (a === "playpause") {
      if (!m.paused) { m.pause(); return "Пауза"; }
      m.play().catch(() => toast("Браузер не даёт включить звук сам. Разреши сайту автовоспроизведение", 5000));
      return "Играет";
    }
    if (a === "mute") { m.muted = !m.muted; return m.muted ? "Без звука" : "Звук включён"; }
    if (a === "volup" || a === "voldown") {
      const up = a === "volup";
      m.volume = Math.max(0, Math.min(1, Math.round((m.volume + (up ? 0.05 : -0.05)) * 100) / 100));
      if (up) m.muted = false;
      return "Громкость " + Math.round(m.volume * 100) + "%";
    }
    const d = a === "seekfwd" ? 10 : -10;
    m.currentTime = Math.max(0, Math.min(isFinite(m.duration) ? m.duration : 1e9, m.currentTime + d));
    return d > 0 ? "+10 секунд" : "−10 секунд";
  }

  // ---- видео во весь экран ----
  // Настоящий fullscreen браузер разрешает только по клику мыши, поэтому растягиваем видео стилями
  let big = null, sheet;
  function setBig(on) {
    if (big) {
      big.removeAttribute("data-pult-video");
      document.querySelectorAll("[data-pult-up]").forEach(e => e.removeAttribute("data-pult-up"));
      big = null;
    }
    if (!on) return false;
    const m = video();
    if (!m || m.tagName !== "VIDEO") return false;
    if (!sheet) {
      sheet = document.createElement("style");
      sheet.textContent = `[data-pult-video]{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;transform:none!important;object-fit:contain!important;background:#000!important;z-index:2147483646!important}
[data-pult-up]{transform:none!important;filter:none!important;perspective:none!important;contain:none!important;container-type:normal!important;will-change:auto!important;clip-path:none!important;backdrop-filter:none!important;overflow:visible!important;opacity:1!important;z-index:2147483646!important}`;
      document.documentElement.append(sheet);
    }
    big = m;
    m.setAttribute("data-pult-video", "");
    for (let e = m.parentElement; e && e !== document.body; e = e.parentElement) e.setAttribute("data-pult-up", "");
    ring && (ring.style.display = "none");
    return true;
  }
  addEventListener("keydown", e => { if (e.key === "Escape") setBig(false); }, true);
  const isBig = () => (big && big.isConnected) || !!document.fullscreenElement;

  // ---- рамка и стрелки ----
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[tabindex]:not([tabindex="-1"])';
  let cur = null, ring, follow = 0, ringUntil = 0;
  function rectOf(el) { return el.getBoundingClientRect(); }
  function visible(el) {
    const r = rectOf(el);
    if (r.width < 8 || r.height < 8 || r.width * r.height > innerWidth * innerHeight * 0.7) return null;
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    if (el.disabled || getComputedStyle(el).visibility === "hidden") return null;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(el.contains(hit) || hit.contains(el))) return null; // чем-то закрыт
    return r;
  }
  function choose(dir) {
    const from = cur && cur.isConnected ? visible(cur) : null;
    let best = null, score = Infinity;
    for (const el of document.querySelectorAll(SEL)) {
      if (el === cur) continue;
      const r = visible(el);
      if (!r) continue;
      let s;
      if (!from) s = r.top * 2 + r.left; // рамки ещё нет: начинаем сверху слева
      else {
        const v = dir === "up" || dir === "down";
        const [a1, a2, b1, b2] = v ? [from.top, from.bottom, r.top, r.bottom] : [from.left, from.right, r.left, r.right];
        const [c1, c2, d1, d2] = v ? [from.left, from.right, r.left, r.right] : [from.top, from.bottom, r.top, r.bottom];
        const fwd = dir === "down" || dir === "right";
        if (fwd ? (b1 + b2) / 2 <= (a1 + a2) / 2 + 2 || b1 < a1 : (b1 + b2) / 2 >= (a1 + a2) / 2 - 2 || b2 > a2) continue;
        const gap = Math.max(0, fwd ? b1 - a2 : a1 - b2);
        const side = Math.max(0, d1 - c2, c1 - d2);
        if (!v && side > 0) continue;            // влево-вправо только по той же строке
        s = gap + side * 2 + Math.abs(d1 - c1) * 0.1;
      }
      if (s < score) { best = el; score = s; }
    }
    return best;
  }
  function scroller() {
    const d = document.scrollingElement || document.documentElement;
    if (d.scrollHeight > d.clientHeight + 4 && getComputedStyle(d).overflowY !== "hidden") return d;
    for (let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); el; el = el.parentElement)
      if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    return d;
  }
  function showRing() {
    if (!ring) {
      ring = document.createElement("div");
      ring.style.cssText = "all:initial;position:fixed;z-index:2147483647;pointer-events:none;border:4px solid #ffb43a;border-radius:10px;box-shadow:0 0 0 2px #14161c;box-sizing:border-box";
    }
    if (!ring.isConnected) document.documentElement.append(ring);
    ringUntil = performance.now() + 12000;
    if (!follow) place();
  }
  function place() {
    follow = 0;
    if (!cur || !cur.isConnected || big || performance.now() > ringUntil) { ring.style.display = "none"; return; }
    const r = rectOf(cur);
    Object.assign(ring.style, { display: "block", left: r.left - 6 + "px", top: r.top - 6 + "px", width: r.width + 12 + "px", height: r.height + 12 + "px" });
    follow = requestAnimationFrame(place);
  }
  function arrow(dir) {
    if (isBig()) { // видео на весь экран: как на телевизоре
      const t = media({ left: "seekback", right: "seekfwd", up: "volup", down: "voldown" }[dir]);
      if (t) toast(t);
      return;
    }
    const v = dir === "up" ? -1 : dir === "down" ? 1 : 0;
    let el = choose(dir);
    const far = el && cur && v && Math.abs(rectOf(el).top - rectOf(cur).top) > innerHeight * 0.6;
    if (v && (!el || far)) { // дальше на экране ничего: листаем
      scroller().scrollBy({ top: v * innerHeight * 0.5, behavior: "instant" });
      el = choose(dir);
    }
    if (!el) return;
    cur = el;
    const r = rectOf(el), m = innerHeight * 0.14;
    if (r.top < m) scroller().scrollBy({ top: r.top - m, behavior: "instant" });
    else if (r.bottom > innerHeight - m) scroller().scrollBy({ top: Math.min(r.top - m, r.bottom - innerHeight + m), behavior: "instant" });
    showRing();
  }
  function ok() {
    if (isBig()) { const t = media("playpause"); if (t) toast(t); return; }
    if (cur && cur.isConnected && visible(cur)) {
      showRing();
      cur.focus({ preventScroll: true });
      cur.click();
      return;
    }
    if (video()) { toast(media("playpause")); return; }
    arrow("down");
  }

  api.runtime.onMessage.addListener((m, sender, reply) => {
    if (!m?.pult) return;
    if (m.media) {
      const text = media(m.media);
      if (text) { toast(text); reply({ text }); }
      return;
    }
    if (!isTop) return;
    if (m.toast) toast(m.toast);
    if (m.a === "ok") ok();
    else if (m.a) arrow(m.a);
    if (m.big) {
      if (document.fullscreenElement) { document.exitFullscreen(); return reply({ on: false }); }
      return reply({ on: big ? setBig(false) : setBig(true) });
    }
    if (m.unbig) {
      const was = isBig();
      if (document.fullscreenElement) document.exitFullscreen();
      setBig(false);
      return reply({ was });
    }
    reply({ ok: 1 });
  });
})();
