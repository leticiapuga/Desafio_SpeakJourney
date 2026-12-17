import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { seed, hoje, dia, acesso, status, risco, ativos, valido } from "../public/dados.js";
import {
  cpfErro,
  cpfLivre,
  autenticar,
  vitrine,
  mudar,
  bloquearExclusao,
  parcela,
  evento,
  pendencias,
  cadastrar,
  lerEvento,
} from "../public/acesso.js";
import { receber, exemplos, enviar, metricas } from "../public/suporte.js";
import {
  entrada,
  agenda,
  proximaVaga,
  engajamento,
  fila,
  capacidade,
  campanha,
  podeEntrar,
  lembretes,
  livre,
} from "../public/agenda.js";
function dados() {
  return seed(JSON.parse(readFileSync(new URL("../app/seed.json", import.meta.url))));
}
test("CPF válido, inválido e repetido", () => {
  const d = dados(),
    cpfs = d.alunos.map((a) => a.cpf).filter(Boolean);
  assert.ok(cpfs.every(valido));
  assert.equal(new Set(cpfs).size, cpfs.length);
  assert.equal(cpfErro(d, cpfLivre(d)), undefined);
  for (const c of ["11111111111", "12345678910", "000", ""]) assert.equal(cpfErro(d, c), "invalid");
  assert.equal(cpfErro(d, cpfs[0].replace(/\D/g, "")), "duplicate");
});
test("Login do mesmo aluno por CPF e e-mail, cadastro antigo e senha incorreta", () => {
  const d = dados(),
    a = d.alunos[0],
    diego = d.alunos[3];
  for (const login of [a.email.toUpperCase(), a.cpf]) assert.equal(autenticar(d, login, "demo123"), a);
  assert.equal(autenticar(d, a.email, "senha"), null);
  assert.equal(autenticar(d, diego.email, "demo123").cpf, "");
});
test("Validade, autorização, exclusão e parcelas", () => {
  const d = dados(),
    o = d.ofertas[2];
  assert.deepEqual(
    vitrine(d).map((x) => x.id),
    [1, 2, 3],
  );
  assert.equal(parcela(149700, 12), 12475);
  assert.equal(parcela(o.valor, o.n), 9975);
  assert.equal(bloquearExclusao(d, o), "active");
  assert.ok(!mudar(o, false, ""));
  assert.ok(mudar(o, false, "admin123"));
  assert.equal(bloquearExclusao(d, o), "sales");
  assert.ok(!vitrine(d).includes(o));
  assert.ok(!mudar(o, true, "errada"));
  assert.ok(mudar(o, true, "admin123"));
  o.inicio = o.fim = hoje;
  assert.ok(vitrine(d).includes(o));
  d.ofertas.forEach((o) => (o.ativa = false));
  assert.equal(vitrine(d)[0].nome, "Programa Anual");
  assert.equal(bloquearExclusao(d, d.ofertas[3]), "");
});
test("Vendas sem cadastro aguardam a oferta, sem duplicar eventos", () => {
  const d = dados(),
    v = { id: "nova", nome: "Teste", email: "a@example.org", oferta: "Oferta Janeiro", compra: hoje };
  assert.equal(pendencias(d)[0][1].length, 3);
  assert.equal(evento(d, v), "pending");
  assert.equal(evento(d, v), "repeat");
  const list = cadastrar(d, { nome: v.oferta, meses: 12 });
  assert.equal(list.length, 4);
  assert.ok(list.every(acesso));
  assert.equal(pendencias(d).length, 0);
});
test("Relatórios, vencimentos e remoção automática na data do aviso", () => {
  const d = dados(),
    lista = (s) => d.alunos.filter((a) => status(a) === s);
  assert.equal(lista("soon").length, 3);
  assert.equal(lista("expired").length, 2);
  assert.ok(lista("expired").every(acesso));
  assert.equal(lista("refund").length, 2);
  assert.ok(!lista("refund").some(acesso));
  assert.equal(d.alunos[9].reembolso, "2026-11-28");
  const v = lerEvento("B", {
    tipo: "reembolso",
    id_venda: "V002",
    data_evento: "14/12/2026 09:40",
    cliente: { nome: "Bruno", email: "a@example.org" },
    oferta: "Programa Anual 12x",
  });
  assert.equal(evento(d, v), "refund");
  assert.equal(d.alunos[1].reembolso, "2026-12-14");
  assert.ok(!acesso(d.alunos[1]));
});
test("Risco por ausência de aulas ou progresso baixo e inatividade", () => {
  assert.ok(risco({ aulas: 0, progresso: 100 }));
  assert.ok(risco({ aulas: 1, progresso: 19, ultimo: dia(-15) }));
  assert.ok(!risco({ aulas: 1, progresso: 19, ultimo: dia(-14) }));
  assert.ok(!risco({ aulas: 1, progresso: 20, ultimo: dia(-20) }));
});
test("Lia usa o texto editado e reconhece variações", () => {
  const d = dados(),
    a = d.alunos[0];
  d.faq[0] = ["Nova resposta", "New answer"];
  receber(d, a, "NÃO CONSIGO ENTRAR");
  assert.deepEqual(a.mensagens.at(-1).texto, d.faq[0]);
  assert.equal(d.tickets.length, 0);
});
test("Encaminha pedidos, financeiro, cancelamento e assuntos desconhecidos", () => {
  for (const [q, i] of [
    ["falar com atendente", 6],
    ["pessoa", 6],
    ["atendente", 6],
    ["boleto", 3],
    ["minha parcela", 3],
    ["reembolso do curso", 4],
    ["cancelar", 4],
    ["xyz", 7],
  ]) {
    const d = dados();
    assert.equal(receber(d, d.alunos[0], q).i, i);
  }
});
test("Sugestão pronta, resposta humana fecha um chamado e atualiza a fila", () => {
  const d = dados();
  exemplos(d);
  const c = d.tickets[0];
  assert.equal(metricas(d)[2], 3);
  assert.ok(c.sugestao[0]);
  assert.ok(enviar(d, c, "Olá"));
  assert.ok(c.closed);
  assert.equal(metricas(d)[2], 2);
  assert.equal(d.alunos.find((a) => a.id === c.id).mensagens.at(-1).texto, "Olá");
});
test("Entrada direta no Base, via rápida para Flow e Peak, limite de 80%", () => {
  for (const n of ["Base", "Flow", "Peak"]) {
    const a = dados().alunos[3];
    entrada(a, n);
    assert.equal(a.nivel, "Base");
    assert.equal(!!a.rapido, n !== "Base");
  }
  const a = dados().alunos[3];
  a.progresso = 79;
  assert.ok(!livre(a));
  a.progresso = 80;
  assert.ok(livre(a));
});
test("Prioridade, revezamento, disponibilidade e campanha", () => {
  const d = dados();
  assert.deepEqual(
    fila(d).map((a) => a.id),
    ["E5", "V002", "V009", "V001"],
  );
  assert.deepEqual(
    agenda(d).map((x) => x.prof),
    [0, 1, 0, 1],
  );
  assert.equal(capacidade(d), 60);
  assert.ok(campanha(d).lote.length > 0);
  d.pico = true;
  assert.equal(agenda(d)[1].hora, "09:20");
  d.prof.forEach((p) => p.horas.fill(0));
  assert.equal(campanha(d).lote.length, 0);
  assert.deepEqual(agenda(d), []);
});
test("Aula exige o mesmo grupo e acesso", () => {
  const a = dados().alunos[0];
  assert.ok(podeEntrar(a, "Base"));
  assert.ok(!podeEntrar(a, "Flow"));
  a.removido = true;
  assert.ok(!podeEntrar(a, "Base"));
});
test("Lembretes nos dias 7, 14 e 21", () => {
  const a = dados().alunos[3];
  for (const n of [6, 7, 13, 14, 20, 21]) {
    a.compra = dia(-n);
    assert.deepEqual(
      lembretes(a)
        .filter((l) => l.enviado)
        .map((l) => l.n),
      [7, 14, 21].filter((i) => i <= n),
    );
  }
  a.aulas = 1;
  assert.ok(!lembretes(a).some((l) => l.enviado));
});

