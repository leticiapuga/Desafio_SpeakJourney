import { hoje, niveis, risco, status, acesso, ativos } from "./dados.js";
import {
  $,
  t,
  tr,
  ctx,
  db,
  actions,
  forms,
  pages,
  changes,
  modal,
  btn,
  sel,
  input,
  form,
  avatar,
  esc,
  card,
  prog,
  data,
  badge,
  aluno,
  historico,
  buscar,
  log,
  done,
  nomeStatus,
} from "./ui.js";
import { preco } from "./vendas.js";
const alerta = (a) => ativos(a) && risco(a);
const situacaoAluno = (a) => (status(a) === "active" ? "current" : status(a));
const filtros = { q: "", s: "", l: "", o: "" };
const titulos = t(
  [
    "Nome",
    "Status",
    "Ações",
    "E-mail",
    "CPF",
    "Oferta",
    "Compra",
    "Válido até",
    "Nível",
    "Progresso",
    "Aulas em 30 dias",
    "Último acesso",
  ],
  [
    "Name",
    "Status",
    "Actions",
    "Email",
    "CPF",
    "Offer",
    "Purchase",
    "Valid until",
    "Level",
    "Progress",
    "Classes in 30 days",
    "Last visit",
  ],
);
const rotulos = {
  renew: ["Oferecer renovação", "Offer renewal"],
  next: ["Oferecer o próximo nível", "Offer next level"],
  motivate: ["Enviar mensagem de incentivo", "Send encouragement"],
};
const nomes = Object.fromEntries(Object.entries(rotulos).map(([k, r]) => [k, tr(r)]));
function opcoes(a) {
  const s = status(a);
  return ["soon", "expired"].includes(s)
    ? btn("message", nomes.renew, a.id + " renew", "ghost") +
        (s === "expired"
          ? (a.nivel !== "Peak" ? btn("message", nomes.next, a.id + " next", "ghost") : "") +
            btn("revoke", t("Remover do grupo", "Remove from group"), a.id, "danger")
          : "")
    : "";
}
actions.revoke = (id) => {
  if (confirm(t("Remover do grupo?", "Remove from group?"))) {
    aluno(id).removido = true;
    log(id, ["Acesso vencido removido pela equipe", "Expired access removed by team"]);
    done();
  }
};
actions.message = (key) => {
  const [id, tipo] = key.split(" "),
    a = aluno(id);
  const msg =
    t("Oi, ", "Hi, ") +
    a.nome.split(" ")[0] +
    "! " +
    {
      renew: t(
        "Que tal continuar com a gente? Posso te mostrar as opções de renovação?",
        "Would you like to continue? Can I share our renewal options?",
      ),
      next: t(
        "Quer conhecer a próxima turma e ver como funciona a avaliação?",
        "Would you like to learn about the next group and assessment?",
      ),
      motivate: t(
        "Sentimos sua falta! Posso te ajudar a encontrar uma aula que caiba na sua rotina?",
        "We miss you! Can I help you find a class that fits your schedule?",
      ),
    }[tipo];
  modal(
    nomes[tipo],
    form("out", `<textarea name="texto" required>${esc(msg)}</textarea>`, t("Enviar", "Send")),
  );
  forms.out = (v) => {
    log(
      id,
      rotulos[tipo].map((label) => label + " · " + v.texto),
    );
    done(t("Mensagem enviada na simulação", "Simulated message sent"));
  };
};
const valores = (a) => [
  a.email,
  a.cpf || "—",
  a.oferta || "—",
  data(a.compra),
  data(a.fim),
  a.nivel,
  a.progresso + "%",
  a.aulas,
  a.ultimo ? data(a.ultimo) : t("Nunca", "Never"),
];

const situacao = t("Situação", "Status");
const etiquetas = (a) => badge(nomeStatus(situacaoAluno(a)), "state " + situacaoAluno(a));
const riscoLabel = (a) => (alerta(a) ? badge(nomeStatus("risk"), "risk") : "—");
const remocao = (a) =>
  a.reembolso ? t("Removido automaticamente em ", "Automatically removed on ") + data(a.reembolso) : "";
