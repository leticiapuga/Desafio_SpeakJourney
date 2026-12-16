// A tela guarda o estado no navegador e manda para a API a cada ação. A API devolve o novo estado.
const CHAVE = "central-acesso-v3";
const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const dataBr = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const juntar = (nomes) => new Intl.ListFormat("pt-BR").format(nomes);
const primeiro = (nome) => nome.split(" ")[0];

const TELAS = [...$("menu").querySelectorAll("a")].map((a) => a.hash.slice(1));
let dados = null; // { estado, excecoes, metricas }
let ocupado = false;

// --- Exemplos de avisos de pagamento ---
const WEBHOOKS = [
  {
    plataforma: "C",
    titulo: "Compra nova (plataforma C)",
    nota: "Nina compra o Programa Anual. Formato fictício: o desafio não traz exemplo da C.",
    payload: {
      order_id: "V013",
      status: "paid",
      event_time: "2026-12-14T18:30:00Z",
      item_name: "Programa Anual",
      amount_cents: 149700,
      customer_name: "Nina Castro",
      customer_email: "NINA.castro@exemplo.com",
      customer_phone: "(41) 99999-0013",
    },
  },
  {
    plataforma: "A",
    titulo: "Compra aprovada (plataforma A)",
    nota: "Elisa, do Anexo E. A venda já existe: só completa o telefone.",
    payload: {
      event: "PURCHASE_APPROVED",
      data: {
        transaction: "V005",
        approved_at: "2026-11-23T14:02:11-03:00",
        product: { offer_name: "Oferta Janeiro" },
        buyer: { name: "Elisa Rocha", email: "Elisa.Rocha@exemplo.com ", phone: "+5541999990005" },
      },
    },
  },
  {
    plataforma: "B",
    titulo: "Reembolso (plataforma B)",
    nota: "Júlia, do Anexo E. Reembolso registrado em 28/11/2026.",
    payload: {
      tipo: "reembolso",
      id_venda: "V010",
      data_evento: "28/11/2026 10:15",
      oferta: "Programa Anual",
      cliente: { nome: "Julia Ramos", email: "julia.ramos@exemplo.com", telefone: "41999990010" },
    },
  },
  {
    plataforma: "B",
    titulo: "Reembolso novo (plataforma B)",
    nota: "Exemplo nosso: Bruno tem o reembolso confirmado e sai do grupo.",
    payload: {
      tipo: "reembolso",
      id_venda: "V002",
      data_evento: "14/12/2026 09:40",
      oferta: "Programa Anual 12x",
      cliente: { nome: "Bruno Lima", email: "bruno.lima@exemplo.com", telefone: "41999990002" },
    },
  },
];
let webhookAtual = 0;
let ultimoWebhook = null;

// --- Comunicação ---

function avisar(texto, erro = false) {
  const el = $("aviso");
  el.textContent = texto;
  el.classList.toggle("erro", erro);
  el.hidden = false;
  clearTimeout(avisar.relogio);
  avisar.relogio = setTimeout(() => (el.hidden = true), 7000);
}

function salvarEstado() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(dados.estado));
  } catch {
    // Mesmo sem armazenamento disponível, a simulação funciona até fechar a aba.
  }
}

function receber(r) {
  dados = { estado: r.estado, excecoes: r.excecoes, metricas: r.metricas, relatorio: r.relatorio };
  salvarEstado();
  desenhar();
}

async function chamar(rota, corpo, silencioso = false) {
  if (ocupado) return null;
  ocupado = true;
  document.body.classList.add("ocupado");
  try {
    const r = await fetch(
      `/api/${rota}`,
      corpo === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo),
          },
    );
    const json = await r.json().catch(() => ({}));
    if (!r.ok) {
      const erro = new Error(json.erro || "Algo não funcionou. Tente de novo.");
      erro.estadoInvalido = json.estado_invalido;
      throw erro;
    }
    receber(json);
    // O que o sistema fez sozinho sempre aparece, menos ao carregar ou reiniciar a demonstração.
    const avisos = [silencioso ? "" : json.mensagem, ...(rota === "seed" ? [] : json.automaticos)].filter(
      Boolean,
    );
    if (avisos.length) avisar(avisos.join(" "));
    return json;
  } catch (erro) {
    if (erro.estadoInvalido && rota === "conciliar") throw erro;
    avisar(erro instanceof TypeError ? "Sem conexão com o servidor. Tente de novo." : erro.message, true);
    return null;
  } finally {
    ocupado = false;
    document.body.classList.remove("ocupado");
  }
}

// --- Aluno: chat ---

