import { hoje, dias, niveis, acesso, ativos } from "./dados.js";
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
  link,
  sel,
  input,
  form,
  esc,
  card,
  prog,
  data,
  badge,
  aluno,
  trocar,
  lang,
  log,
  refresh,
  done,
  stats,
  table,
} from "./ui.js";

import {
  livre,
  entrada,
  fila,
  capacidade,
  agenda,
  campanha,
  horario,
  podeEntrar,
  lembretes,
} from "./agenda.js";
const info = t(["Básico", "Intermediário", "Avançado"], ["Beginner", "Intermediate", "Advanced"]);
const grupos = niveis.map((n, i) => [n, n + " · " + info[i]]);
const nivel = (n) => badge(n, n);
const slot = (s) =>
  s
    ? data(s.data) + " · " + s.hora + " · " + db.prof[s.prof].nome
    : t("Aguardando disponibilidade", "Waiting for availability");
const rapido = t("Via rápida", "Fast track");
const solicitar = t("Solicitar avaliação", "Request assessment");
const indisponivel = t(
  "Sem acesso à comunidade. Fale com a equipe.",
  "Community access unavailable. Please contact staff.",
);
pages.level = () => {
  const a = aluno(),
    pos = fila(db).indexOf(a);
  if (!acesso(a)) return card(indisponivel);
  const instrucoes = t(
    [
      "Estou começando a formar frases.",
      "Converso sobre situações do cotidiano.",
      "Consigo defender uma ideia em inglês.",
    ],
    [
      "I’m starting to form sentences.",
      "I can discuss everyday situations.",
      "I can defend an idea in English.",
    ],
  );
  const auto =
    !a.auto && !a.avaliado && !a.pedido
      ? card(
          `<h2>${t("Como você se sente falando inglês?", "How comfortable are you speaking English?")}</h2><p>${t("No Base você já começa. Se escolher Flow ou Peak, terá prioridade na avaliação de entrada e poderá estudar no Base enquanto espera.", "Start directly in Base. Choose Flow or Peak for a priority assessment and study in Base while you wait.")}</p><div class="grid">${grupos.map(([n, label], i) => btn("level", `<strong>${n}</strong>${info[i]}<br>${instrucoes[i]}`, n, "tile " + n)).join("")}</div>`,
        )
      : "";
  const aviso = a.resultado
    ? t(
        "Avaliação feita. A equipe vai confirmar seu grupo.",
        "Assessment complete. Staff will confirm your group.",
      )
    : a.pedido
      ? `${a.rapido ? badge(rapido) : ""} ${t("Posição na fila", "Queue position")}: ${pos + 1}<br>${slot(agenda(db)[pos])}`
      : a.nivel === "Peak"
        ? t("Você chegou ao último nível.", "You reached the highest level.")
        : livre(a)
          ? t("Avaliação liberada. Próximo horário disponível", "Eligible for assessment. Next opening") +
            " · " +
            slot(agenda(db, a).find((s) => s.a.id === a.id))
          : t(
              "A avaliação é liberada quando você completa 80% do curso.",
              "Assessments unlock at 80% course progress.",
            );
  return `<div class="feed">${auto}${card(`<div class="row"><h2>${esc(a.nome)}</h2>${nivel(a.nivel)}</div><p>${a.nivel} Group · ${t("Progresso", "Progress")}</p>${prog(a.progresso)}<p>${aviso}</p>${a.adiado ? badge(t("Adiada por você", "Postponed by you")) : ""} ${a.pedido || a.resultado ? "" : livre(a) ? btn("askSlot", solicitar) : `<button disabled>${solicitar}</button>`} ${link("live", t("Ver aulas", "View classes"), "ghost")}`)}</div>`;
};
actions.level = (n) => {
  const a = aluno();
  entrada(a, n);
  log(a.id, ["Autoavaliação · " + n, "Self-assessment · " + n]);
  done(n === "Base" ? t("Você já está no Base Group!", "You joined Base Group!") : rapido);
};
actions.askSlot = () =>
  modal(
    solicitar,
    `<p>${slot(agenda(db, aluno()).find((s) => s.a.id === ctx.id))}</p>${btn("book", t("Confirmar", "Confirm"))} ${btn("later", t("Adiar", "Postpone"), "", "ghost")}`,
  );
