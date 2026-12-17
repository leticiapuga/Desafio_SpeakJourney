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
  sel,
  avatar,
  esc,
  card,
  prog,
  data,
  badge,
  aluno,
  trocar,
  listaAlunos,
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
  ["01 · Compra e acesso", "01 · Purchase and access"],
  ["offers", 2, "Ofertas", "Offers", "M3 3h10l9 9-10 10-9-9ZM8 8h1"],
  ["buy", 0, "Comprar o curso", "Buy the course", "M2 3h3l3 13h11l3-9H6M10 20h1m6 0h1"],
  ["login", 1, "Entrar", "Sign in", "M14 4h7v16h-7M2 12h14m-5-5 5 5-5 5"],
  ["report", 2, "Relatórios", "Reports", "M4 3v18h17M9 17v-5m5 5V5m5 12V9"],
  ["students", 2, "Alunos", "Students", "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0"],
  ["02 · Suporte", "02 · Support"],
  ["chat", 1, "Assistente de IA", "AI assistant", "M4 4h16v13H9l-5 4ZM8 9h8M8 13h5"],
  ["queue", 2, "Fila de atendimento", "Support queue", "M2 13l4-9h12l4 9v7H2ZM2 13h6l2 3h4l2-3h6"],
  [
    "faq",
    2,
    "Perguntas frequentes",
    "FAQ",
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 3l-1 2m0 3h.1",
  ],
  ["03 · Nível e engajamento", "03 · Level and engagement"],
  ["level", 1, "Autoavaliação e meu nível", "Assessment and level", "M2 20l7-12 4 6 3-10 6 16Z"],
  ["schedule", 3, "Agenda de avaliações", "Assessments", "M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M7 15h3m4 0h3"],
  ["live", 1, "Aulas ao vivo", "Live classes", "M2 5h14v14H2Zm14 5 6-4v12l-6-4"],
  ["engage", 2, "Engajamento", "Engagement", "M2 12h5l4-9 3 18 4-9h4"],
  ["Demonstração", "Demo"],
  ["history", 2, "Histórico", "History", "M3 10a9 9 0 1 1 1 7M3 4v6h6m3-3v6l4 2"],
  ["tech", 2, "Parte técnica", "Technical view", "m7 6-6 6 6 6m10-12 6 6-6 6M14 4l-4 16"],
];
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const top = [
  ["home", "Início", "Home"],
  ["buy", "Cursos", "Courses"],
  ["live", "Calendário", "Calendar"],
  ["students", "Membros", "Members"],
];
function render() {
  sessionStorage.sjview = JSON.stringify({ id: ctx.id, role: ctx.role, prof: ctx.prof });
  const page = ctx.page,
    a = aluno(),
    entry = menu.find((x) => x[0] === page);
  const counters = {
    queue: db.tickets.filter((c) => !c.closed).length,
    offers: db.alunos.filter((a) => a.pendente).length,
    schedule: db.alunos.filter((a) => a.resultado).length,
  };
  $("header").innerHTML =
    `${btn("menu", "☰", "", "mobile")}<a href="#home"><img src="/logo.svg" width="166" alt="SpeakJourney"></a><nav>${top.map(([k, pt, en]) => link(k, t(pt, en), k === page ? "current" : "")).join("")}</nav><div class="line">${btn("search", icon("M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6") + `<span>${t("Busca", "Search")}</span>`, "", "search")}${btn("alerts", icon("M4 17h16l-2-4V9a6 6 0 1 0-12 0v4ZM10 21h4"), "", "alerts")}<div class="lang">${["pt-BR", "en"].map((l) => btn("lang", l.slice(0, 2).toUpperCase(), l, l === lang ? "active" : "")).join(" | ")}</div>${btn("profile", avatar(ctx.role === 1 ? a.nome : ctx.role === 3 ? db.prof[ctx.prof].nome : tr(perfis[ctx.role])), "", "user")}</div>`;
  $(".search").ariaLabel = t("Busca", "Search");
  $(".alerts").ariaLabel = t("Avisos", "Notifications");
  $("aside").innerHTML =
    sel(
      "role",
      t("Ver como", "View as"),
      perfis.slice(0, 4).map((p, i) => [i, tr(p)]),
      ctx.role,
    ) +
    (ctx.role === 1 ? sel("student", "", listaAlunos(), a.id) : "") +
    menu
      .map((x) =>
        x.length === 2
          ? `<h4>${tr(x)}</h4>`
          : `<a href="#${x[0]}" class="${page === x[0] ? "selected" : ""}">${icon(x[4])}${t(x[2], x[3])}${counters[x[0]] ? `<b>${counters[x[0]]}</b>` : ""}</a>`,
      )
      .join("") +
    btn("reset", "↺　" + t("Recomeçar do zero", "Start over")) +
    `<footer>${aviso}</footer>`;
  const title = entry ? t(entry[2], entry[3]) : t("Início", "Home");
  $("main").innerHTML =
    `<div class="bar row"><h1>${title}</h1>${badge([t("Visão do visitante", "Visitor view"), t("Visão do aluno", "Student view"), t("Visão da equipe", "Team view"), t("Visão do professor", "Teacher view")][ctx.role])}</div><div class="body">${(pages[page] || pages.home)()}</div>`;
  $("#help").innerHTML =
    page === "chat" ? "" : link("chat", icon(menu[7][4]) + t("Precisa de ajuda?", "Need help?"));
  document.title = title + " · SpeakJourney";
  document.documentElement.lang = lang;
  const messages = $(".messages");
  if (messages) messages.scrollTop = messages.scrollHeight;
}
pages.home = () => {
  const a = aluno();
  return `<div class="feed">${card(`<div class="landscape"><div>${badge(t("Inglês online", "Online English"))}<h2>${ctx.role === 1 ? t("Olá, ", "Hi, ") + esc(a.nome.split(" ")[0]) + "!" : t("Inglês para o seu dia a dia", "English for everyday life")}</h2><p>${t("Aprenda no seu ritmo e pratique com a turma.", "Study at your pace and practice with your group.")}</p></div><svg viewBox="0 0 280 220" aria-hidden="true"><circle cx="193" cy="73" r="42" fill="#ffd452"/><path fill="#51cabe" d="M0 220 119 62 260 220"/><path fill="#c6fbef" d="m80 114 39-52 40 56-37-17-18 19-5-16"/><path fill="#3861d7" d="m78 220 137-109 120 109"/><path d="M0 187Q98 151 260 216V240H0" fill="#0f276b"/></svg></div><div class="pad row"><div><strong>${t("Programa Anual", "Annual Program")}</strong><p>${t("12 meses · Aulas gravadas e ao vivo", "12 months · Recorded and live classes")}</p></div>${ctx.role === 1 ? link("level", t("Meu nível", "My level")) : link("buy", t("Comprar o curso", "Buy the course"))}</div>`, "hero")}
 ${ctx.role === 1 ? card(`<div class="row">${avatar(a.nome)}<h3>${esc(a.nome)}</h3>${badge(acesso(a) ? a.nivel + " Group" : t("Sem acesso", "No access"), a.nivel)}</div><p>${t("Progresso no curso", "Course progress")}</p>${prog(a.progresso)}${a.convite && !a.auto ? link("level", t("Você recebeu um convite para a autoavaliação", "You’re invited to take the self-assessment")) : a.pendente ? link("offers", t("Ver oferta pendente", "View pending offer")) : ""}`) : card(`<div class="row"><div><h3>${t("Já faz parte da comunidade?", "Already a member?")}</h3><p>${t("Entre com seu CPF ou e-mail.", "Sign in with your CPF or email.")}</p></div>${link("login", t("Entrar", "Sign in"), "ghost")}</div>`)}
 ${card(`<div class="row"><h3>${t("Conversação de hoje", "Today’s conversation")}</h3><small>${data(hoje)}</small></div><p>${t("Como você se apresenta a alguém pela primeira vez? Pratique na aula do seu nível.", "How do you introduce yourself to someone new? Practice in your level’s class.")}</p>${link("live", t("Ver calendário", "View calendar"), "ghost")}`)}</div>`;
};
pages.history = () => card(historico());
actions.menu = () => document.body.classList.toggle("open");
actions.profile = () => {
  if (innerWidth < 901) document.body.classList.add("open");
  $("[name=role]").focus();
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
    sessionStorage.removeItem("sjview");
    localStorage.removeItem(chave);
    history.replaceState(null, "", location.pathname);
    location.reload();
  }
};
changes.role = (v) => {
  ctx.role = +v;
  go(["home", "home", "offers", "schedule"][+v]);
};
changes.student = (id) => {
  trocar(id);
  go(["live", "level", "chat"].includes(ctx.page) ? ctx.page : "home");
};
function route() {
  $("#toast").hidden = true;
  const id = location.hash.slice(1) || "home";
  const item = menu.find((x) => x[0] === id);
  ctx.page = item ? id : "home";
  if (item && !(id === "schedule" && ctx.role === 2)) ctx.role = item[1];
  if (id === "chat") ctx.chat = ctx.id;
  if (id === "live") ctx.mes = 0;
  dialog.close();
  document.body.classList.remove("open");
  render();
  window.scrollTo(0, 0);
}
document.addEventListener("click", (e) => {
  const button = e.target.closest("[data-act]");
  if (!e.target.closest("aside,header")) document.body.classList.remove("open");
  if (button) actions[button.dataset.act]?.(button.dataset.id, button);
  if (e.target.closest("a")) {
    dialog.close();
    document.body.classList.remove("open");
    if (e.target.closest("a").hash === location.hash) route();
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
addEventListener("hashchange", route);
document.addEventListener("refresh", render);
route();
