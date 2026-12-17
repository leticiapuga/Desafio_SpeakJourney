import "./relatorio.js";
import "./nivel.js";
import "./chat.js";
import "./vendas.js";
import { hoje, acesso } from "./dados.js";
import {
  $,
  t,
  tr,
  ctx,
  perfis,
  db,
  actions,
  forms,
  pages,
  changes,
  dialog,
  go,
  modal,
  btn,
  link,
  avatar,
  esc,
  card,
  prog,
  data,
  badge,
  aluno,
  historico,
  buscar,
  toast,
  chave,
  lang,
} from "./ui.js";
const aviso = t(
  "Protótipo para processo seletivo · dados fictícios · não é o site oficial",
  "Recruitment prototype · fictional data · not the official website",
);
const menu = [
  ["Compra e acesso", "Purchase and access"],
  ["offers", 2, "Ofertas", "Offers", "M3 3h10l9 9-10 10-9-9ZM8 8h1"],
  ["home", 1, "Início", "Home", "M3 10l9-7 9 7v11h-7v-8h-4v8H3Z"],
  ["report", 2, "Relatórios", "Reports", "M4 3v18h17M9 17v-5m5 5V5m5 12V9"],
  ["students", 2, "Alunos", "Students", "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0"],
  ["Suporte", "Support"],
  ["chat", 1, "Assistente de IA", "AI assistant", "M4 4h16v13H9l-5 4ZM8 9h8M8 13h5"],
  ["queue", 2, "Fila de atendimento", "Support queue", "M2 13l4-9h12l4 9v7H2ZM2 13h6l2 3h4l2-3h6"],
  [
    "faq",
    2,
    "Perguntas frequentes",
    "FAQ",
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 3l-1 2m0 3h.1",
  ],
  ["Nível e engajamento", "Level and engagement"],
  ["level", 1, "Autoavaliação e meu nível", "Assessment and level", "M2 20l7-12 4 6 3-10 6 16Z"],
  ["schedule", 2, "Agenda de avaliações", "Assessments", "M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M7 15h3m4 0h3"],
  ["live", 1, "Aulas ao vivo", "Live classes", "M2 5h14v14H2Zm14 5 6-4v12l-6-4"],
  ["engage", 2, "Engajamento", "Engagement", "M2 12h5l4-9 3 18 4-9h4"],
  ["Demonstração", "Demo"],
  ["history", 2, "Histórico", "History", "M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v6l4 2"],
  ["tech", 2, "Parte técnica", "Technical view", "m7 6-6 6 6 6m10-12 6 6-6 6M14 4l-4 16"],
];
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

const logo = '<img src="/logo.svg" width="166" alt="SpeakJourney">';
const idiomas =
  '<div class="lang">' +
  ["pt-BR", "en"]
    .map((l) => btn("lang", l.slice(0, 2).toUpperCase(), l, l === lang ? "active" : ""))
    .join(" | ") +
  "</div>";