test("Primeira vaga respeita fila, ocupação, pico e indisponibilidade", () => {
  const d = dados();
  assert.equal(proximaVaga(d).hora, "09:40");
  const s = agenda(d)[0];
  d.concluidas = [{ chave: s.chave, id: s.a.id }];
  s.a.pedido = "";
  assert.equal(proximaVaga(d).hora, "09:40");
  d.pico = true;
  assert.equal(proximaVaga(d).hora, "09:40");
  d.prof.forEach((p) => p.horas.fill(0));
  assert.equal(proximaVaga(d), null);
  d.prof[0].horas[3] = 1;
  assert.equal(proximaVaga(d).data, dia(8));
});
test("Engajamento separa 7 a 30 dias e mais de 30, apenas ativos sem aula", () => {
  const modelo = dados().alunos[3];
  const alunos = [6, 7, 14, 21, 30, 31].map((n) => ({ ...modelo, id: n, compra: dia(-n) }));
  alunos.push({ ...modelo, aulas: 1 }, { ...modelo, reembolso: hoje });
  const { novos, antigos } = engajamento({ alunos });
  assert.deepEqual(
    novos.map((a) => a.id),
    [30, 21, 14, 7],
  );
  assert.deepEqual(
    antigos.map((a) => a.id),
    [31],
  );
  assert.equal(lembretes(novos[2]).find((x) => !x.enviado).n, 21);
});
test("Repasse da Lia vem em balão próprio, sem saudação ou resposta vazia", () => {
  for (const texto of ["quero um boleto", "quero reembolso", "atendente"]) {
    const d = dados(),
      a = d.alunos[0];
    receber(d, a, texto);
    assert.equal(a.mensagens.length, texto === "atendente" ? 2 : 3);
    const fim = a.mensagens.at(-1);
    assert.equal(fim.por, "Lia");
    assert.match(fim.texto[0], /^Vou passar/);
    assert.doesNotMatch(fim.texto[1], /Of course/);
  }
});
test("Repasse das conversas salvas é separado apenas uma vez", () => {
  const d = dados();
  exemplos(d);
  const a = d.alunos[8],
    fim = a.mensagens.pop();
  a.mensagens.at(-1).texto = ["Resposta. Claro! " + fim.texto[0], "Answer. Of course! " + fim.texto[1]];
  exemplos(d);
  exemplos(d);
  assert.equal(a.mensagens.length, 3);
  assert.deepEqual(a.mensagens[1].texto, ["Resposta.", "Answer."]);
});