// Negrito com *asteriscos*, como no WhatsApp. O texto é escapado antes.
const formatar = (t) => esc(t).replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>");
function desenharChat() {
  const c = dados.estado.conversa;
  const balao = (de, texto, hora = "") => `
    <div class="flex ${de === "aluno" ? "justify-end" : ""}">
      <div class="max-w-[85%] rounded-2xl px-4 py-2.5 ${de === "aluno" ? "bg-ceu text-white rounded-br-sm" : "bg-white border border-linha rounded-bl-sm"}">
        <span class="sr-only">${de === "aluno" ? "Você" : de === "equipe" ? "Equipe" : "Assistente"}${hora && `, ${esc(hora)}`}:</span>
        ${de === "equipe" ? '<strong class="block text-sm text-ceu mb-1">Equipe SpeakJourney</strong>' : ""}
        <p class="whitespace-pre-line break-words">${formatar(texto)}</p></div>
    </div>`;
  $("mensagens").innerHTML =
    balao("agente", "Oi! Sou o assistente da escola. Como posso ajudar?") +
    c.mensagens.map((m) => balao(m.de, m.texto, m.hora)).join("");
  $("mensagens").scrollTop = $("mensagens").scrollHeight;

  const pendente = dados.estado.chamados.some((x) => x.id === c.chamado_id && x.status === "aberto");
  $("respostas").innerHTML = pendente
    ? '<a href="#equipe" class="botao leve">Ver o chamado na equipe →</a>'
    : "";
  $("respostas").hidden = !pendente;
  $("entrada-chat").placeholder =
    c.etapa === "aguardando_email" ? "E-mail da compra" : "Digite uma mensagem…";
  $("exemplos").innerHTML = dados.estado.vendas
    .filter((v) => ["V005", "V007", "V002", "V004", "V013"].includes(v.id_venda))
    .sort((a, b) => (a.id_venda === "V005" ? -1 : b.id_venda === "V005" ? 1 : 0))
    .map((v) => `<p class="py-1"><strong>${esc(primeiro(v.nome))}</strong> · ${esc(v.email_compra)}</p>`)
    .join("");

  const sinais = {
    ok: ["✓", "bg-emerald-100 text-emerald-900", "Certo"],
    alerta: ["!", "bg-amber-200 text-amber-950", "Atenção"],
    decisao: ["→", "bg-noite text-white", "Decisão"],
  };
  const passos = c.raciocinio.filter((p) => !["Mensagem", "Intenção"].includes(p.fonte));
  $("bastidores").innerHTML = `
    <h2 class="font-bold text-lg text-noite">O que o assistente verificou</h2>
    ${
      passos.length
        ? `<ol class="mt-3 space-y-3">${passos
            .map(
              (p) => `
      <li class="flex gap-3"><span class="shrink-0 w-7 h-7 rounded-full grid place-items-center font-bold ${sinais[p.tipo][1]}" aria-label="${sinais[p.tipo][2]}">${sinais[p.tipo][0]}</span>
        <span class="min-w-0 break-words"><strong class="block">${esc(p.fonte)}</strong>${esc(p.achado)}</span></li>`,
            )
            .join("")}</ol>`
        : `<p class="text-suave mt-2">Aqui você pode conferir as consultas aos dados fictícios e ao guia da escola.</p>`
    }`;
}

$("teste-nivel").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const respostas = new FormData(ev.target);
  const pontos = [
    ["a", "studies"],
    ["b", "since"],
    ["c", "would have called"],
  ].filter(([k, v]) => respostas.get(k) === v).length;
  $("orientacao").textContent =
    `${pontos} de 3 acertos. ${pontos >= 2 ? "Uma conversa com um professor pode ajudar a escolher a turma." : "O Básico pode ser um bom ponto de partida."} Para ficar no Básico, basta seguir para as aulas. Para avaliar sua fala, peça uma avaliação de nível no chat.`;
});
$("teste-nivel").addEventListener("change", () => {
  $("orientacao").textContent = "";
});

$("entrar").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const venda = dados.estado.vendas.find((v) => v.id_venda === "V013");
  const email = $("email-comunidade").value.trim().toLowerCase();
  const vinculado = venda?.email_comunidade || venda?.email_compra;
  const oferta = dados.estado.ofertas.find((o) => o.oferta === venda?.oferta);
  const membro = dados.estado.membros.find((m) => m.email === email);
  $("acesso").textContent =
    email !== vinculado
      ? "Esse endereço não está vinculado à compra. Confira o e-mail ou peça ajuda no chat para validar a outra conta."
      : venda.status === "aprovada" && membro?.grupos.includes(oferta?.grupo)
        ? "Tudo certo, Nina! Você já pode entrar na comunidade. Se quiser, abra o Teste de nível no menu."
        : "O acesso ainda não está disponível. Fale com a equipe pelo chat.";
});

// Fila da equipe

const ROTULOS = {
  vincular: "Sim, é a mesma pessoa",
  recusar_vinculo: "Não é",
  remover: "Remover do grupo",
  investigar: "Pedir para investigar",
  acesso_legitimo: "Está tudo certo, manter",
  liberar: "Liberar o acesso",
};

/** Transforma a exceção técnica numa frase que qualquer pessoa entende. */
function emPortuguesClaro(x) {
  const nomes = x.alunos.map((a) => primeiro(a.nome));
  const nome = esc(juntar(nomes));
  const varios = nomes.length > 1;
  switch (x.tipo) {
    case "oferta_nao_cadastrada":
      return [
        `${nome} ${varios ? "pagaram e não conseguem" : "pagou e não consegue"} entrar`,
        `Falta cadastrar a “${esc(x.dados.oferta)}” no sistema. Confira os dados para liberar os acessos. Se houver dúvida sobre um e-mail, o caso fica para revisão.`,
      ];
    case "email_diferente":
      return [
        `${nome} usou dois e-mails?`,
        `Na compra: <strong class="break-all">${esc(x.alunos[0].email)}</strong><br>No grupo: <strong class="break-all">${esc(x.dados.email_comunidade)}</strong>`,
      ];
    case "membro_sem_venda":
      return [
        `${nome} está no grupo, mas não achamos a compra`,
        "Pode ser bolsista, alguém da equipe ou um acesso indevido.",
      ];
    case "renovacao":
      return [
        `O contrato de ${nome} venceu`,
        "O acesso já foi encerrado. É uma boa hora para oferecer a renovação.",
      ];
    case "nunca_acessou":
      return [`${nome} comprou e nunca entrou`, "Uma mensagem de boas-vindas pode ajudar a começar."];
    default:
      return [esc(x.titulo), esc(x.explicacao)];
  }
}

const botaoAcao = (a, estilo) =>
  `<button data-acao="${a.id}" class="botao ${estilo}">${esc(ROTULOS[a.id] ?? a.rotulo)}</button>`;

const etiqueta = (texto) =>
  `<p class="inline-block bg-sol text-noite font-bold text-sm rounded-full px-3 py-1 mb-2">${texto}</p>`;
const chamadosDoCaso = (x) =>
  dados.estado.chamados.filter((c) => c.status === "aberto" && c.excecao_id === x.id);

