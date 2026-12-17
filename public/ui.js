import { hoje, seed, normal } from "./dados.js";
export const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
export const chave = "sj-comunidade-1";
export const lang = localStorage.sjlang === "en" ? "en" : "pt-BR";
export const t = (pt, en) => ({ "pt-BR": pt, en })[lang],
  tr = (p) => (Array.isArray(p) ? t(...p) : p);
export const base = await fetch("/api/comunidade").then((r) => r.json());
export const db = JSON.parse(localStorage.getItem(chave) || "null") || seed(base);
// Na versão anterior o histórico salvava “Equipe”, mas a agenda guardava o professor no horário.
const resultadosAnteriores = db.log.filter((r) => r.msg?.[0]?.startsWith("Resultado · ")).reverse();
for (const [index, registro] of resultadosAnteriores.entries()) {
  const horario = db.concluidas?.[index];
  if (registro.autor || !horario || horario.id !== registro.id) continue;
  const professor = db.prof[horario.chave.split("/")[1]];
  if (professor) {
    registro.autor = professor.nome;
    registro.por = 3;
  }
}
export const perfis = [
  ["Visitante", "Visitor"],
  ["Aluno", "Student"],
  ["Equipe", "Team"],
  ["Professor", "Teacher"],
  ["Sistema", "System"],
];
export const labels = {
  current: ["Ativo", "Active"],
  active: ["Ativa", "Active"],
  inactive: ["Inativa", "Inactive"],
  scheduled: ["Agendada", "Scheduled"],
  ended: ["Encerrada", "Ended"],
  expired: ["Vencido", "Expired"],
  soon: ["Vence em breve", "Expiring soon"],
  pending: ["Aguardando oferta", "Pending offer"],
  refund: ["Reembolsado", "Refunded"],
  removed: ["Removido", "Removed"],
  unknown: ["Sem venda", "No sale"],
  risk: ["Em risco", "At risk"],
};
export const nomeStatus = (s) => tr(labels[s]);
export const ctx = { role: 0, id: db.alunos[0].id, page: "home" };
const last = JSON.parse(sessionStorage.sjSession || "{}");
if ([0, 1, 2].includes(last.role) && db.alunos.some((a) => a.id === last.id))
  Object.assign(ctx, { id: last.id, role: last.role });
export const aluno = (id = ctx.id) => db.alunos.find((a) => a.id === id);
export const salvar = () => localStorage.setItem(chave, JSON.stringify(db));
export function log(id, msg, por = ctx.role, autor = "") {
  db.log.unshift({
    id,
    msg,
    por,
    quando: hoje,
    hora: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    autor: autor || (por === 1 ? aluno(id)?.nome : ""),
  });
  salvar();
}
export const data = (v) => (v ? new Date(v).toLocaleDateString(lang, { timeZone: "UTC" }) : "—");
export const avatar = (n) =>
  `<b class="avatar">${esc(
    n
      .split(" ")
      .map((x) => x[0])
      .join("")
      .slice(0, 2)
      .toUpperCase(),
  )}</b>`;
export const badge = (v, c = "") => `<span class="badge ${c}">${esc(v)}</span>`;
export const prog = (v) => `<div class="line"><progress value="${v}" max="100"></progress><b>${v}%</b></div>`;
export const btn = (act, text, id = "", cl = "") =>
  `<button type="button" class="${cl}" data-act="${act}" data-id="${esc(id)}">${text}</button>`;
export const link = (page, text, c = "") => `<a class="btn ${c}" href="#${page}">${text}</a>`;
export const options = (list, v) =>
  list
    .map(
      ([k, l]) => `<option value="${esc(k)}" ${String(v) === String(k) ? "selected" : ""}>${esc(l)}</option>`,
    )
    .join("");
export const sel = (name, title, items, v) =>
  `<label>${title}<select name="${name}">${options(items, v)}</select></label>`;
export const input = (name, title, value = "", attr = "required") =>
  `<label>${title}<input name="${name}" value="${esc(value)}" ${attr}></label>`;
export const form = (id, body, text = t("Salvar", "Save")) =>
  `<form id="${id}">${body}<button>${text}</button></form>`;
export const card = (body, c = "") => `<section class="card ${c}">${body}</section>`;
export const stats = (list) =>
  `<div class="stats">${list.map(([label, n]) => card(`<small>${label}</small><strong>${n}</strong>`)).join("")}</div>`;
export const table = (heads, rows) =>
  `<div class="scroll"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table>${rows.length ? "" : `<p>${t("Nenhum resultado", "No results")}</p>`}</div>`;
export function toast(text) {
  const el = $("#toast");
  (dialog.open ? dialog : document.body).append(el);
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.hidden = true), 4000);
}
export const dialog = $("dialog");
export function modal(title, body) {
  document.body.append($("#toast"));
  dialog.innerHTML = `<div class="dialog-heading">
    <h2>${title}</h2>
    <button type="button" class="ghost" data-act="close" aria-label="${t("Fechar", "Close")}">×</button>
  </div>${body}`;
  if (!dialog.open) dialog.showModal();
}
export const actions = { close: () => dialog.close() },
  forms = {},
  pages = {},
  changes = {};
export function refresh() {
  document.dispatchEvent(new Event("refresh"));
}
export function done(msg) {
  salvar();
  dialog.close();
  refresh();
  if (msg) toast(msg);
}
export function go(page) {
  document.body.classList.remove("open");
  dialog.close();
  salvar();
  if (location.hash !== "#" + page) history.pushState(null, "", "#" + page);
  // A transição já atualiza a tela, sem esperar por um evento do navegador.
  document.dispatchEvent(new Event("navigatePage"));
}
export function historico(list = db.log) {
  return table(
    t(["Data", "Responsável", "Aluno", "Atividade"], ["Date", "By", "Student", "Activity"]),
    list.map((r) => [
      data(r.quando) + " " + (r.hora || ""),
      esc(r.autor || tr(perfis[r.por])),
      esc(aluno(r.id)?.nome || "—"),
      esc(tr(r.msg)),
    ]),
  );
}
export function trocar(id) {
  ctx.id = id;
  ctx.chat = id;
}
export const buscar = (a, q) =>
  [a.nome, a.email, a.outro].some((v) => v && normal(v).includes(normal(q))) ||
  (/^[\d.\s-]+$/.test(q) && /\d/.test(q) && a.cpf?.replace(/\D/g, "").includes(q.replace(/\D/g, "")));
export const listaAlunos = () => db.alunos.map((a) => [a.id, a.nome]);

dialog.addEventListener("close", () => {
  if (!dialog.open) {
    document.body.append($("#toast"));
    dialog.replaceChildren();
  }
});