const motivo = (a) =>
  !alerta(a)
    ? ""
    : !a.aulas
      ? t("Sem aula ao vivo em 30 dias", "No live classes in 30 days")
      : t(
          "Progresso abaixo de 20% e mais de 14 dias sem acesso",
          "Under 20% progress and inactive for over 14 days",
        );
const indicadores = [
  ["valid", t("Alunos ativos", "Active students"), "#268063"],
  ["soon", t("Vencem em até 7 dias", "Due within 7 days"), "#da960b"],
  ["expired", t("Vencidos", "Expired"), "#d55457"],
  ["refund", t("Reembolsados", "Refunded"), "#765bc9"],
  ["risk", t("Em risco", "At risk"), "#3469c8"],
];
// Um aluno pode estar ativo, perto do vencimento e em risco ao mesmo tempo.
function corresponde(a, s) {
  if (!s) return true;
  if (s === "valid") return ativos(a);
  if (s === "risk") return alerta(a);
  return situacaoAluno(a) === s;
}
const resumo = (lista) =>
  indicadores.map(([key, label, color]) => {
    const n = lista.filter((a) => corresponde(a, key)).length;
    return { key, label, color, n, pct: lista.length ? Math.round((n * 100) / lista.length) : 0 };
  });
const base = () =>
  db.alunos.filter(
    (a) =>
      buscar(a, filtros.q) && (!filtros.l || a.nivel === filtros.l) && (!filtros.o || a.oferta === filtros.o),
  );