/** O que o aluno escreveu. O resumo só entra quando traz algo que o cartão ainda não diz. */
const pedidoDoAluno = (p, quem, comResumo) => `
  <div class="mt-3 border-l-4 border-sol pl-3 break-words">
    ${p.mensagem ? `<p><strong>${esc(quem)}:</strong> “${esc(p.mensagem)}”</p>` : ""}
    ${comResumo ? `<p class="text-suave">${esc(p.assunto)}. ${esc(p.resumo)}</p>` : ""}
  </div>`;

function nomeDoChamado(c) {
  const venda = dados.estado.vendas.find(
    (v) => [v.email_compra, v.email_comunidade].includes(c.aluno) && v.nome,
  );
  return venda ? primeiro(venda.nome) : c.aluno.includes("@") ? c.aluno : "Aluno";
}

function redigir(texto, atributo, rotulo) {
  return `<label class="block mt-3 text-sm font-bold">Mensagem sugerida
    <textarea maxlength="1000" rows="5" class="campo w-full mt-2 font-normal" data-texto>${esc(texto)}</textarea>
    </label><button ${atributo} class="botao sol mt-2">${rotulo}</button>`;
}

function proposta(x) {
  const renovacao = x.tipo === "renovacao";
  const nome = primeiro(x.alunos[0].nome);
  const texto = renovacao
    ? `Oi, ${nome}! Seu período de acesso à SpeakJourney terminou. Quer continuar com a gente? Se tiver interesse, posso te mostrar as opções de renovação e tirar suas dúvidas.`
    : `Oi, ${nome}! Boas-vindas à SpeakJourney! Para começar, entre na comunidade com o e-mail da compra e procure as aulas do seu nível. Ficou com alguma dúvida no primeiro acesso? Posso te ajudar por aqui.`;
  return `<details class="proposta mt-4"><summary>${renovacao ? "Revisar proposta de renovação" : "Revisar boas-vindas"}</summary>
    <p class="text-sm text-suave mt-2">Simulação sem canal definido. O texto ficará registrado no histórico.</p>
    ${redigir(texto, 'data-acao="' + x.acoes[0].id + '"', "Simular envio")}
  </details>`;
}

function retorno(c) {
  const nome = esc(nomeDoChamado(c));
  return `<article id="chamado-${c.id}" tabindex="-1" class="cartao p-5" data-retorno="${c.id}">
    <p class="text-sm font-bold text-emerald-800">Acesso liberado · Resposta pendente</p>
    <h3 class="text-lg font-bold mt-1">Conversa com ${nome}</h3>
    <p class="text-sm text-suave break-all">${esc(c.aluno)} · Chamado nº ${c.id}</p>
    ${c.mensagem_original ? `<div class="bg-nuvem rounded-xl p-3 mt-3 break-words"><strong>${nome}</strong><p>${esc(c.mensagem_original)}</p></div>` : ""}
    ${redigir(c.rascunho, 'data-responder="' + c.id + '"', "Enviar no chat")}
    ${c.pedidos.length ? '<p class="text-sm mt-3">Os demais pedidos continuam abertos.</p>' : ""}
  </article>`;
}

function formularioOferta({ grupos, grupo, duracao_meses }) {
  return `<form class="cadastro-oferta mt-4" autocomplete="off">
    <fieldset>
      <legend class="font-bold mb-2">Dados da oferta</legend>
      <div class="grid sm:grid-cols-2 gap-3">
        <label>Grupo
          <select name="grupo" class="campo w-full mt-1" required>
            ${grupos.map((g) => `<option ${g === grupo ? "selected" : ""}>${esc(g)}</option>`).join("")}
          </select>
        </label>
        <label>Meses de curso
          <input name="duracao_meses" class="campo w-full mt-1" value="${esc(duracao_meses)}" inputmode="numeric" pattern="[0-9]+" required>
        </label>
        <label>Preço total <span class="text-suave font-normal">(opcional)</span>
          <input name="preco" inputmode="decimal" placeholder="R$ 0,00" class="campo w-full mt-1">
        </label>
        <label>Pagamento
          <select name="pagamento" class="campo w-full mt-1">
            <option value="vista">À vista</option>
            <option value="parcelado">Parcelado</option>
          </select>
        </label>
        <label hidden>Número de parcelas
          <input name="parcelas" inputmode="numeric" pattern="[0-9]+" placeholder="Ex. 12" class="campo w-full mt-1" required disabled>
        </label>
        <output class="self-end py-3 text-ceu font-bold" aria-live="polite"></output>
      </div>
    </fieldset>
  </form>`;
}

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
function atualizarPreco(form, finalizar = false) {
  const { preco, pagamento, parcelas, duracao_meses: meses } = form.elements;
  const parcelado = pagamento.value === "parcelado";
  parcelas.disabled = !parcelado;
  parcelas.closest("label").hidden = !parcelado;
  preco.required = parcelado;
  meses.setCustomValidity(+meses.value >= 1 && +meses.value <= 60 ? "" : "Informe de 1 a 60 meses.");

  const [inteiro, fracao = ""] = preco.value.split(",");
  const total = Number(inteiro.replace(/\D/g, "")) * 100 + Number(fracao.padEnd(2, "0"));
  const n = Number(parcelas.value);
  const minimo = parcelado && n >= 2 ? n : 1;
  preco.setCustomValidity(
    preco.value && total < minimo ? "Cada pagamento deve valer pelo menos R$ 0,01." : "",
  );
  parcelas.setCustomValidity(parcelado && n < 2 ? "Informe pelo menos 2 parcelas." : "");
  if (finalizar && preco.value) preco.value = moeda.format(total / 100).replace(/\s/g, " ");
  form.querySelector("output").textContent =
    parcelado && n >= 2 && total >= n
      ? `${n}x de ${moeda.format(Math.round(total / n) / 100).replace(/\s/g, " ")}`
      : "";
}

