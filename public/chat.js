import {
  $,
  t,
  tr,
  ctx,
  db,
  actions,
  forms,
  pages,
  modal,
  btn,
  link,
  form,
  avatar,
  esc,
  card,
  data,
  badge,
  aluno,
  trocar,
  log,
  salvar,
  refresh,
  done,
  stats,
} from "./ui.js";

import { temas, motivos, resposta, aberto, receber, enviar, metricas, exemplos } from "./suporte.js";
exemplos(db);
salvar();
const ia = t("IA", "AI"),
  lia = "Lia · " + t("Assistente de IA", "AI assistant");
function conversa(a) {
  return `<div class="messages" aria-live="polite">${a.mensagens.map((m) => `<div class="bubble ${m.por ? "" : "mine"}"><div class="line">${m.por === "Lia" ? badge("✦ " + ia, "Flow") : avatar(m.por || a.nome)}<b>${esc(m.por || a.nome)}</b></div>${esc(tr(m.texto))} ${m.link ? link(m.link, m.link === "live" ? t("Abrir aula", "Open class") : t("Meu nível", "My level"), "ghost") : ""}</div>`).join("") || `<p>${t("Escreva sua dúvida sobre o curso.", "Ask a question about your course.")}</p>`}${ctx.typing === a.id ? badge(t("Lia está digitando…", "Lia is typing…")) : ""}</div>`;
}
pages.chat = () => {
  const a = aluno();
  return `<div class="inbox">${card(
    `<h3>${t("Conversas", "Conversations")}</h3><div class="contacts">${db.alunos
      .filter((b) => b.mensagens.length || b === a)
      .map((b) => btn("selectChat", avatar(b.nome) + esc(b.nome), b.id, b === a ? "chosen" : "ghost"))
      .join("")}</div>`,
  )}${card(`<div class="row"><h2>${lia}</h2>${badge(aberto(db, a) ? t("Com a equipe", "With staff") : t("Simulação", "Simulation"))}</div>` + conversa(a) + form("ask", `<input name="question" placeholder="${t("Escreva uma mensagem", "Write a message")}" required maxlength="800" autocomplete="off" ${ctx.typing ? "disabled" : ""}>`, t("Enviar", "Send")))}</div>`;
};
actions.selectChat = (id) => {
  trocar(id);
  refresh();
};
forms.ask = async ({ question }) => {
  const a = aluno(),
    q = question.trim();
  if (!q || ctx.typing) return;
  if (!aberto(db, a)) {
    ctx.typing = a.id;
    // Só a resposta tem atraso. A pergunta aparece imediatamente para o aluno.
    const temp = { ...a, mensagens: [...a.mensagens] };
    temp.mensagens.push({ texto: q });
    document.querySelector("[name=question]").value = "";
    document.querySelector("[name=question]").disabled = true;
    $(".messages").outerHTML = conversa(temp);
    $(".messages").scrollTop = $(".messages").scrollHeight;
    await new Promise((r) => setTimeout(r, 850));
    ctx.typing = null;
  }
  const c = receber(db, a, q);
  log(
    a.id,
    c
      ? ["Conversa encaminhada · " + motivos[c.i][0], "Conversation forwarded · " + motivos[c.i][1]]
      : ["Lia respondeu pela base", "Lia answered from FAQ"],
    4,
  );
  if (["chat", "queue"].includes(ctx.page)) {
    refresh();
    $("[name=question]")?.focus();
  }
};
const editar = t("Editar", "Edit");
pages.faq = () =>
  `<div class="feed"><p>${t("Respostas oficiais da simulação. A Lia usa as alterações nas próximas conversas.", "Official demo replies. Lia uses updates for future messages.")}</p>${temas.map((tema, i) => card(`<div class="row"><h3>${t(...tema)}</h3>${btn("faq", editar, i, "ghost")}</div><p>${esc(tr(resposta(db, i)))}</p>`)).join("")}</div>`;
actions.faq = (i) => {
  modal(
    t(...temas[i]),
    form(
      "faq",
      resposta(db, i)
        .map(
          (s, j) => `<label>${j ? "EN" : "PT"}<textarea name="r${j}" required>${esc(s)}</textarea></label>`,
        )
        .join(""),
    ),
  );
  forms.faq = (v) => {
    if (!v.r0.trim() || !v.r1.trim()) return;
    db.faq[i] = [v.r0, v.r1];
    log("", ["Resposta atualizada · " + temas[i][0], "Reply updated · " + temas[i][1]]);
    done();
  };
};
const fila = () => db.tickets.filter((c) => !!c.closed === !!ctx.closed);
pages.queue = () => {
  const list = fila(),
    c = list.find((c) => db.tickets.indexOf(c) === ctx.case) || list[0];
  const header =
    stats(
      t(
        ["Conversas de hoje", "Resolvidas pela IA", "Com a equipe", "Primeira resposta média"],
        ["Conversations today", "Resolved by AI", "With team", "Avg. first response"],
      ).map((n, i) => [n, metricas(db)[i]]),
    ) +
    `<div class="line">${[t("Em aberto", "Open"), t("Resolvidos", "Resolved")].map((label, i) => btn("tab", label, i, !!ctx.closed === !!i ? "" : "ghost")).join("")}</div><br>`;
  if (!c) return header + card(t("Nenhum caso aqui.", "No cases here."));
  ctx.case = db.tickets.indexOf(c);
  const a = aluno(c.id);
  const resumo =
    c.id === "V009" && c.i === 3 && Array.isArray(c.texto)
      ? t(
          "Aluno pede segunda via do boleto da parcela 3 de 12.",
          "Student needs another invoice for installment 3 of 12.",
        )
      : tr(motivos[c.i]) + " · " + tr(c.texto);
  return (
    header +
    `<div class="inbox"><div>${card(`<div class="contacts">${list.map((x) => btn("case", `<span>${esc(aluno(x.id).nome)}<small>${tr(motivos[x.i])} ${x.closed ? "" : " · " + Math.max(0, Math.floor((Date.now() - x.inicio) / 60000)) + " min"}</small></span>`, db.tickets.indexOf(x), x === c ? "chosen" : "ghost")).join("")}</div>`)}${card(`<h3>${esc(a.nome)}</h3><p>${esc(a.oferta)} · ${a.nivel}<br>${t("Validade", "Valid until")}: ${data(a.fim)}</p>${btn("find", t("Ver ficha", "View profile"), a.id, "ghost")}`)}</div>${card(`<strong>${t("Resumo da IA", "AI summary")}</strong><p>${esc(resumo)} ${esc(tr(c.ultima))}</p>` + conversa(a) + (c.closed ? "" : form("answer", `<label>${t("Resposta sugerida pela IA · revise antes de enviar", "AI suggested reply · review before sending")}<textarea name="reply" required>${esc(tr(c.sugestao))}</textarea></label>`, t("Enviar", "Send"))), "thread")}</div>`
  );
};
actions.tab = (i) => {
  ctx.closed = +i;
  ctx.case = null;
  refresh();
};
actions.case = (i) => {
  ctx.case = +i;
  refresh();
};
forms.answer = (v) => {
  const c = db.tickets[ctx.case];
  if (enviar(db, c, v.reply)) {
    trocar(c.id);
    log(c.id, ["Célia respondeu e resolveu o caso", "Célia replied and resolved the case"]);
    done(t("Resposta enviada · Caso resolvido", "Reply sent · Case resolved"));
  }
};
