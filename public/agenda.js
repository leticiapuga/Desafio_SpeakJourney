import { hoje, dia, dias, acesso, ativos } from "./dados.js";
export const livre = (a) => acesso(a) && a.progresso >= 80 && !a.pedido && !a.resultado && a.nivel !== "Peak";
export function entrada(a, nivel) {
  if (!acesso(a) || a.auto || a.avaliado || a.pedido) return;
  a.auto = nivel;
  a.nivel = "Base";
  if (nivel !== "Base") {
    a.rapido = true;
    a.pedido = hoje;
  }
}
const prioridade = (a) => (a.rapido ? 0 : a.progresso >= 80 ? 1 : 2);
export const fila = (d) =>
  d.alunos
    .filter((a) => acesso(a) && a.pedido)
    .sort((a, b) => prioridade(a) - prioridade(b) || a.pedido.localeCompare(b.pedido));
const vagas = (d, p, i) => Math.floor((p.horas[i] * 60) / d.duracao);
export const capacidade = (d) =>
  d.prof.reduce((n, p) => n + p.horas.reduce((sum, _, i) => sum + vagas(d, p, i), 0), 0);
export function agenda(d, extra, incluirLivre = false) {
  const lista = fila(
    extra ? { alunos: [...d.alunos.filter((a) => a.id !== extra.id), { ...extra, pedido: hoje }] } : d,
  );
  // O último lugar simula a próxima vaga comum sem deslocar ninguém da fila.
  if (incluirLivre) lista.push({ rapido: false });
  const slots = [],
    ocupados = new Set((d.concluidas || []).map((x) => x.chave));
  if (!capacidade(d)) return [];
  // Intercala professores a cada horário. No pico, o primeiro horário do dia é reservado.
  for (let i = 0; lista.length && i < 366; i++) {
    const data = dia(i),
      semana = new Date(data).getUTCDay();
    const quant = d.prof.map((p) => vagas(d, p, semana));
    for (let j = 0; j < Math.max(...quant); j++) {
      for (const [prof, q] of quant.entries()) {
        const chave = [data, prof, j].join("/");
        if (j >= q || ocupados.has(chave) || !lista.length) continue;
        if (d.pico && j === 0 && !lista[0].rapido && q > 1) continue;
        const min = 540 + j * d.duracao;
        slots.push({
          a: lista.shift(),
          prof,
          data,
          chave,
          hora: String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"),
        });
      }
    }
  }
  return slots;
}
export function campanha(d) {
  const grupo = d.alunos.filter(
    (a) => ativos(a) && !a.avaliado && !a.pedido && !a.resultado && !a.auto && !a.convite,
  );
  const reserva = d.pico
    ? d.prof.reduce((n, p) => n + p.horas.filter((h) => h * 60 >= 2 * d.duracao).length, 0)
    : 0;
  const limite = Math.max(
    0,
    capacidade(d) -
      reserva -
      fila(d).length -
      (d.concluidas || []).length -
      d.alunos.filter((a) => a.convite && !a.auto).length,
  );
  return { grupo, lote: grupo.slice(0, limite) };
}
export const horario = { Base: "18:00", Flow: "19:00", Peak: "20:00" };
export const podeEntrar = (a, n) => acesso(a) && a.nivel === n;
export const lembretes = (a) =>
  [7, 14, 21].map((n) => ({ n, enviado: dias(a.compra) >= n && !a.aulas && ativos(a) }));

export function proximaVaga(d) {
  const slots = agenda(d, null, true);
  return slots[fila(d).length] ?? null;
}
export function engajamento(d) {
  const lista = d.alunos
    .filter((a) => ativos(a) && !a.aulas && dias(a.compra) >= 7)
    .sort((a, b) => a.compra.localeCompare(b.compra));
  return {
    novos: lista.filter((a) => dias(a.compra) <= 30),
    antigos: lista.filter((a) => dias(a.compra) > 30),
  };
}