function mascararReais(campo) {
  const original = campo.value;
  const cursor = campo.selectionStart;
  const antes = original.slice(0, cursor).replace(/[^0-9,]/g, "").length;
  const limpo = original.replace(/[^0-9,]/g, "");
  if (!limpo) {
    campo.value = "";
    return;
  }
  const [inteiro, fracao] = limpo.split(",");
  const reais = Number(inteiro || "0").toLocaleString("pt-BR");
  campo.value = "R$ " + reais + (fracao === undefined ? "" : "," + fracao.slice(0, 2));
  if (cursor === original.length) return;
  let pos = 3,
    vistos = 0;
  while (pos < campo.value.length && vistos < antes) {
    if (/[0-9,]/.test(campo.value[pos])) vistos++;
    pos++;
  }
  campo.setSelectionRange(pos, pos);
}

$("tela-equipe").addEventListener("input", ({ target }) => {
  const form = target.closest(".cadastro-oferta");
  if (!form) return;
  if (target.name === "preco") mascararReais(target);
  if (["duracao_meses", "parcelas"].includes(target.name)) {
    target.value = target.value.replace(/\D/g, "");
  }
  atualizarPreco(form);
});
$("tela-equipe").addEventListener("focusout", ({ target }) => {
  if (target.name === "preco") atualizarPreco(target.form, true);
});

function descreverOferta(o) {
  // Simulações anteriores aceitavam preços digitados livremente, como "1497".
  const partes = /^(?:([0-9]+)x\s*de\s*)?(?:R\$\s*)?(\d{1,12}|\d{1,3}(?:\.\d{3}){1,3})(?:,(\d{1,2}))?(?:\s*à vista)?$/i.exec(o.preco?.trim());
  let preco = "preço a confirmar";
  if (partes) {
    const [, parcelas, reais, centavos = ""] = partes;
    const valor = Number(reais.replace(/\./g, "") + "." + centavos);
    const formatado = moeda.format(valor).replace(/\s/g, " ");
    preco = parcelas ? parcelas + "x de " + formatado : formatado.replace(/,00$/, "") + " à vista";
  }
  return [o.oferta, preco, o.grupo, `${o.duracao_meses} ${o.duracao_meses === 1 ? "mês" : "meses"}`].join(
    " · ",
  );
}

function cartaoCaso(x) {
  const [titulo, texto] = emPortuguesClaro(x);
  const chamados = chamadosDoCaso(x);
  // Remover e descartar ficam em "Mais opções" quando há um caminho recomendado mais brando.
  const aVista = x.tipo === "email_diferente" ? x.acoes : x.acoes.slice(0, 1);
  const escondidas = x.acoes.filter((a) => !aVista.includes(a));
  const formulario = x.tipo === "oferta_nao_cadastrada" ? formularioOferta(x.dados) : "";
  return `
    <article id="caso-${esc(x.id)}" tabindex="-1" class="cartao p-5" data-excecao="${esc(x.id)}">
      ${chamados.length ? etiqueta("Também pediu ajuda no chat") : ""}
      <h3 class="text-lg font-bold text-noite">${titulo}</h3>
      <p class="mt-1 text-suave">${texto}</p>
      ${chamados.flatMap((c) => c.pedidos.map((p) => pedidoDoAluno(p, nomeDoChamado(c), !p.do_caso))).join("")}
      ${formulario}
      ${["renovacao", "nunca_acessou"].includes(x.tipo) ? proposta(x) : `<div class="flex flex-wrap gap-2 mt-4">${aVista.map((a, i) => botaoAcao(a.id === "cadastrar_oferta" && x.alunos.length > 1 ? { ...a, rotulo: `Liberar os ${x.alunos.length} acessos` } : a, i ? "leve" : "sol")).join("")}</div>`}
      <details class="mt-2"><summary>${escondidas.length ? "Mais opções" : "Ver detalhes"}</summary>
        <p class="text-suave mt-1">${esc(x.explicacao)} ${x.alunos
          .filter((a) => a.id_venda)
          .map((a) => `${esc(a.nome)}: compra ${esc(a.id_venda)}.`)
          .join(" ")} Certeza do sistema: ${x.confianca}.</p>
        ${escondidas.length ? `<div class="flex flex-wrap gap-2 mt-3">${escondidas.map((a) => botaoAcao(a, "leve")).join("")}</div>` : ""}
      </details>
    </article>`;
}

function cartaoChamado(c) {
  if (c.retorno_venda) return retorno(c);
  return `
    <article id="chamado-${c.id}" tabindex="-1" class="cartao p-5">
      ${c.pedidos.some((p) => p.mensagem) ? etiqueta("Pediu ajuda no chat") : ""}
      <h3 class="text-lg font-bold text-noite">${esc(juntar([...new Set(c.pedidos.map((p) => p.assunto))]))}</h3>
      <p class="text-suave break-words">${esc(c.aluno)}</p>
      ${c.pedidos.map((p) => pedidoDoAluno(p, nomeDoChamado(c), true)).join("")}
      <button data-concluir="${c.id}" class="botao sol mt-4">Já resolvi</button>
    </article>`;
}

function desenharRelatorio(linhas) {
  const removidos = linhas.filter((linha) => linha.removido);
  const semana = removidos.filter((linha) => linha.semana);
  $("tela-relatorio").innerHTML =
    `<h1>Reembolsos e vencimentos</h1><div class="cartao p-6"><strong>${removidos.length} ${removidos.length === 1 ? "removido" : "removidos"} · ${semana.length} nesta semana</strong>
      <p class="text-sm text-suave my-2">De 09 a 15/12/2026 · atualização automática a cada evento da simulação. Registros sem data ficam fora da contagem semanal.</p>
      ${linhas.map((l) => `<p class="py-2 break-words"><strong>${esc(l.nome)}</strong> · ${esc(l.motivo)} · ${dataBr(l.data) || "Data não informada"}<br><span class="text-sm">${l.semana ? "Nesta semana" : "Histórico"} · Comunidade agora · ${esc(l.grupos)}</span></p>`).join("")}
      <label class="block my-2"><input id="incluir-historico" type="checkbox"> Incluir histórico e registros sem data</label>
      <button class="botao leve" data-fazer="relatorio">Baixar CSV</button>
    </div>`;
}

