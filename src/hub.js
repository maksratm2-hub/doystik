// Держит связь с телефоном. Chrome: живёт в offscreen.html, Firefox: в фоновой странице.
const Hub = {
  peer: null, conn: null, id: "", state: "off", timer: 0,

  start(id) {
    this.stop();
    this.id = id;
    this.open();
  },
  stop() {
    clearTimeout(this.timer);
    this.id = "";
    this.state = "off";
    const p = this.peer;
    this.peer = this.conn = null;
    if (p) p.destroy();
  },
  open() {
    clearTimeout(this.timer);
    const old = this.peer;
    this.peer = null;
    if (old) old.destroy();
    this.state = "connecting";
    const p = this.peer = new Peer(this.id, globalThis.PULT_BROKER || {});
    const mine = () => p === this.peer;
    p.on("open", () => { if (mine() && this.state !== "phone") this.state = "waiting"; });
    p.on("connection", c => mine() && this.accept(c));
    // Посредник отвалился, прямая связь с телефоном при этом живёт
    p.on("disconnected", () => { if (mine() && !p.destroyed) this.later(() => p.destroyed || p.reconnect(), 3000); });
    p.on("error", e => {
      if (!mine() || e.type === "peer-unavailable") return;
      if (this.conn && this.conn.open) return;
      this.state = "error";
      this.later(() => this.open(), 5000);
    });
  },
  later(fn, ms) {
    clearTimeout(this.timer);
    const id = this.id;
    this.timer = setTimeout(() => { if (id && id === this.id) fn(); }, ms);
  },
  accept(c) {
    c.on("open", () => {
      const old = this.conn;
      this.conn = c;
      this.state = "phone";
      this.seen = Date.now();
      if (old && old.open) {
        if (old.peer !== c.peer) old.send({ t: "bye" });
        setTimeout(() => old.close(), 500);
      }
      toBackground({ t: "hello" });
    });
    c.on("data", d => {
      if (c !== this.conn || !d) return;
      this.seen = Date.now();
      if (d.t === "ping") c.send({ t: "pong" });
      else if (d.t === "tilt") {
        const v = Math.max(-1, Math.min(1, Number(d.v) || 0));
        toBackground({ t: "tilt", k: d.k === "volume" ? "volume" : "scroll", v });
      } else if (d.t === "act") toBackground({ t: "act", a: String(d.a) });
    });
    c.on("close", () => this.drop(c));
  },
  drop(c) {
    if (c !== this.conn) return;
    this.conn = null;
    this.state = "waiting";
  },
  tell(text) { if (this.conn && this.conn.open) this.conn.send({ t: "info", text }); }
};
setInterval(() => { // телефон уснул и пропал молча
  const c = Hub.conn;
  if (c && Date.now() - Hub.seen > 15000) { Hub.drop(c); c.close(); }
}, 5000);

const hubApi = globalThis.browser ?? chrome;
async function toBackground(m) {
  try {
    // В Firefox фон и хаб — одна страница, зовём напрямую
    const text = globalThis.handlePhone ? await handlePhone(m) : await hubApi.runtime.sendMessage({ to: "bg", m });
    if (text) Hub.tell(text);
  } catch {}
}
hubApi.runtime.onMessage.addListener((m, sender, reply) => {
  if (m?.to !== "hub") return;
  if (m.cmd === "start") Hub.start(m.id);
  if (m.cmd === "stop") Hub.stop();
  reply({ state: Hub.state });
});
if (location.pathname.endsWith("offscreen.html")) Hub.start(location.hash.slice(1));