actions.book = () => {
  const a = aluno();
  if (!livre(a)) return;
  a.pedido = hoje;
  a.adiado = false;
  log(a.id, ["Solicitou avaliação ao concluir 80% ou mais", "Requested assessment at 80% or above"]);
  done();
};
actions.later = () => {
  aluno().adiado = true;
  log(ctx.id, ["Preferiu adiar a avaliação", "Chose to postpone assessment"]);
  done();
};
const semana = t(
  ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
);
const ajustar = t("Configurar agenda", "Edit schedule");
actions.config = () => {
  modal(
    ajustar,
    form(
      "schedule",
      `<p>${t("Horas disponíveis a partir das 9h. Use zero nos dias de folga.", "Available hours from 9 am. Use zero for days off.")}</p>` +
        table(
          ["", ...db.prof.map((p) => p.nome)],
          semana.map((n, i) => [
            n,
            ...db.prof.map((p, j) =>
              input("h" + i + j, "", p.horas[i], 'type="number" required min="0" max="12" step="0.5"'),
            ),
          ]),
        ) +
        input(
          "duracao",
          t("Duração em minutos", "Duration in minutes"),
          db.duracao,
          'required type="number" min="10" max="120"',
        ) +
        `<label class="line"><input name="pico" type="checkbox" ${db.pico ? "checked" : ""}>${t("Período de pico · Reservar o primeiro horário de cada professor para novos alunos quando houver mais de um horário.", "Peak period · Reserve the first slot per teacher for new students on days with multiple slots.")}</label>`,
    ),
  );
};
forms.schedule = (v) => {
  db.duracao = +v.duracao;
  db.pico = !!v.pico;
  db.prof.forEach((p, j) => (p.horas = semana.map((_, i) => +v["h" + i + j])));
  log("", [
    "Agenda atualizada · " + capacidade(db) + " avaliações por semana",
    "Schedule updated · " + capacidade(db) + " assessments per week",
  ]);
  done();
};
const convite = t("Convidar alunos atuais para a autoavaliação", "Invite existing students to self-assess");
actions.campaign = () => {
  const { grupo, lote } = campanha(db);
  modal(
    convite,
    `<p>${db.alunos.filter((a) => ativos(a) && !a.avaliado && !a.resultado).length} ${t("alunos ativos nunca avaliados", "active students never assessed")} · ${grupo.length} ${t("sem convite, fora da fila e sem autoavaliação", "without invitation, booking or self-assessment")}</p><p>${t("Vagas para entrada na fila nesta semana", "Available queue slots this week")}: ${lote.length} · ${t("A entrada na fila depende da escolha de Flow ou Peak.", "Only Flow and Peak selections join the queue.")}</p>${lote.length ? btn("invite", t("Enviar convites", "Send invitations")) : ""}`,
  );
};
actions.invite = () => {
  for (const a of campanha(db).lote) {
    a.convite = true;
    log(a.id, ["Convite para autoavaliação enviado", "Self-assessment invitation sent"]);
  }
  done(t("Convites enviados", "Invitations sent"));
};
actions.switchView = (v) => {
  ctx.role = +v;
  refresh();
};
changes.teacher = (v) => {
  ctx.prof = +v;
  refresh();
};
pages.schedule = () => {
  const lista = fila(db),
    slots = agenda(db),
    equipe = ctx.role === 2;
  const wait = lista.length ? Math.round(lista.reduce((n, a) => n + dias(a.pedido), 0) / lista.length) : 0;
  const avisos = db.alunos.filter((a) => a.resultado && acesso(a));
  const registros = equipe
    ? lista.map((a) => ({ a, s: slots.find((s) => s.a === a) }))
    : slots.filter((s) => s.prof === ctx.prof && s.data === hoje).map((s) => ({ a: s.a, s }));
  return (
    `<div class="row">${btn("switchView", equipe ? t("Ver como professor", "Teacher view") : t("Ver como equipe", "Team view"), equipe ? 3 : 2, "ghost")}${
      equipe
        ? btn("config", ajustar)
        : sel(
            "teacher",
            t("Professor", "Teacher"),
            db.prof.map((p, i) => [i, p.nome]),
            ctx.prof,
          )
    }</div>` +
    stats([
      [t("Avaliações por semana", "Assessments per week"), capacidade(db)],
      [t("Espera média na fila", "Average queue wait"), wait + t(" dias", " days")],
      [t("Na fila", "Waiting"), lista.length],
    ]) +
    (equipe
      ? avisos
          .map((a) =>
            card(
              `<h3>${t("Mover ", "Move ") + esc(a.nome) + t(" para o ", " to ") + a.resultado.nivel} Group</h3><p>${esc(a.resultado.nota)}</p>${btn("move", t("Confirmar mudança", "Confirm change"), a.id)}`,
              "warn",
            ),
          )
          .join("")
      : "") +
    card(
      `<div class="row"><h2>${equipe ? t("Fila de avaliação", "Assessment queue") : t("Agenda do dia", "Today’s schedule")}</h2>${badge(data(hoje) + " · " + db.duracao + " min")}${db.pico ? badge(t("Período de pico", "Peak period"), "soon") : ""}</div><br>` +
        registros
          .map(
            ({ a, s }) =>
              `<div class="session row"><div><b>${esc(a.nome)}</b> ${nivel(a.nivel)} ${badge(a.rapido ? rapido : a.progresso >= 80 ? t("Curso concluído", "Course completed") : t("Por espera", "Wait time"))}<p>${slot(s)}</p></div>${equipe ? data(a.pedido) : btn("result", t("Registrar resultado", "Record result"), a.id)}</div>`,
          )
          .join("") +
        (registros.length ? "" : t("Nenhuma avaliação disponível.", "No assessments available.")),
    ) +
    (equipe
      ? btn("campaign", convite)
      : avisos.length
        ? btn(
            "switchView",
            t("Ver confirmações pendentes", "View pending confirmations") + " · " + avisos.length,
            2,
          )
        : "")
  );
};
actions.result = (id) => {
  const a = aluno(id),
    s = agenda(db).find((s) => s.a === a);
  modal(
    esc(a.nome),
    form(
      "grade",
      sel("nivel", t("Nível indicado", "Recommended level"), grupos, a.auto || a.nivel) +
        `<label>${t("Comentário", "Comment")}<textarea name="nota" required></textarea></label>`,
    ),
  );
  forms.grade = (v) => {
    if (!v.nota.trim()) return;
    db.concluidas ??= [];
    db.concluidas.push({ chave: s.chave, id });
    a.resultado = v;
    a.pedido = "";
    a.avaliado = true;
    a.rapido = false;
    log(id, ["Resultado · " + v.nivel + " · " + v.nota, "Result · " + v.nivel + " · " + v.nota]);
    done(t("Equipe avisada", "Team notified"));
  };
};
actions.move = (id) => {
  const a = aluno(id);
  if (!a.resultado || !acesso(a)) return;
  if (a.nivel !== a.resultado.nivel) a.progresso = 0;
  a.nivel = a.resultado.nivel;
  a.resultado = null;
  log(id, [
    "Grupo confirmado pela equipe após avaliação · " + a.nivel,
    "Group confirmed by team after assessment · " + a.nivel,
  ]);
  done();
};
const aula = (n) => t("Aula " + n, n + " class");
pages.live = () => {
  const a = aluno(),
    mes = new Date(2026, 11 + (ctx.mes || 0), 1);
  const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const celulas = Array.from({ length: mes.getDay() + total }, (_, j) => {
    const d = j - mes.getDay() + 1;
    if (d < 1) return "<div></div>";
    const dataAula = new Date(Date.UTC(mes.getFullYear(), mes.getMonth(), d)).toISOString().slice(0, 10);
    return `<div class="day ${dataAula === hoje ? "today" : ""}"><b>${d}</b>${niveis.map((n) => btn("class", `<span>${aula(n)} · ${horario[n]}</span><i>${n}</i>`, dataAula + "/" + n, n)).join("")}</div>`;
  }).join("");
  return (
    `<div class="row">${sel("viewLevel", t("Ver como aluno Base, Flow ou Peak", "View as a Base, Flow or Peak student"), grupos, a.nivel)}<div>${esc(a.nome)} ${nivel(a.nivel)}</div></div>` +
    card(
      `<div class="row"><h2>${mes.toLocaleDateString(lang, { month: "long", year: "numeric" })}</h2><div class="line">${btn("month", "‹", "-1", "ghost")}${btn("month", t("Hoje", "Today"), "0", "ghost")}${btn("month", "›", "1", "ghost")}</div></div><div class="calendar">${semana.map((n) => `<b>${n}</b>`).join("")}${celulas}</div>`,
      "month",
    )
  );
};
actions.month = (v) => {
  ctx.mes = +v ? (ctx.mes || 0) + Number(v) : 0;
  refresh();
};
changes.viewLevel = (n) => {
  const a = db.alunos.find((a) => a.nivel === n && acesso(a));
  if (a) trocar(a.id);
  refresh();
};
actions.class = (key) => {
  const [dataAula, n] = key.split("/"),
    a = aluno();
  modal(
    aula(n),
    `<p>${data(dataAula)} · ${horario[n]}</p>` +
      (podeEntrar(a, n)
        ? btn("join", t("Entrar na aula", "Join class"), key)
        : `<button disabled>${t("Entrar na aula", "Join class")}</button><p>${acesso(a) ? t(`Esta aula é para o nível ${n}. Seu nível atual é ${a.nivel}.`, `This class is for ${n}. Your current level is ${a.nivel}.`) : indisponivel}</p>${link("level", t("Veja como subir de nível.", "See how to level up."), "ghost")}`),
  );
};
actions.join = (key) => {
  const [dt, n] = key.split("/"),
    a = aluno();
  if (!podeEntrar(a, n)) return;
  if (dt === hoje && !a.presente) {
    a.presente = true;
    a.aulas++;
    a.ultimo = hoje;
  }
  log(a.id, ["Entrada simulada na aula · " + key, "Simulated class entry · " + key]);
  done(
    dt === hoje
      ? t("Presença registrada", "Attendance recorded")
      : t(
          "Sala simulada · A presença só conta no dia de hoje.",
          "Simulated classroom · Only today counts towards attendance.",
        ),
  );
};
const semAula = () =>
  db.alunos.filter((a) => ativos(a) && !a.aulas).sort((a, b) => a.compra.localeCompare(b.compra));