function desenharAvaliacoes(estado) {
  const fila = estado.fila_nivel
    .filter(
      (p) =>
        p.status === "aguardando" &&
        p.pediu_em &&
        estado.membros.some((m) => m.email === p.email && m.grupos.length),
    )
    .sort((a, b) => a.pediu_em.localeCompare(b.pediu_em));
  $("tela-avaliacoes").innerHTML = `<h1>Fila de avaliação oral · ${fila.length}</h1><div class="cartao p-6">
      <p class="text-sm text-suave my-2">Sugestão para 16/12, horário de Brasília. Dois professores em blocos de 20 minutos, por ordem de espera. Horários fictícios, sujeitos a confirmação.</p>
      ${fila
        .map((p, i) => {
          const minutos = 540 + Math.floor(i / 2) * 20;
          const espera = Math.floor((Date.parse("2026-12-15") - Date.parse(p.pediu_em)) / 86400000);
          return `<div class="py-2 break-words"><strong>${esc(p.email)}</strong> · ${espera} dias de espera<br>Professor ${1 + (i % 2)} · ${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, "0")}<p class="text-sm text-suave">${esc(p.autoavaliacao)}</p></div>`;
        })
        .join("")}
    </div>`;
}

function exportarRelatorio() {
  const linhas = dados.relatorio.filter((r) => r.semana || $("incluir-historico").checked);
  // O Excel pode interpretar textos iniciados por sinais como fórmulas.
  const celula = (valor) => {
    const texto = String(valor ?? "").replace(/[\r\n]/g, " ");
    return '"' + (/^\s*[=+@-]/.test(texto) ? "'" : "") + texto.replaceAll('"', '""') + '"';
  };
  const csv = [
    "Venda;Aluno;Motivo;Data;Grupos atuais",
    ...linhas.map((r) => [r.id, r.nome, r.motivo, dataBr(r.data), r.grupos].map(celula).join(";")),
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  a.download = $("incluir-historico").checked ? "historico-acesso.csv" : "acesso-09-a-15-dez-2026.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function casosDaVenda(venda) {
  const emails = new Set([venda.email_compra, venda.email_comunidade].filter(Boolean));
  const casos = dados.excecoes.filter(
    (x) => x.requer_confirmacao && x.alunos.some((a) => a.id_venda === venda.id_venda || emails.has(a.email)),
  );
  const links = new Map();
  for (const caso of casos) {
    const outro = caso.dados.email_comunidade;
    if (outro) emails.add(outro);
    links.set("caso-" + caso.id, { titulo: caso.titulo, outro });
  }
  for (const c of dados.estado.chamados) {
    if (c.status !== "aberto" || !emails.has(c.aluno)) continue;
    const agrupado = dados.excecoes.some((x) => x.requer_confirmacao && x.id === c.excecao_id);
    const id = agrupado ? "caso-" + c.excecao_id : "chamado-" + c.id;
    if (!links.has(id)) links.set(id, { titulo: "Chamado nº " + c.id });
  }
  return [...links].map(([id, info]) => ({ id, ...info }));
}

function linksDaFila(casos) {
  return casos
    .map(
      ({ id, titulo, outro }) => `
    <div class="mt-3 rounded-xl bg-nuvem p-3">
      ${outro ? `<p>Outro e-mail encontrado na comunidade · <strong>${esc(outro)}</strong></p><p class="text-sm">Identidade ainda não confirmada.</p>` : ""}
      <a class="font-bold underline text-ceu" href="#equipe?caso=${encodeURIComponent(id)}">Caso aberto na fila →</a>
      <span class="block text-sm">${esc(titulo)}</span>
    </div>`,
    )
    .join("");
}

function consultarAluno() {
  const termo = $("buscar-aluno").value.trim().toLowerCase();
  if (!dados) return;
  if (!termo) {
    $("ficha").replaceChildren();
    return;
  }
  const { vendas, membros, chamados, ofertas } = dados.estado;
  const resultados = vendas
    .map((v) => ({ v, casos: casosDaVenda(v) }))
    .filter(({ v, casos }) =>
      [v.nome, v.email_compra, v.email_comunidade, v.id_venda, ...casos.map((c) => c.outro)].some((s) =>
        s?.toLowerCase().includes(termo),
      ),
    );
  $("ficha").innerHTML =
    resultados
      .map(({ v, casos }) => {
        const email = v.email_comunidade || v.email_compra;
        const membro = membros.find((m) => m.email === email);
        const oferta = ofertas.find((o) => o.oferta === v.oferta);
        const pedidos = chamados.filter((c) => [email, v.email_compra].includes(c.aluno));
        return `<article class="mt-3 border-t border-linha py-3">
      <strong>${esc(v.nome)} · ${esc(v.email_compra)}</strong>
      <p>Plataforma ${esc(v.plataforma)} · ${esc(v.id_venda)} · Compra em ${dataBr(v.data)}</p>
      <p>CRM simulado · ${v.status === "reembolsada" ? "Reembolso confirmado" + (v.data_reembolso ? " em " + dataBr(v.data_reembolso) : " (sem data)") : "Compra aprovada"}</p>
      <p>${esc(v.oferta)} · ${oferta ? esc(oferta.grupo) : "Cadastro pendente"}</p>
      <p>Comunidade · ${esc(membro?.grupos.join(", ") || "Sem grupo")} · ${esc(membro?.nivel || "Sem nível confirmado")}</p>
      ${email !== v.email_compra ? `<p>E-mail vinculado · ${esc(email)}</p>` : ""}
      <p>Atendimento · ${pedidos.map((c) => "#" + esc(c.id) + " " + (c.status === "concluido" ? "concluído" : "aberto")).join(", ") || "Sem pedidos pelo chat"}</p>
      ${linksDaFila(casos)}
    </article>`;
      })
      .join("") || "Nenhuma compra encontrada. Confira o e-mail usado no pagamento.";
}

$("buscar-aluno").addEventListener("input", consultarAluno);

function desenharFila() {
  const { estado, excecoes, metricas: m } = dados;
  const decidir = excecoes.filter((x) => x.requer_confirmacao);
  const ids = new Set(excecoes.map((x) => x.id));
  const chamados = estado.chamados.filter((c) => c.status === "aberto" && !ids.has(c.excecao_id));
  // Quem pediu ajuda no chat está esperando: vem primeiro.
  const pediu = (x) => chamadosDoCaso(x).length > 0;
  const casos = [...decidir.filter(pediu), ...decidir.filter((x) => !pediu(x))];
  const total = m.precisam_da_equipe;
  const numero = (n, rotulo, detalhe = "") => `
    <div class="flex items-baseline gap-3 px-5 py-2 sm:flex-col-reverse sm:justify-end sm:items-start sm:gap-0 sm:py-4"><dt class="order-2 sm:order-none text-suave">${rotulo}${detalhe && `<span class="block text-sm">${detalhe}</span>`}</dt><dd class="text-2xl sm:text-3xl font-bold text-noite min-w-[1.5rem]">${n}</dd></div>`;
  $("tela-equipe").innerHTML = `
    <h1 class="text-2xl md:text-3xl font-bold text-noite">${total ? `${total} ${total === 1 ? "caso precisa" : "casos precisam"} de você` : "Tudo em dia!"}</h1>
    <dl class="cartao grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-linha mt-4 mb-6">
      ${numero(m.precisam_da_equipe, "Precisam da equipe")}${numero(m.resolvidos_automaticamente, "Resolvidos automaticamente")}${numero(m.atendidos_pelo_assistente, "Atendidos pelo assistente", `${m.sem_precisar_da_equipe} sem precisar da equipe`)}
    </dl>
    ${estado.acessos_em_lote.length ? `<p class="cartao p-4 mb-4" role="status">Ofertas cadastradas pela equipe nesta simulação · <strong>${estado.acessos_em_lote.length}</strong><br>Acessos liberados com esses cadastros · <strong>${estado.acessos_em_lote.reduce((a, b) => a + b, 0)}</strong></p>` : ""}
    <div class="space-y-4">${chamados.map(cartaoChamado).join("")}${casos.map(cartaoCaso).join("") || (chamados.length ? "" : `<p class="cartao p-5">Nenhum caso esperando decisão. Quando um aluno precisar, ele aparece aqui.</p>`)}</div>
  `;
  $("contador").textContent = total;
}

function desenharOfertas(estado) {
  const consulta = $("consulta-oferta")?.value ?? "";
  $("tela-ofertas").innerHTML = `<h1>Ofertas e campanhas</h1>
    <section class="cartao p-6 mb-5">
      <h2 class="font-bold text-lg">Simular lançamento</h2>
      <p class="my-2 text-suave">A plataforma C envia uma campanha do Programa Anual. A central importa o preço de 6x de R$ 219,00 e o acesso ao grupo Alunos por 12 meses.</p>
      <form id="lancamento">
        <label>Nome da campanha<input class="campo w-full my-2" id="nome-campanha" required maxlength="80" value="Volta às aulas"></label>
        <button class="botao sol mt-2" type="submit">Simular lançamento</button>
      </form>
    </section>
    <section class="cartao p-6">
      <h2 class="font-bold text-lg mb-3">Conferir se uma oferta existe</h2>
      <label>Nome da oferta<input class="campo w-full" id="consulta-oferta" placeholder="Ex. Oferta Janeiro"></label>
      <p class="mt-2 break-words" role="status" id="situacao-oferta"></p>
      <ul class="mt-3 text-sm text-suave break-words">${estado.ofertas.map((o) => `<li>${esc(descreverOferta(o))}</li>`).join("")}</ul>
    </section>`;
  $("consulta-oferta").value = consulta;
  conferirOferta();
}

$("tela-ofertas").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const nome = $("nome-campanha").value.trim();
  if (!nome) return avisar("Informe o nome da campanha.", true);
  if (await chamar("catalogo", { estado: dados.estado, nome })) {
    $("consulta-oferta").value = nome;
    conferirOferta();
  }
});

