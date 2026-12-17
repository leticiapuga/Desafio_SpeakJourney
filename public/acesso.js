import { hoje, validade, mascara, valido, normal, gerarCPF } from "./dados.js";
export const situacao = (o) =>
  !o.ativa ? "inactive" : o.inicio > hoje ? "scheduled" : o.fim && o.fim < hoje ? "ended" : "active";
export const parcela = (v, n) => Math.round(v / n);
export const vendas = (d, o) => d.alunos.filter((a) => a.oferta === o.nome);
export function vitrine(d) {
  const op = d.ofertas.filter((o) => situacao(o) === "active");
  return op.length ? op : [{ id: 0, nome: "Programa Anual", valor: 149700, n: 1, meses: 12 }];
}
export const permitido = (senha) => senha === "admin123";
export function mudar(o, ativa, senha) {
  if (ativa !== o.ativa && !permitido(senha)) return false;
  o.ativa = ativa;
  return true;
}
export const bloquearExclusao = (d, o) => (o.ativa ? "active" : vendas(d, o).length ? "sales" : "");
export function pendencias(d) {
  const grupos = new Map();
  for (const a of d.alunos.filter((a) => a.pendente && !a.reembolso)) {
    if (!grupos.has(a.oferta)) grupos.set(a.oferta, []);
    grupos.get(a.oferta).push(a);
  }
  return [...grupos];
}
export function cadastrar(d, o) {
  d.ofertas.push(o);
  const liberar = vendas(d, o).filter((a) => a.pendente && !a.reembolso);
  for (const a of liberar) {
    a.pendente = false;
    a.fim = validade(a.compra, o.meses);
  }
  return liberar;
}
export function cpfErro(d, c) {
  if (!valido(c)) return "invalid";
  if (d.alunos.some((a) => a.cpf === mascara(c))) return "duplicate";
}
export const encontrar = (d, login) =>
  d.alunos.find((a) =>
    login.includes("@")
      ? [a.email, a.outro].some((e) => e && normal(e) === normal(login))
      : valido(login) && a.cpf === mascara(login),
  );
export const autenticar = (d, login, senha) => {
  const a = encontrar(d, login);
  return a && (a.senha || "demo123") === senha ? a : null;
};
export function evento(d, v) {
  const anterior = d.alunos.find((a) => a.id === v.id);
  if (v.reembolso) {
    if (!anterior) return "missing";
    if (anterior.reembolso) return "repeat";
    anterior.reembolso = v.reembolso;
    anterior.pedido = "";
    anterior.pendente = false;
    anterior.resultado = null;
    return "refund";
  }
  if (anterior) return "repeat";
  if (encontrar(d, v.email)) return "email";
  if (v.cpf && cpfErro(d, v.cpf)) return cpfErro(d, v.cpf);
  const o = d.ofertas.find((o) => normal(o.nome) === normal(v.oferta));
  d.alunos.push({
    nivel: "Base",
    progresso: 0,
    aulas: 0,
    ultimo: null,
    mensagens: [],
    ...v,
    oferta: o?.nome || v.oferta,
    pendente: !o && !v.padrao,
    fim: validade(v.compra, o?.meses || 12),
  });
  return o || v.padrao ? "ok" : "pending";
}
export function cpfLivre(d) {
  let n = 803456011;
  while (cpfErro(d, gerarCPF(n))) n++;
  return gerarCPF(n);
}
export function lerEvento(p, w) {
  let id, nome, email, oferta, quando, reembolso;
  if (p === "A") {
    const x = w.data;
    id = x.transaction;
    nome = x.buyer.name;
    email = x.buyer.email;
    oferta = x.product.offer_name;
    quando = x.refunded_at || x.approved_at;
    reembolso = w.event === "PURCHASE_REFUNDED";
    if (!reembolso && w.event !== "PURCHASE_APPROVED") throw Error();
  } else if (p === "B") {
    id = w.id_venda;
    nome = w.cliente.nome;
    email = w.cliente.email;
    oferta = w.oferta;
    quando = w.data_evento.split(" ")[0].split("/").reverse().join("-");
    reembolso = w.tipo === "reembolso";
    if (!reembolso && w.tipo !== "venda_aprovada") throw Error();
  } else {
    id = w.order_id;
    nome = w.customer_name;
    email = w.customer_email;
    oferta = w.item_name;
    quando = w.event_time;
    reembolso = w.status === "refunded";
    if (!reembolso && w.status !== "paid") throw Error();
  }
  if (
    !/^[a-z0-9_-]+$/i.test(String(id || "")) ||
    !nome?.trim() ||
    !email?.includes("@") ||
    !oferta?.trim() ||
    !Number.isFinite(Date.parse(quando))
  )
    throw Error();
  if (p === "B" && new Date(quando).toISOString().slice(0, 10) !== quando) throw Error();
  const data =
    p === "B" ? quando : new Date(quando).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return {
    id: String(id),
    nome: nome.trim(),
    email: email.trim().toLowerCase(),
    oferta: oferta.trim(),
    plataforma: p,
    compra: data,
    reembolso: reembolso ? data : "",
  };
}
