import { hoje, niveis, mascara, normal, nums, risco, status, acesso, ativos } from "./dados.js";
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
  go,
  modal,
  btn,
  link,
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
  trocar,
  historico,
  buscar,
  toast,
  log,
  done,
  stats,
  table,
  nomeStatus,
} from "./ui.js";

import {
  situacao,
  parcela,
  vendas,
  vitrine,
  mudar,
  bloquearExclusao,
  pendencias,
  cadastrar,
  cpfErro,
  encontrar,
  autenticar,
  evento,
  cpfLivre,
  lerEvento,
} from "./acesso.js";
const reais = (v) => (v / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const preco = (o) =>
  !o.valor
    ? t("Preço a confirmar", "Price pending")
    : (o.n === 1 || o.ambos ? reais(o.valor) + t(" à vista", " upfront") : "") +
      (o.ambos ? t(" ou ", " or ") : "") +
      (o.n > 1 ? o.n + "× " + t("de ", "") + reais(parcela(o.valor, o.n)) : "");
const oferta = (id) => db.ofertas.find((o) => o.id === Number(id));
const periodo = (o) => (o.inicio || o.fim ? data(o.inicio) + " – " + data(o.fim) : t("Contínua", "Ongoing"));
const toggle = (o) => (o.ativa ? t("Desativar", "Disable") : t("Ativar", "Enable"));
const estado = (s) => badge(nomeStatus(s), s === "active" ? "activeTag" : s);
pages.offers = () =>
  pendencias(db)
    .map(([nome, list]) =>
      card(
        `<div class="row"><div><b>${t("Chegou venda de uma oferta sem cadastro", "Sale without a registered offer")}: ${esc(nome)}, ${list.length} ${t(list.length === 1 ? "aluno aguardando" : "alunos aguardando", list.length === 1 ? "student waiting" : "students waiting")}</b><p>${list.map((a) => esc(a.nome)).join(" · ")}</p></div>${btn("register", t("Cadastrar e liberar acessos", "Register and grant access"), nome)}</div>`,
        "warn",
      ),
    )
    .join("") +
  `<div class="row"><h2>${t("Ofertas da escola", "School offers")}</h2>${btn("edit", "＋ " + t("Criar oferta", "Create offer"))}</div>` +
  db.ofertas
    .map((o) =>
      card(
        `<div class="row"><h3>${esc(o.nome)}</h3>${estado(situacao(o))}</div><p>${preco(o)} · ${o.meses} ${t("meses", "months")} · ${vendas(db, o).length} ${t("vendas", "sales")}</p><div class="row"><small>${t("Validade", "Validity")}: ${periodo(o)}</small><div class="line">${btn("edit", t("Editar", "Edit"), o.id, "ghost")}${btn("toggle", toggle(o), o.id, "ghost")}${btn("remove", t("Excluir", "Delete"), o.id, "danger")}</div></div>`,
      ),
    )
    .join("");
function criar(o) {
  const liberados = cadastrar(db, { ...o, id: Math.max(0, ...db.ofertas.map((o) => o.id)) + 1 });
  log("", [`Oferta criada · ${o.nome}`, `Offer created · ${o.nome}`]);
  for (const a of liberados)
    log(a.id, ["Acesso liberado após cadastro da oferta", "Access granted after registering offer"], 4);
  done(t("Oferta cadastrada", "Offer registered"));
}
actions.register = (nome) => criar({ nome, valor: 0, n: 1, ativa: false, inicio: "", fim: "", meses: 12 });
const numero = 'required inputmode="numeric" pattern="[0-9]+" maxlength="3"';
changes.meses = (v, e) => (e.value = nums(v));
actions.edit = (id) => {
  const o = oferta(id) || { nome: "", valor: 0, n: 1, meses: 12, ativa: true, inicio: hoje };
  modal(
    id ? t("Editar oferta", "Edit offer") : t("Criar oferta", "Create offer"),
    form(
      "offer",
      input("nome", t("Nome", "Name"), o.nome, id ? "readonly" : 'required maxlength="80"') +
        `<div class="grid">${input("valor", t("Preço total", "Full price"), reais(o.valor), 'required inputmode="numeric"')}${sel(
          "forma",
          t("Pagamento", "Payment"),
          [
            ["1", t("À vista", "Upfront")],
            ["2", t("Parcelado", "Installments")],
            ["3", t("Ambos", "Both")],
          ],
          o.ambos ? 3 : o.n > 1 ? 2 : 1,
        )}</div><div id="split">${input("parcelas", t("Parcelas", "Installments"), o.n > 1 ? o.n : 12, 'type="number" min="2" max="48" required')}<p id="each"></p></div><div class="grid">${input("meses", t("Meses de acesso", "Access months"), o.meses, numero)}${sel(
          "ativa",
          t("Status", "Status"),
          [
            [1, t("Ativa", "Active")],
            [0, t("Inativa", "Inactive")],
          ],
          +o.ativa,
        )}${input("inicio", t("Início", "Start"), o.inicio, 'type="date"')}${input("fim", t("Fim", "End"), o.fim, 'type="date"')}</div><input type="hidden" name="id" value="${id}">`,
    ),
  );
  changes.forma();
};
changes.valor = (v, e) => {
  e.value = reais(+nums(v).slice(0, 10));
  changes.forma();
};
changes.parcelas = changes.forma = () => {
  const f = $("#offer").elements;
  $("#split").hidden = f.parcelas.disabled = f.forma.value === "1";
  $("#each").textContent = preco({ valor: +nums(f.valor.value), n: +f.parcelas.value });
};
function autorizar(o, novo) {
  modal(
    toggle(o),
    `<p>${esc(o.nome)}</p>` +
      form(
        "admin",
        input(
          "password",
          t("Senha do administrador", "Administrator password"),
          "",
          'type="password" required',
        ) + t("Senha de demonstração: admin123", "Demo password: admin123"),
        t("Autorizar", "Authorize"),
      ),
  );
  forms.admin = (v) => {
    if (!mudar(o, novo.ativa, v.password)) return toast(t("Senha incorreta", "Invalid password"));
    salvarOferta(o, novo);
  };
}
function salvarOferta(o, novo) {
  Object.assign(o, novo);
  log("", [
    `${o.nome} · ${o.ativa ? "Ativa" : "Inativa"} · ${reais(o.valor)} · ${periodo(o)}`,
    `${o.nome} · ${o.ativa ? "Enabled" : "Disabled"} · ${reais(o.valor)} · ${periodo(o)}`,
  ]);
  done(t("Oferta atualizada", "Offer updated"));
}
actions.toggle = (id) =>
  oferta(id).valor ? autorizar(oferta(id), { ativa: !oferta(id).ativa }) : actions.edit(id);
forms.offer = (v) => {
  const o = oferta(v.id),
    novo = {
      nome: v.nome.trim(),
      valor: +nums(v.valor),
      meses: +v.meses,
      n: +v.parcelas || 1,
      ambos: v.forma === "3",
      inicio: v.inicio,
      fim: v.fim,
      ativa: v.ativa === "1",
    };
  if (!novo.nome || db.ofertas.some((x) => x !== o && normal(x.nome) === normal(novo.nome)))
    return toast(t("Confira o nome da oferta.", "Check the offer name."));
  if (!novo.meses) return toast(t("Informe os meses de acesso.", "Enter the number of months."));
  if (novo.valor < novo.n || (novo.fim && novo.inicio > novo.fim))
    return toast(t("Confira o preço e as datas.", "Check price and dates."));
  if (!o) return criar(novo);
  if (o.ativa !== novo.ativa) return autorizar(o, novo);
  salvarOferta(o, novo);
};
actions.remove = (id) => {
  const o = oferta(id),
    block = bloquearExclusao(db, o);
  if (block)
    return toast(
      block === "active"
        ? t("Desative a oferta antes de excluir.", "Disable the offer first.")
        : t(
            "Esta oferta já tem vendas e não pode ser excluída. Ela fica desativada para manter o histórico.",
            "This offer has sales. It stays disabled to preserve its history.",
          ),
    );
  if (confirm(t("Excluir ", "Delete ") + o.nome + "?")) {
    db.ofertas = db.ofertas.filter((x) => x !== o);
    log("", ["Oferta excluída · " + o.nome, "Offer deleted · " + o.nome]);
    done();
  }
};
const erros = {
  invalid: ["CPF inválido. Confira os números.", "Invalid CPF. Check the digits."],
  duplicate: ["Este CPF já tem cadastro. Entre com ele.", "This CPF is registered. Sign in with it."],
  email: ["E-mail já cadastrado.", "Email already registered."],
  missing: ["Venda não encontrada", "Sale not found"],
  repeat: ["Evento já processado", "Already processed"],
  refund: ["Acesso removido por reembolso", "Access removed after refund"],
  pending: ["Venda aguardando cadastro da oferta", "Sale waiting for offer registration"],
  ok: ["Venda aprovada e acesso liberado", "Sale approved and access granted"],
};
const campoCPF = () => input("cpf", "CPF", cpfLivre(db), 'inputmode="numeric" required maxlength="14"');
changes.cpf = (v, e) => (e.value = mascara(v));
const senha = (v = "", label = t("Senha", "Password")) =>
  input("senha", label, v, 'required type="password" autocomplete="off"');

function resumo(o) {
  return `<strong>${esc(o.nome)}</strong><p>${o.meses} ${t("meses de acesso", "months of access")}</p><h2>${preco(o)}</h2>`;
}
pages.buy = () => {
  const ofertas = vitrine(db),
    atual = ofertas.find((o) => o.id === 3) || ofertas[0];
  const campos =
    input("nome", t("Nome completo", "Full name"), "", 'maxlength="80" required pattern=".*\\S.*"') +
    input("email", "E-mail", "", "type=email required") +
    `<div class="pair">${campoCPF()}${input("telefone", t("Telefone", "Phone"), "", 'type="tel" required')}</div>` +
    senha("", t("Criar senha", "Create password")) +
    `<p>${t("Use esta senha com seu CPF ou e-mail para entrar na comunidade.", "Use this password with your CPF or email to sign in to the community.")}</p><h2>${t("Pagamento", "Payment")}</h2>` +
    sel(
      "oferta",
      t("Oferta", "Offer"),
      ofertas.map((o) => [o.id, o.nome]),
      atual.id,
    ) +
    `<div id="paymethod">${pagamento(atual)}</div>`;
  return `<div class="checkout">
 <section class="intro">
 <div class="cover"><span>${t("CURSO DE INGLÊS ONLINE", "ONLINE ENGLISH COURSE")}</span>
 <h1>${t("Inglês para o seu dia a dia", "English for everyday life")}</h1>
 <svg viewBox="0 0 280 220" aria-hidden="true"><circle cx="222" cy="76" r="45" fill="#ffca1b"/><path fill="#62d6c0" d="M0 220 117 55 250 220"/><path fill="#d7fff7" d="m78 110 39-55 45 56-38-17-14 18-10-17"/><path fill="#4269e3" d="M60 220 206 116 300 200V220"/><path d="M0 167Q94 145 280 207V220H0" fill="#0a225c"/></svg>
 </div>
 <div class="summary"><h3>${t("O que está incluído", "What’s included")}</h3>${t(
   [
     "Aulas gravadas para estudar no seu ritmo",
     "Conversação ao vivo com a sua turma",
     "Acesso à comunidade de alunos",
   ],
   [
     "Recorded lessons at your own pace",
     "Live conversation with your group",
     "Access to the student community",
   ],
 )
   .map((x) => `<p>✓　${x}</p>`)
   .join("")}
 <div id="price" aria-live="polite">${resumo(atual)}</div></div></section>
 ${card(`<h2>${t("Faça sua matrícula", "Enroll now")}</h2><p>${t("Simulação da página de pagamento. Use apenas dados fictícios.", "Checkout simulation. Use fictional details only.")}</p>` + form("pay", campos, t("Pagar (simulação)", "Pay (simulation)")))}
 </div>`;
};
function pagamento(o) {
  return sel("metodo", t("Forma de pagamento", "Payment method"), [
    ...(o.n === 1 || o.ambos
      ? [
          ["Pix", "Pix"],
          ["Boleto", t("Boleto", "Bank slip")],
        ]
      : []),
    ["Cartão", t("Cartão", "Card") + (o.n > 1 ? " · " + preco({ ...o, ambos: false }) : "")],
  ]);
}
changes.oferta = (id) => {
  const o = oferta(id) || vitrine(db)[0];
  $("#paymethod").innerHTML = pagamento(o);
  $("#price").innerHTML = resumo(o);
};
async function hash(s) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
forms.pay = async (v) => {
  const o = vitrine(db).find((o) => o.id === +v.oferta),
    id = crypto.randomUUID(),
    nome = v.nome.trim();
  const r = evento(db, {
    ...v,
    nome,
    senha: await hash(v.senha),
    id,
    oferta: o.nome,
    compra: hoje,
    plataforma: "C",
    padrao: !o.id,
    valor: o.valor,
    n: v.metodo === "Cartão" ? o.n : 1,
  });
  if (r !== "ok") return toast(tr(erros[r]));
  trocar(id);
  db.eventos.unshift({ a: { id, plataforma: "C", compra: hoje }, r });
  log(id, erros.ok, 4);
  done();
  modal(
    t("Acesso de ", "Access for ") + esc(nome) + t(" liberado automaticamente", " automatically granted"),
    `<p>${t("Prévia do e-mail de boas-vindas", "Welcome email preview")} · ${esc(v.email)}</p><h3>${t("Que bom ter você aqui!", "Welcome!")}</h3><p>${t("Entre na comunidade com seu CPF ou e-mail e a senha que criou. Faça a autoavaliação para encontrar sua turma.", "Sign in with your CPF or email and the password you created. Take the self-assessment to find your group.")}</p>${link("login", t("Entrar na comunidade", "Join the community"))}`,
  );
};

pages.login = () =>
  `<div class="signin">${card(
    `<h1>${t("Entrar na comunidade", "Sign in")}</h1>
 <div class="tabs">${link("login", t("Aluno", "Student"), "current")}${link("team", t("Equipe", "Team"), "ghost")}</div>` +
      form(
        "login",
        input("login", t("CPF ou e-mail", "CPF or email"), aluno().email) +
          senha(aluno().senha ? "" : "demo123"),
        t("Entrar", "Sign in"),
      ) +
      `<details><summary>${t("Testar com um aluno fictício", "Try a demo student")}</summary>${sel("exampleStudent", t("Conta de demonstração", "Demo account"), [["", t("Escolha um exemplo", "Choose an example")], ...db.alunos.filter((a) => !a.senha && acesso(a)).map((a) => [a.id, a.nome + " · " + a.nivel])])}</details>`,
  )}</div>`;
changes.exampleStudent = (id) => {
  if (!id) return;
  $("#login [name=login]").value = aluno(id).email;
  $("#login [name=senha]").value = "demo123";
};
pages.team = () =>
  `<div class="signin">${card(
    `<h1>${t("Acesso da equipe", "Staff sign-in")}</h1>
 <div class="tabs">${link("login", t("Aluno", "Student"), "ghost")}${link("team", t("Equipe", "Team"), "current")}</div>
 <p>${t("Conta de demonstração da equipe de atendimento.", "Demo account for support staff.")}</p>` +
      form(
        "staff",
        input("email", "E-mail", "equipe@exemplo.com", "readonly") + senha("admin123"),
        t("Entrar como equipe", "Sign in as staff"),
      ),
  )}</div>`;
forms.staff = (v) => {
  if (v.senha !== "admin123") return toast(t("Confira a senha de demonstração.", "Check the demo password."));
  ctx.role = 2;
  go("offers");
};
function entrar(a) {
  ctx.role = 1;
  trocar(a.id);
  a.ultimo = hoje;
  log(a.id, ["Entrou na comunidade", "Signed in"]);
  go("home");
}
forms.login = async (v) => {
  const conta = encontrar(db, v.login),
    a = autenticar(db, v.login, conta?.senha ? await hash(v.senha) : v.senha);
  if (!a) return toast(t("Confira seu CPF ou e-mail e a senha.", "Check your CPF or email and password."));
  if (!acesso(a))
    return toast(t("Acesso indisponível. Fale com a equipe.", "Access unavailable. Contact support."));
  if (a.cpf) return entrar(a);
  modal(
    t(
      "Complete seu cadastro com o CPF para entrar com ele das próximas vezes",
      "Add a CPF to sign in with it next time",
    ),
    form("complete", campoCPF()),
  );
  forms.complete = (v) => {
    const erro = cpfErro(db, v.cpf);
    if (erro) return toast(tr(erros[erro]));
    a.cpf = v.cpf;
    log(a.id, ["Completou o cadastro com CPF", "Added CPF at first sign-in"]);
    entrar(a);
  };
};

const alerta = (a) => ativos(a) && risco(a);
const situacaoAluno = (a) => (status(a) === "active" ? "current" : status(a));
const etiquetas = (a) =>
  estado(situacaoAluno(a)) +
  (alerta(a) ? " " + estado("risk") : "") +
  (a.reembolso
    ? `<small>${t("Removido automaticamente em ", "Automatically removed on ") + data(a.reembolso)}</small>`
    : "");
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
const filtrados = () =>
  db.alunos.filter(
    (a) =>
      buscar(a, filtros.q) &&
      (!filtros.s || (filtros.s === "risk" ? alerta(a) : situacaoAluno(a) === filtros.s)) &&
      (!filtros.l || a.nivel === filtros.l) &&
      (!filtros.o || a.oferta === filtros.o),
  );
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
const listagem = () =>
  table(
    titulos,
    filtrados().map((a) => [
      btn("find", esc(a.nome), a.id, "ghost"),
      etiquetas(a),
      opcoes(a) + (alerta(a) ? btn("message", nomes.motivate, a.id + " motivate", "ghost") : ""),
      ...valores(a).map(esc),
    ]),
  );
const busca = (n, v) => input(n, t("Nome, e-mail ou CPF", "Name, email or CPF"), v, 'type="search"');
pages.report = () => {
  const count = (f) => db.alunos.filter(f).length;
  const filtro = (k, label, items) => sel(k, label, [["", t("Todos", "All")], ...items], filtros[k]);
  return (
    stats(
      t(
        [
          "Alunos ativos",
          "Vencem em até 7 dias",
          "Vencidos aguardando ação",
          "Reembolsados · Remoção automática",
          "Em risco de desistência",
        ],
        [
          "Active students",
          "Expire within 7 days",
          "Expired · Awaiting action",
          "Refunded · Auto-removed",
          "At risk of dropping out",
        ],
      ).map((x, i) => [
        x,
        count(
          [ativos, (a) => status(a) === "soon", (a) => status(a) === "expired", (a) => !!a.reembolso, alerta][
            i
          ],
        ),
      ]),
    ) +
    card(
      `<div class="row"><p>${t("Atualizado automaticamente a cada evento", "Updated automatically after each event")}</p>${btn("csv", t("Baixar CSV", "Download CSV"))}</div><div class="grid">${busca("q", filtros.q)}${filtro(
        "s",
        "Status",
        ["current", "soon", "expired", "risk", "pending", "removed", "refund", "unknown"].map((s) => [
          s,
          nomeStatus(s),
        ]),
      )}${filtro(
        "l",
        t("Nível", "Level"),
        niveis.map((n) => [n, n]),
      )}${filtro(
        "o",
        t("Oferta", "Offer"),
        [...new Set(db.alunos.map((a) => a.oferta).filter(Boolean))].map((n) => [n, n]),
      )}</div><div id="rows">${listagem()}</div>`,
    )
  );
};
for (const k in filtros)
  changes[k] = (v) => {
    filtros[k] = v;
    $("#rows").innerHTML = listagem();
  };
actions.csv = () => {
  const rows = [
    titulos.filter((_, i) => i !== 2),
    ...filtrados().map((a) => [
      a.nome,
      nomeStatus(situacaoAluno(a)) + (alerta(a) ? " · " + nomeStatus("risk") : ""),
      ...valores(a),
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
  a.download = "SpeakJourney.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function ficha(a) {
  return (
    card(
      `<div class="row"><div class="line">${avatar(a.nome)}<h2>${esc(a.nome)}</h2></div>${etiquetas(a)}</div><p>${esc(a.email)} · CPF ${esc(a.cpf || "—")} ${esc(a.telefone)}</p>${a.outro ? `<p>${t("Outro e-mail", "Other email")}: ${esc(a.outro)}</p>` : ""}<div class="grid">${valores(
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
    card(`<h3>${t("Histórico", "History")}</h3>` + historico(db.log.filter((r) => r.id === a.id)))
  );
}
const resultados = (q) => {
  const list = db.alunos.filter((a) => buscar(a, q));
  return list.length === 1
    ? ficha(list[0])
    : card(
        table(
          t(["Aluno", "E-mail", "CPF", "Situação"], ["Student", "Email", "CPF", "Status"]),
          list.map((a) => [btn("find", esc(a.nome), a.id, "ghost"), esc(a.email), esc(a.cpf), etiquetas(a)]),
        ),
      );
};
pages.students = () => busca("lookup", ctx.query) + `<div id="hits">${resultados(ctx.query || "")}</div>`;
changes.lookup = (q) => {
  ctx.query = q;
  $("#hits").innerHTML = resultados(q);
};
const exemplos = [
  [
    "C",
    {
      order_id: "V013",
      status: "paid",
      event_time: "2026-12-14T18:30:00Z",
      item_name: "Programa Anual",
      amount_cents: 149700,
      customer_name: "Nina Castro",
      customer_email: "NINA.castro@exemplo.com",
    },
  ],
  [
    "A",
    {
      event: "PURCHASE_APPROVED",
      data: {
        transaction: "V005",
        approved_at: "2026-11-23T14:02:11-03:00",
        product: { offer_name: "Oferta Janeiro" },
        buyer: { name: "Elisa Rocha", email: "elisa.rocha@exemplo.com" },
      },
    },
  ],
  ...[
    ["V010", "Júlia Ramos", "28/11/2026 10:15"],
    ["V002", "Bruno Lima", "14/12/2026 09:40"],
  ].map(([id, nome, data_evento]) => [
    "B",
    {
      tipo: "reembolso",
      id_venda: id,
      data_evento,
      oferta: aluno(id).oferta,
      cliente: { nome, email: aluno(id).email },
    },
  ]),
];
pages.tech = () =>
  card(
    form(
      "webhook",
      sel(
        "example",
        t("Aviso de pagamento", "Payment webhook"),
        exemplos.map(([p, w], i) => [
          i,
          p +
            " · " +
            ["Nina", "Elisa", "Júlia", "Bruno"][i] +
            " · " +
            (i < 2 ? t("Compra", "Sale") : t("Reembolso", "Refund")),
        ]),
        0,
      ) + `<textarea name="json" rows="13">${esc(JSON.stringify(exemplos[0][1], null, 2))}</textarea>`,
      t("Simular aviso", "Simulate webhook"),
    ) +
      `<div id="response"></div>${table(
        [t("Plataforma", "Platform"), "ID", t("Evento", "Event"), t("Resultado", "Result")],
        db.eventos.map(({ a, r }) => [esc(a.plataforma), esc(a.id), data(a.compra), tr(erros[r])]),
      )}`,
  );
changes.example = (i) => ($("[name=json]").value = JSON.stringify(exemplos[i][1], null, 2));
forms.webhook = (v) => {
  let a;
  try {
    a = lerEvento(exemplos[v.example][0], JSON.parse(v.json));
  } catch {
    return toast(t("Confira o formato do aviso.", "Check webhook format."));
  }
  const r = evento(db, { ...a, cpf: cpfLivre(db) });
  db.eventos.unshift({ a, r });
  log(a.id, erros[r], 4);
  done();
  $("#response").innerHTML = `<h3>${tr(erros[r])}</h3><pre>${esc(JSON.stringify(a, null, 2))}</pre>`;
};