function desenharHistorico(estado) {
  const feito = [...estado.log].reverse();
  const linhaFeito = (r) =>
    `<li class="py-2.5 border-b border-linha last:border-0 break-words">${esc(r.acao)}<span class="block text-sm">Motivo: ${esc(r.motivo)}</span><span class="block text-sm text-suave">${r.quem === "atendente" ? "Equipe" : r.quem === "agente" ? "Assistente" : r.quem}, ${esc(r.data_hora)}</span></li>`;
  const temNina = estado.vendas.some((v) => v.id_venda === "V013");
  const brunoReembolsado = estado.vendas.some((v) => v.id_venda === "V002" && v.status === "reembolsada");

  $("tela-historico").innerHTML = `<h1>Histórico de acessos</h1>
    ${
      temNina && brunoReembolsado
        ? ""
        : `
    <section class="mt-10">
      <h2 class="text-xl font-bold text-noite">Simular um evento</h2>
      <p class="text-suave mb-3">Simule um aviso da plataforma de pagamento. O sistema resolve sozinho.</p>
      <div class="flex flex-wrap gap-2">
        ${temNina ? "" : `<button data-simular="0" class="botao leve">Nina compra o curso</button>`}
        ${brunoReembolsado ? "" : `<button data-simular="3" class="botao leve">Reembolso do Bruno confirmado</button>`}
      </div>
    </section>`
    }
    ${
      feito.length
        ? `
    <section class="mt-10"><h2 class="text-xl font-bold text-noite mb-2">O que já foi feito</h2>
      <div class="cartao px-5 py-2"><ul>${feito.slice(0, 5).map(linhaFeito).join("")}</ul>
      ${feito.length > 5 ? `<details class="pb-2"><summary>Ver mais ${feito.length - 5}</summary><ul>${feito.slice(5).map(linhaFeito).join("")}</ul></details>` : ""}</div></section>`
        : ""
    }`;
}