const filtrados = () => base().filter((a) => corresponde(a, filtros.s));
const busca = (n, v) => input(n, t("Nome, e-mail ou CPF", "Name, email or CPF"), v, 'type="search"');
function graficos() {
  const lista = base();
  return resumo(lista)
    .map(
      ({
        key,
        label,
        n,
        color,
        pct,
      }) => `<button type="button" data-act="metric" data-id="${key}" aria-pressed="${filtros.s === key}" class="metric" style="--ink:${color};--value:${pct}%">
 <span class="ring">${pct}%</span><span><strong>${n}</strong>${label}</span></button>`,
    )
    .join("");
}
const pagina = { students: 0, report: 0 };
function listaAlunos(lista, relatorio) {
  const tipo = relatorio ? "report" : "students";
  const tamanho = relatorio ? 5 : 8;
  const ultima = Math.max(0, Math.ceil(lista.length / tamanho) - 1);
  const atual = (pagina[tipo] = Math.min(pagina[tipo], ultima));
  const inicio = atual * tamanho;
  if (!lista.length)
    return `<p class="empty">${t("Nenhum aluno encontrado. Revise os filtros.", "No students found. Check your filters.")}</p>`;
  const colunas = [
    t("Aluno", "Student"),
    relatorio ? t("Validade", "Valid until") : "CPF",
    t("Nível", "Level"),
    situacao,
    t("Atenção", "Attention"),
    "",
  ];
  const linhas = lista
    .slice(inicio, inicio + tamanho)
    .map(
      (a) => `<div class="person">
 <div class="who">${avatar(a.nome)}<div><b>${esc(a.nome)}</b><small>${esc(a.email)}</small></div></div>
 <span class="reference" data-label="${colunas[1]}">${relatorio ? (a.reembolso || a.pendente || a.removido ? "—" : data(a.fim)) : esc(a.cpf || "—")}</span>
 <span class="group">${acesso(a) ? a.nivel : "—"}</span>
 ${etiquetas(a)}<span class="attention">${riscoLabel(a)}</span>
 ${btn(relatorio ? "details" : "find", relatorio ? t("Detalhes", "Details") : t("Ver ficha", "Profile"), a.id, "ghost")}
 </div>`,
    )
    .join("");
  return `<div class="people"><div class="person columns">${colunas.map((s) => `<span>${s}</span>`).join("")}</div>${linhas}</div>
 <div class="row pager"><small>${inicio + 1}–${Math.min(inicio + tamanho, lista.length)} ${t("de", "of")} ${lista.length}</small><div class="line">
 <button class="ghost" data-act="prev" ${atual ? "" : "disabled"}>‹ ${t("Anterior", "Previous")}</button>
 <button class="ghost" data-act="next" ${atual === ultima ? "disabled" : ""}>${t("Próxima", "Next")} ›</button></div></div>`;
}
function paginar(delta) {
  pagina[ctx.page] += delta;
  const relatorio = ctx.page === "report";
  $(relatorio ? "#rows" : "#hits").innerHTML = relatorio
    ? listaAlunos(filtrados(), true)
    : resultados(ctx.query || "");
  if (innerWidth < 760) $(".people").scrollIntoView({ block: "start" });
}
actions.prev = () => paginar(-1);
actions.next = () => paginar(1);
actions.details = (id) => {
  const a = aluno(id);
  const comandos = opcoes(a) + (alerta(a) ? btn("message", nomes.motivate, a.id + " motivate", "ghost") : "");
  modal(
    esc(a.nome),
    `<div class="line">${etiquetas(a)} ${alerta(a) ? riscoLabel(a) : ""}</div>
 <p>${remocao(a) || motivo(a)}</p><div class="facts">${valores(a)
   .map((v, i) => `<div><small>${titulos[i + 3]}</small><br>${esc(v)}</div>`)
   .join("")}</div>
 <div class="commands">${comandos}${btn("find", t("Abrir ficha completa", "Open full profile"), id)}</div>`,
  );
};
pages.report = () => {
  const filtro = (k, label, items) => sel(k, label, [["", t("Todos", "All")], ...items], filtros[k]);
  return (
    `<div class="overview"><div class="row"><h2>${t("Visão geral", "Overview")} <small id="total">· ${base().length} ${t("alunos", "students")}</small></h2>${btn("csv", t("Baixar relatório ↓", "Download report ↓"))}</div>
 <div id="metrics">${graficos()}</div><small>${t("Atualizado automaticamente a cada evento. Os ativos incluem quem vence em até 7 dias.", "Updated automatically after each event. Active students include those expiring within 7 days.")}</small></div>` +
    card(
      `<div class="filters">${busca("q", filtros.q)}
 ${filtro("s", situacao, [["valid", indicadores[0][1]], ...["soon", "expired", "risk", "pending", "removed", "refund", "unknown"].map((s) => [s, nomeStatus(s)])])}
 ${filtro(
   "l",
   t("Nível", "Level"),
   niveis.map((n) => [n, n]),
 )}
 ${filtro(
   "o",
   t("Oferta", "Offer"),
   [...new Set(db.alunos.map((a) => a.oferta).filter(Boolean))].map((n) => [n, n]),
 )}
 ${btn("clearFilters", t("Limpar", "Clear"), "", "ghost")}</div>
 <div id="rows">${listaAlunos(filtrados(), true)}</div>`,
      "directory",
    )
  );
};
for (const k in filtros)
  changes[k] = (v) => {
    filtros[k] = v;
    pagina.report = 0;
    $("#metrics").innerHTML = graficos();
    $("#total").textContent =
      "· " + base().length + " " + (base().length === 1 ? t("aluno", "student") : t("alunos", "students"));
    $("#rows").innerHTML = listaAlunos(filtrados(), true);
  };
actions.metric = (k) => {
  const valor = filtros.s === k ? "" : k;
  $("[name=s]").value = valor;
  changes.s(valor);
  $("#metrics [data-id=" + k + "]").focus({ preventScroll: true });
};
actions.clearFilters = () => {
  for (const k in filtros) filtros[k] = $("[name=" + k + "]").value = "";
  changes.q("");
};