const incentivo = (a, i) =>
  t("Oi, ", "Hi, ") +
  a.nome.split(" ")[0] +
  "! " +
  t(
    [
      "Vamos praticar juntos?",
      "Quer ajuda para começar?",
      "Mesmo se você só quiser ouvir, será um prazer te receber.",
    ],
    [
      "Shall we practice together?",
      "Need help getting started?",
      "Even if you just want to listen, we’d love to have you.",
    ],
  )[i] +
  " " +
  t("Sua próxima aula", "Your next class") +
  " · " +
  a.nivel +
  " · " +
  horario[a.nivel] +
  ".";
pages.engage = () =>
  card(
    `<h2>${t("Sem aula ao vivo nos últimos 30 dias", "No live classes in 30 days")}</h2><p>${t("Mensagens automáticas por e-mail e na plataforma nos dias 7, 14 e 21.", "Automatic email and platform messages on days 7, 14 and 21.")}</p>` +
      semAula()
        .map(
          (a) =>
            `<details class="session"><summary>${esc(a.nome)} · ${dias(a.compra)} ${t("dias desde a compra", "days since purchase")} · ${a.progresso}% · ${t("Último acesso", "Last visit")}: ${a.ultimo ? data(a.ultimo) : t("Nunca", "Never")}</summary>${lembretes(
              a,
            )
              .map(
                ({ n, enviado }, i) =>
                  `<p>${badge(t("Dia ", "Day ") + n + " · " + (enviado ? t("Enviada", "Sent") : t("Agendada", "Scheduled")), enviado ? "activeTag" : "")} ${esc(incentivo(a, i))}</p>`,
              )
              .join(
                "",
              )}${a.lembrado ? badge(t("Lembrete enviado hoje", "Reminder sent today")) : btn("remind", t("Enviar lembrete agora", "Send reminder now"), a.id)}</details>`,
        )
        .join(""),
  );
actions.remind = (id) => {
  const a = aluno(id);
  a.lembrado = true;
  log(
    id,
    ["Lembrete por e-mail e na plataforma · ", "Email and platform reminder · "].map(
      (x) => x + incentivo(a, 0),
    ),
  );
  done(t("Lembrete enviado", "Reminder sent"));
};