// --- Parte técnica ---

function desenharWebhooks() {
  $("botoes-webhook").innerHTML = WEBHOOKS.map(
    (w, i) => `
    <button data-webhook="${i}" aria-pressed="${i === webhookAtual}" class="cartao p-4 text-left flex flex-col justify-start ${i === webhookAtual ? "!border-noite ring-1 ring-noite" : "hover:bg-nuvem"}">
      <strong class="text-noite">${w.titulo}</strong><span class="text-suave text-sm">${w.nota}</span></button>`,
  ).join("");
  $("rotulo-plataforma").textContent = WEBHOOKS[webhookAtual].plataforma;
  $("resultado-webhook").innerHTML = !ultimoWebhook
    ? `<p class="text-suave">Envie um aviso para ver a conversão.</p>`
    : `
    <table>${Object.entries(ultimoWebhook.normalizada)
      .map(
        ([k, v]) =>
          `<tr><th scope="row" class="font-mono">${esc(k)}</th><td class="break-all">${esc(v ?? "não informado")}</td></tr>`,
      )
      .join("")}</table>
    <p class="mt-4"><strong>O que mudou:</strong> ${esc(ultimoWebhook.mensagem)}</p>
    <button data-fazer="enviar-webhook" class="botao leve mt-3">Enviar de novo, para testar repetição</button>`;
}

function desenharRegistroEDados() {
  const e = dados.estado;
  const tabela = (titulo, cabecalho, linhas) => `
    <details class="cartao px-4 py-2 mb-3"><summary>${titulo} (${linhas.length})</summary>
      <div class="overflow-x-auto mt-2"><table><thead><tr>${cabecalho.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
      <tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  $("registro-e-dados").innerHTML = `
    <h2 class="text-xl font-bold text-noite mb-3">Registro e dados</h2>
    ${tabela(
      "Registro de ações",
      ["Quando", "Quem", "O que fez", "Motivo"],
      [...e.log].reverse().map((r) => [r.data_hora, r.quem, r.acao, r.motivo]),
    )}
    ${tabela(
      "Vendas",
      ["Venda", "Data", "Aluno", "E-mail da compra", "Telefone", "Plataforma", "Oferta", "Status"],
      e.vendas.map((v) => [
        v.id_venda,
        dataBr(v.data),
        v.nome,
        v.email_compra,
        v.telefone,
        v.plataforma,
        v.oferta,
        v.status,
      ]),
    )}
    ${tabela(
      "Planilha de ofertas",
      ["Oferta", "Preço", "Grupo", "Meses"],
      e.ofertas.map((o) => [o.oferta, o.preco, o.grupo, o.duracao_meses]),
    )}
    ${tabela(
      "Membros da comunidade",
      ["E-mail", "Grupos", "Nível", "Último acesso"],
      e.membros.map((x) => [
        x.email,
        x.grupos.join(", ") || "nenhum",
        x.nivel ?? "sem registro",
        dataBr(x.ultimo_acesso) || "nunca",
      ]),
    )}
    ${tabela(
      "Fila de avaliação de nível",
      ["E-mail", "Pediu em", "Autoavaliação", "Status"],
      e.fila_nivel.map((p) => [p.email, dataBr(p.pediu_em), p.autoavaliacao, p.status]),
    )}
    ${tabela(
      "Aulas ao vivo (inventadas)",
      ["Aula", "Nível", "Quando"],
      e.aulas.map((a) => [a.titulo, a.nivel, a.quando]),
    )}`;
}

function escolherWebhook(i) {
  webhookAtual = i;
  ultimoWebhook = null;
  $("json-bruto").value = JSON.stringify(WEBHOOKS[i].payload, null, 2);
  desenharWebhooks();
}

async function enviarWebhook() {
  let payload;
  try {
    payload = JSON.parse($("json-bruto").value);
  } catch {
    return avisar("O texto não é um JSON válido. Confira vírgulas e aspas.", true);
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload))
    return avisar("O aviso precisa ser um objeto JSON, entre chaves.", true);
  const r = await chamar(
    `webhook/${WEBHOOKS[webhookAtual].plataforma}`,
    { estado: dados.estado, payload },
    true,
  );
  if (!r) return;
  ultimoWebhook = { normalizada: r.normalizada, mensagem: r.mensagem };
  desenharWebhooks();
}

function simular(i) {
  const w = WEBHOOKS[i];
  return chamar(`webhook/${w.plataforma}`, { estado: dados.estado, payload: w.payload }, true);
}

// --- Navegação e ações ---

function desenhar() {
  const comprou = dados.estado.vendas.some((v) => v.id_venda === "V013");
  $("comprar").style.display = comprou ? "none" : "";
  $("entrar").hidden = !comprou;
  $("acesso").textContent = "";
  desenharChat();
  desenharFila();
  consultarAluno();
  desenharAvaliacoes(dados.estado);
  desenharOfertas(dados.estado);
  desenharHistorico(dados.estado);
  desenharRelatorio(dados.relatorio);
  desenharWebhooks();
  desenharRegistroEDados();
  if (location.hash.startsWith("#equipe?")) destacarCaso(location.hash.split("?")[1]);
}

function alternarMenu(aberto) {
  document.body.classList.toggle("menu-aberto", aberto);
  $("sombra").hidden = !aberto;
  $("abrir-menu").setAttribute("aria-expanded", String(aberto));
  $("abrir-menu").setAttribute("aria-label", aberto ? "Fechar menu" : "Abrir menu");
}
$("abrir-menu").onclick = () => alternarMenu($("sombra").hidden);
$("sombra").onclick = () => alternarMenu(false);
$("menu").addEventListener("click", (e) => {
  if (e.target.closest("a,button")) alternarMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("sombra").hidden) {
    alternarMenu(false);
    $("abrir-menu").focus();
  }
});
$("ilustracao").append(document.querySelector(".boas .cena").cloneNode(true));
$("sair").onclick = () => {
  location.hash = "entrada";
};
$("trocar-perfil").onclick = () => {
  location.hash = "perfis";
};

function mostrarTela() {
  const [pedida, parametros] = location.hash.slice(1).split("?");
  const entrada = !TELAS.includes(pedida);
  document.body.classList.toggle("na-entrada", entrada);
  $("portal").hidden = !entrada;
  $("boas-vindas").hidden = pedida === "perfis";
  $("perfis").hidden = pedida !== "perfis";
  if (entrada) {
    alternarMenu(false);
    $("aviso").hidden = true;
    $("portal").querySelector("section:not([hidden]) h1").focus({ preventScroll: true });
    scrollTo(0, 0);
    return;
  }
  const tela = pedida;
  for (const t of TELAS) $(`tela-${t}`).hidden = t !== tela;
  alternarMenu(false);
  $("local").textContent = $("menu")
    .querySelector(`[href="#${tela}"]`)
    .textContent.trim()
    .replace(/\d+$/, "")
    .trim();
  for (const a of $("menu").querySelectorAll("a")) {
    if (a.getAttribute("href") === `#${tela}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("aviso").hidden = true;
  $("mensagens").scrollTop = $("mensagens").scrollHeight;
  scrollTo(0, 0);
  if (tela === "equipe") destacarCaso(parametros);
}

