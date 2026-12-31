// Распознавание движений. Без DOM, чтобы можно было тестировать отдельно.
(function (root) {
  const rad = Math.PI / 180;

  // Вектор «вверх» в осях телефона по углам beta/gamma
  function upVector(beta, gamma) {
    const b = beta * rad, g = gamma * rad;
    return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) };
  }
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

  // Наклон относительно точки, где зажали круг: -1..1, с мёртвой зоной
  function tiltValue(beta, base, dead = 6, max = 32) {
    let d = beta - base;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    const a = Math.abs(d);
    if (a <= dead) return 0;
    const n = Math.min(1, (a - dead) / (max - dead));
    return Math.sign(d) * n * n * 0.7 + Math.sign(d) * n * 0.3;
  }

  class Gestures {
    constructor(onGesture) {
      this.on = onGesture;
      this.threshold = 14;   // м/с²
      this.quiet = 260;      // мс тишины = жест закончен
      this.cooldown = 450;   // мс паузы между жестами
      this.g = null;
      this.until = 0;
    }
    get busy() { return !!this.g; }

    // acc: ускорение без гравитации, accG: с гравитацией, held: зажат ли круг
    motion(acc, accG, beta, gamma, held, t) {
      if (this.g && t - this.g.last > this.quiet) this.finish(t);
      const G = { x: accG.x - acc.x, y: accG.y - acc.y, z: accG.z - acc.z };
      const len = Math.hypot(G.x, G.y, G.z) || 1;
      // У iOS знаки ускорения обратные относительно Android. Узнаём по гравитации.
      const sign = dot(G, upVector(beta, gamma)) >= 0 ? 1 : -1;
      const side = acc.x * sign;       // + вправо
      const vert = dot(acc, G) / len;  // + вверх (знаки сокращаются сами)

      if (!this.g) {
        if (!held || t < this.until) return;
        const axis = Math.abs(side) >= Math.abs(vert) ? "side" : "vert";
        const v = axis === "side" ? side : vert;
        if (Math.abs(v) < this.threshold) return;
        this.g = { axis, first: Math.sign(v), dir: Math.sign(v), peaks: 1, last: t, done: false };
        return;
      }
      const v = this.g.axis === "side" ? side : vert;
      if (Math.abs(v) < this.threshold * 0.6) return;
      this.g.last = t;
      if (Math.sign(v) !== this.g.dir) {
        this.g.dir = Math.sign(v);
        this.g.peaks++;
        if (this.g.peaks >= 5 && !this.g.done) { this.g.done = true; this.on("shake"); }
      }
    }
    finish(t) {
      const g = this.g;
      this.g = null;
      this.until = t + this.cooldown;
      if (g.done || g.peaks > 3) return; // 4 пика: ни взмах, ни тряска
      if (g.axis === "side") this.on(g.first > 0 ? "right" : "left");
      else if (g.first < 0) this.on("down");
    }
  }
  root.Pult = { Gestures, tiltValue, upVector };
})(globalThis);