actions.csv = () => {
  const lista = filtrados();
  const rows = [
    [t("Relatório da escola", "School report"), data(hoje)],
    [t("Situação selecionada", "Selected status"), $("[name=s]").selectedOptions[0].text],
    [t("Nível", "Level"), $("[name=l]").selectedOptions[0].text],
    [t("Oferta", "Offer"), $("[name=o]").selectedOptions[0].text],
    [t("Busca", "Search"), filtros.q],
    [t("Alunos na seleção", "Selected students"), lista.length],
    [t("Indicador", "Indicator"), t("Quantidade", "Count"), t("% da seleção", "% of selection")],
    ...resumo(lista).map(({ label, n, pct }) => [label, n, pct + "%"]),
    [t("Aguardando oferta", "Pending offer"), lista.filter((a) => a.pendente).length],
    [
      t("Sem aulas em 30 dias entre ativos", "Active without classes in 30 days"),
      lista.filter((a) => ativos(a) && !a.aulas).length,
    ],
    [
      t("Progresso médio dos ativos", "Average progress of active students"),
      lista.some(ativos)
        ? Math.round(
            lista.filter(ativos).reduce((s, a) => s + a.progresso, 0) / lista.filter(ativos).length,
          ) + "%"
        : "—",
    ],
    [],
    [
      ...titulos.filter((_, i) => i !== 2),
      t("Risco de desistência", "Dropout risk"),
      t("Motivo", "Reason"),
      t("Reembolso", "Refund date"),
      t("Acesso ao grupo", "Group access"),
    ],
    ...lista.map((a) => [
      a.nome,
      nomeStatus(situacaoAluno(a)),
      ...valores(a),
      alerta(a) ? t("Sim", "Yes") : t("Não", "No"),
      motivo(a),
      data(a.reembolso),
      acesso(a) ? t("Liberado", "Granted") : t("Sem acesso", "No access"),
    ]),
  ];
  const csv = rows
    .map((r) =>
      r
        .map(
          (x) =>
            '"' +
            String(x)
              .replace(/^\s*[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(";"),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv" }));
  a.download = "SpeakJourney-" + hoje + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function ficha(a) {
  return (
    card(
      `<div class="row"><div class="line">${avatar(a.nome)}<h2>${esc(a.nome)}</h2></div>${etiquetas(a)}${alerta(a) ? riscoLabel(a) : ""}</div><p>${remocao(a) || motivo(a)}</p><p>${esc(a.email)} · CPF ${esc(a.cpf || "—")} ${esc(a.telefone)}</p>${a.outro ? `<p>${t("Outro e-mail", "Other email")}: ${esc(a.outro)}</p>` : ""}<div class="grid">${valores(
        a,
      )
        .slice(2)
        .map((v, i) => `<div><small>${titulos[i + 5]}</small><br><b>${esc(v)}</b></div>`)
        .join(
          "",
        )}</div><p>${acesso(a) ? a.nivel + " Group" : t("Sem grupo", "No group")} · ${esc(a.plataforma)} ${a.valor ? preco(a) : ""}</p>${prog(a.progresso)}`,
    ) +
    card(
      `<h3>${t("Atendimentos", "Conversations")}</h3>${a.mensagens.map((m) => `<p><b>${esc(m.por || a.nome)}</b> · ${esc(tr(m.texto))}</p>`).join("") || "—"}`,
    ) +
    card(`<h3>${t("Histórico", "History")}</h3>` + historico(db.log.filter((r) => r.id === a.id)), "record")
  );
}

const resultados = (q) => {
  const lista = db.alunos.filter((a) => buscar(a, q));
  return lista.length === 1
    ? btn("allStudents", "‹ " + t("Todos os alunos", "All students"), "", "ghost backList") + ficha(lista[0])
    : card(listaAlunos(lista, false), "directory");
};
pages.students = () => busca("lookup", ctx.query) + `<div id="hits">${resultados(ctx.query || "")}</div>`;
changes.lookup = (q) => {
  ctx.query = q;
  pagina.students = 0;
  $("#hits").innerHTML = resultados(q);
};
actions.allStudents = () => {
  $("[name=lookup]").value = "";
  changes.lookup("");
};