const inicio = () => ["buy", "home", "offers"][ctx.role];
const sair = () => btn("logout", t("Sair", "Sign out"), "", "logout");
function render() {
  const { role, page } = ctx;
  sessionStorage.sjSession = JSON.stringify({ id: ctx.id, role });
  document.documentElement.lang = lang;
  document.body.classList.toggle("public", !role);
  $("aside").hidden = !role;
  $("aside").innerHTML = "";
  $("#help").innerHTML = "";
  if (!role) {
    const login = page !== "buy";
    document.title = t(login ? "Entrar" : "Matrícula", login ? "Sign in" : "Enrollment") + " · SpeakJourney";
    $("header").innerHTML =
      `<a href="#buy">${logo}</a><div class="line">${idiomas}${login ? link("buy", t("Comprar curso", "Enroll"), "entry") : link("login", t("Entrar", "Sign in"), "entry")}</div>`;
    $("main").innerHTML = pages[page]() + `<footer>${aviso}</footer>`;
    return;
  }
  const team = role === 2;
  const nav = team ? ["offers", "students", "queue", "schedule"] : ["home", "level", "live", "chat"];
  const item = (k) => menu.find((x) => x[0] === k);
  const title = (k) => t(item(k)[2], item(k)[3]);
  const counters = {
    queue: db.tickets.filter((c) => !c.closed).length,
    offers: db.alunos.filter((a) => a.pendente).length,
    schedule: db.alunos.filter((a) => a.resultado).length,
  };
  const tools = team
    ? btn("search", icon("M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6"), "", "search") +
      btn("alerts", icon("M4 17h16l-2-4V9a6 6 0 1 0-12 0v4ZM10 21h4"), "", "alerts")
    : "";
  const name = team ? tr(perfis[2]) : aluno().nome;
  $("header").innerHTML =
    `${btn("menu", "☰", "", "mobile")}<a href="#${inicio()}">${logo}</a><nav>${nav.map((k) => link(k, title(k), k === page ? "current" : "")).join("")}</nav><div class="line">${tools}${idiomas}${avatar(name)}${sair()}</div>`;
  if (team) {
    $(".search").ariaLabel = t("Busca", "Search");
    $(".alerts").ariaLabel = t("Avisos", "Notifications");
  }
  const links = menu.filter((x) => (team ? x.length === 2 || x[1] === 2 : x[1] === 1));
  $("aside").innerHTML =
    (team ? "" : `<h4>${esc(name)}</h4>`) +
    links
      .map((x) =>
        x.length === 2
          ? `<h4>${tr(x)}</h4>`
          : `<a href="#${x[0]}" class="${page === x[0] ? "selected" : ""}">${icon(x[4])}${title(x[0])}${counters[x[0]] ? `<b>${counters[x[0]]}</b>` : ""}</a>`,
      )
      .join("") +
    (team ? btn("reset", "↺　" + t("Recomeçar do zero", "Start over")) : "") +
    `<footer>${aviso}</footer>`;
  $("main").innerHTML =
    `<div class="bar row"><h1>${title(page)}</h1>${badge(team ? t("Visão da equipe", "Team view") : t("Visão do aluno", "Student view"))}</div><div class="body">${pages[page]()}</div>`;
  if (!team && page !== "chat")
    $("#help").innerHTML = link("chat", icon(item("chat")[4]) + t("Precisa de ajuda?", "Need help?"));
  document.title = title(page) + " · SpeakJourney";
  const messages = $(".messages");
  if (messages) messages.scrollTop = messages.scrollHeight;
}
pages.home = () => {
  const a = aluno();
  return `<div class="feed">${card(`<div class="landscape"><div>${badge(t("Inglês online", "Online English"))}<h2>${t("Olá, ", "Hi, ") + esc(a.nome.split(" ")[0]) + "!"}</h2><p>${t("Aprenda no seu ritmo e pratique com a turma.", "Study at your pace and practice with your group.")}</p></div><svg viewBox="0 0 280 220" aria-hidden="true"><circle cx="193" cy="73" r="42" fill="#ffd452"/><path fill="#51cabe" d="M0 220 119 62 260 220"/><path fill="#c6fbef" d="m80 114 39-52 40 56-37-17-18 19-5-16"/><path fill="#3861d7" d="m78 220 137-109 120 109"/><path d="M0 187Q98 151 260 216V240H0" fill="#0f276b"/></svg></div><div class="pad row"><div><strong>${esc(a.oferta)}</strong><p>${t("Aulas gravadas e ao vivo", "Recorded and live classes")}</p></div>${link("level", t("Meu nível", "My level"))}</div>`, "hero")}
 ${card(`<div class="row">${avatar(a.nome)}<h3>${esc(a.nome)}</h3>${badge(acesso(a) ? a.nivel + " Group" : t("Sem acesso", "No access"), a.nivel)}</div><p>${t("Progresso no curso", "Course progress")}</p>${prog(a.progresso)}${a.convite && !a.auto ? link("level", t("Você recebeu um convite para a autoavaliação", "You’re invited to take the self-assessment")) : ""}`)}
 ${card(`<div class="row"><h3>${t("Conversação de hoje", "Today’s conversation")}</h3><small>${data(hoje)}</small></div><p>${t("Como você se apresenta a alguém pela primeira vez? Pratique na aula do seu nível.", "How do you introduce yourself to someone new? Practice in your level’s class.")}</p>${link("live", t("Ver calendário", "View calendar"), "ghost")}`)}</div>`;
};
pages.history = () => card(historico());
actions.menu = () => document.body.classList.toggle("open");
actions.logout = () => {
  ctx.role = 0;
  ctx.id = db.alunos[0].id;
  ctx.query = "";
  ctx.case = null;
  ctx.closed = false;
  sessionStorage.removeItem("sjSession");
  go("buy");
};
actions.lang = (l) => {
  localStorage.sjlang = l;
  location.reload();
};
actions.search = () =>
  modal(
    t("Busca", "Search"),
    `<input name="search" placeholder="${t("Buscar aluno", "Find a student")}"><div id="results"></div>`,
  );
changes.search = (q) =>
  ($("#results").innerHTML = db.alunos
    .filter((a) => buscar(a, q))
    .map((a) => btn("find", esc(a.nome), a.id, "ghost"))
    .join(""));
actions.find = (id) => {
  ctx.query = aluno(id).email;
  go("students");
};
actions.alerts = () =>
  modal(
    t("Avisos", "Notifications"),
    Object.entries({
      offers: db.alunos.filter((a) => a.pendente),
      queue: db.tickets.filter((c) => !c.closed),
      schedule: db.alunos.filter((a) => a.resultado),
    })
      .map(([k, v]) => {
        const x = menu.find((m) => m[0] === k);
        return link(k, t(x[2], x[3]) + " · " + v.length, "ghost");
      })
      .join(" "),
  );
actions.reset = () => {
  if (confirm(t("Descartar as mudanças da simulação?", "Discard simulation changes?"))) {
    sessionStorage.removeItem("sjSession");
    localStorage.removeItem(chave);
    history.replaceState(null, "", location.pathname);
    location.reload();
  }
};
function route() {
  $("#toast").hidden = true;
  // Um link pode escolher uma página, mas nunca muda o perfil da sessão.
  const id = location.hash.slice(1);
  const permitido = ctx.role
    ? menu.some((x) => x[0] === id && x[1] === ctx.role)
    : ["buy", "login", "team"].includes(id);
  ctx.page = permitido ? id : inicio();
  if (!permitido && id) history.replaceState(null, "", "#" + ctx.page);
  if (ctx.page === "live") ctx.mes = 0;
  dialog.close();
  document.body.classList.remove("open");
  render();
  window.scrollTo(0, 0);
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("[data-act]");
  if (!e.target.closest("aside,header")) document.body.classList.remove("open");
  if (button) actions[button.dataset.act]?.(button.dataset.id, button);
  const link = e.target.closest('a[href^="#"]');
  if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && e.button === 0) {
    e.preventDefault();
    go(link.hash.slice(1));
  }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await forms[f.id]?.(Object.fromEntries(new FormData(f)), f);
  } catch (err) {
    toast(err.message);
  }
});
for (const event of ["input", "change"])
  document.addEventListener(event, (e) => {
    const el = e.target;
    if (el.matches("select,[type=checkbox],[type=radio]") !== (event === "change")) return;
    changes[el.name]?.(el.value, el);
  });
document.addEventListener("navigatePage", route);
addEventListener("hashchange", route);
document.addEventListener("refresh", render);
route();
