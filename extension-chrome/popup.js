const api = globalThis.browser ?? chrome;
const $ = id => document.getElementById(id);
const bg = m => api.runtime.sendMessage({ to: "bg", ...m });
const TEXT = {
  off: "Выключен", connecting: "Подключаюсь к посреднику…", waiting: "Наведи камеру телефона на код",
  phone: "Телефон на связи", error: "Нет связи с посредником, пробую ещё"
};
let link = "";
function draw(s) {
  if (!s) return;
  $("on").checked = s.enabled;
  $("live").hidden = !s.enabled;
  if (document.activeElement !== $("page")) $("page").value = s.page;
  link = s.page + "#" + s.id;
  const q = qrcode(0, "M");
  q.addData(link);
  q.make();
  $("qr").replaceChildren(new DOMParser().parseFromString(q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }), "image/svg+xml").documentElement);
}
async function poll() {
  const r = await api.runtime.sendMessage({ to: "hub", cmd: "status" }).catch(() => null);
  $("state").textContent = TEXT[$("on").checked ? r?.state || "connecting" : "off"];
}
$("on").onchange = async e => { draw(await bg({ cmd: "toggle", on: e.target.checked })); poll(); };
$("new").onclick = async () => { draw(await bg({ cmd: "newcode" })); poll(); };
$("copy").onclick = async () => { await navigator.clipboard.writeText(link); $("copy").textContent = "Скопировано"; };
$("page").onchange = async e => {
  let u;
  try { u = new URL(e.target.value.trim()); } catch { return; }
  if (u.protocol !== "https:") { $("state").textContent = "Нужен адрес на https, иначе iPhone не даст датчики"; return; }
  u.hash = "";
  await api.storage.local.set({ page: u.href });
  draw(await bg({ cmd: "get" }));
};
bg({ cmd: "get" }).then(draw).then(poll);
setInterval(poll, 1000);