function destacarCaso(parametros) {
  const id = new URLSearchParams(parametros).get("caso");
  const cartao = id && $(id);
  if (!cartao || !cartao.matches("#tela-equipe article")) return;
  cartao.focus({ preventScroll: true });
  cartao.scrollIntoView({ block: "center" });
}

async function novaConversa() {
  const { conversa, ...resto } = dados.estado; // sem conversa, a API começa uma nova
  if (await chamar("conciliar", { estado: resto }, true)) $("form-chat").reset();
}

const FAZER = {
  "nova-conversa": novaConversa,
  relatorio: exportarRelatorio,
  "enviar-webhook": enviarWebhook,
  reiniciar: async () => {
    if (!(await chamar("seed"))) return;
    $("teste-nivel").reset();
    $("orientacao").textContent = "";
    $("entrar").reset();
    $("form-chat").reset();
    $("buscar-aluno").value = "";
    consultarAluno();
    escolherWebhook(0);
    location.hash = "entrada";
    scrollTo(0, 0);
    setTimeout(() => avisar("Pronto, tudo voltou ao começo."), 50); // depois da troca de tela, que esconde avisos
  },
};

document.addEventListener("input", (ev) => {
  if (ev.target.matches("[data-retorno] textarea")) {
    const id = Number(ev.target.closest("[data-retorno]").dataset.retorno);
    dados.estado.chamados.find((c) => c.id === id).rascunho = ev.target.value;
    salvarEstado();
  }
  if (ev.target.id === "consulta-oferta") conferirOferta();
});

function conferirOferta() {
  const nome = $("consulta-oferta").value.trim();
  const normalizar = (s) =>
    s
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Mn}/gu, "");
  const oferta = dados.estado.ofertas.find((o) => normalizar(o.oferta) === normalizar(nome));
  $("situacao-oferta").textContent = !nome
    ? ""
    : oferta
      ? descreverOferta(oferta)
      : "Cadastro não encontrado. Confira a grafia ou use a opção de simular lançamento acima.";
}

document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b || !dados || ocupado) return;
  const d = b.dataset;
  if (d.fazer) return FAZER[d.fazer]();
  if (d.simular) return simular(Number(d.simular));
  if (d.webhook) return escolherWebhook(Number(d.webhook));
  if (d.responder) {
    const mensagem = b.closest("article").querySelector("[data-texto]").value;
    return chamar("acao", {
      estado: dados.estado,
      acao: "responder_chamado",
      chamado_id: Number(d.responder),
      parametros: { mensagem },
    });
  }
  if (d.concluir)
    return chamar("acao", { estado: dados.estado, acao: "concluir_chamado", chamado_id: Number(d.concluir) });
  if (d.acao) {
    const cartao = b.closest("[data-excecao]");
    const form = cartao.querySelector(".cadastro-oferta");
    if (form) {
      atualizarPreco(form, true);
      if (!form.reportValidity()) return;
    }
    const parametros = form ? Object.fromEntries(new FormData(form)) : {};
    const texto = cartao.querySelector("[data-texto]");
    if (texto) parametros.mensagem = texto.value;
    const r = await chamar("acao", {
      estado: dados.estado,
      excecao_id: cartao.dataset.excecao,
      acao: d.acao,
      parametros,
    });
    if (r && d.acao === "cadastrar_oferta") {
      $("tela-equipe").querySelector("[data-retorno]")?.scrollIntoView({ block: "center" });
    }
  }
});

$("form-chat").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const campo = $("entrada-chat");
  const texto = campo.value.trim();
  if (!texto || !dados || ocupado) return;
  campo.value = "";
  campo.focus();
  if (!(await chamar("chat", { estado: dados.estado, mensagem: texto }, true))) campo.value = texto;
});

addEventListener("hashchange", mostrarTela);

(async function iniciar() {
  mostrarTela();
  $("json-bruto").value = JSON.stringify(WEBHOOKS[0].payload, null, 2);
  let salvo = null;
  try {
    salvo = JSON.parse(localStorage.getItem(CHAVE));
  } catch {
    /* nada salvo, ou salvo com defeito */
  }
  if (salvo) {
    // Estado salvo por uma versão antiga é descartado.
    try {
      if (await chamar("conciliar", { estado: salvo })) return;
    } catch {
      /* recomeça do zero */
    }
  }
  if (!(await chamar("seed"))) {
    $("tela-equipe").innerHTML = $("respostas").innerHTML =
      `<p>Não foi possível carregar. <a href="" class="underline font-bold">Tentar de novo</a></p>`;
  }
})();
