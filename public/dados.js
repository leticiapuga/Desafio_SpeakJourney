export const hoje = "2026-12-15",
  niveis = ["Base", "Flow", "Peak"];
export const dias = (a, b = hoje) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const dia = (offset = 0) => new Date(Date.parse(hoje) + 86400000 * offset).toISOString().slice(0, 10);
export function validade(inicio, meses) {
  const d = new Date(inicio),
    original = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + Number(meses), 1);
  const fim = new Date(d);
  fim.setUTCMonth(fim.getUTCMonth() + 1, 0);
  d.setUTCDate(Math.min(original, fim.getUTCDate()));
  return d.toISOString().slice(0, 10);
}
export const normal = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .trim();
export const nums = (s) => String(s).replace(/\D/g, "");
export const mascara = (s) =>
  nums(s)
    .slice(0, 11)
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/\.(\d{3})(\d)/, ".$1.$2")
    .replace(/\.(\d{3})(\d{2})$/, ".$1-$2");
export function gerarCPF(n) {
  let c = String(n).padStart(9, "0");
  for (let k = 0; k < 2; k++) {
    const resto = [...c].reduce((s, d, i) => s + d * (c.length + 1 - i), 0) % 11;
    c += resto < 2 ? 0 : 11 - resto;
  }
  return mascara(c);
}
export const valido = (c) =>
  /^\d{11}$/.test(nums(c)) && !/^(\d)\1+$/.test(nums(c)) && nums(gerarCPF(nums(c).slice(0, 9))) === nums(c);
export const risco = (a) => !a.aulas || (a.progresso < 20 && (!a.ultimo || dias(a.ultimo) > 14));
export function status(a) {
  if (a.reembolso) return "refund";
  if (a.removido) return "removed";
  if (!a.oferta) return "unknown";
  if (a.pendente) return "pending";
  const faltam = dias(hoje, a.fim);
  return faltam < 0 ? "expired" : faltam <= 7 ? "soon" : "active";
}
export const acesso = (a) => ["active", "soon", "expired"].includes(status(a));
export const ativos = (a) => ["active", "soon"].includes(status(a));
export function seed(base) {
  const ofertas = [
    ["Programa Anual", 149700, 1],
    ["Programa Anual 12x", 149700, 12],
    ["Oferta de Natal", 119700, 12, "2026-12-01", "2027-01-05", true],
    ["Oferta de Carnaval", 129700, 1, "2027-02-01", "2027-02-20"],
    ["Black Friday", 99700, 1, "2026-11-20", "2026-11-30"],
  ].map(([nome, valor, n, inicio = "", fim = "", ambos = false], i) => ({
    id: i + 1,
    nome,
    valor,
    n,
    inicio,
    fim,
    ambos,
    meses: 12,
    ativa: true,
  }));
  const extras = [
    ["Marcos Vieira", "", 0, 0],
    ["Luana Reis", "2025-12-16", 1, 1],
    ["Caio Luz", "2025-12-19", 2, 2],
    ["Bia Alves", "2025-12-22", 1, 0],
    ["Tom Nunes", "2025-11-02", 2, 1],
    ["Isa Melo", "2026-12-14", 3, 0],
    ["Rui Dias", "2026-11-21", 5, 0],
    ["Mila Vaz", "2026-12-05", 3, 2],
    ["Noa Cruz", "2026-11-26", 5, 0],
  ];
  const alunos = base.vendas.map((v) => ({
    id: v.id_venda,
    nome: v.nome,
    email: v.email_compra,
    oferta: v.oferta,
    compra: v.data,
    plataforma: v.plataforma,
    reembolso: v.status === "reembolsada" ? v.data_reembolso || "2026-11-27" : "",
  }));
  extras.forEach(([nome, compra, id, l], i) =>
    alunos.push({
      id: "E" + i,
      nome,
      email: normal(nome).replace(" ", ".") + "@exemplo.com",
      oferta: ofertas[id - 1]?.nome || "",
      compra,
      nivel: niveis[l],
      plataforma: "C",
    }),
  );
  alunos.forEach((a, i) => {
    const m = base.membros.find((m) => m.email === a.email),
      fila = base.fila_nivel.find((f) => f.email === a.email);
    Object.assign(a, {
      cpf: a.id === "V004" ? "" : gerarCPF(641205831 + i * 9153),
      nivel: a.nivel || niveis[["Básico", "Intermediário", "Avançado"].indexOf(m?.nivel)] || "Base",
      progresso: [48, 92, 32, 0, 0, 0, 41, 0, 61, 19, 85, 98, 0, 72, 89, 15, 80, 5, 88, 29, 8][i],
      aulas: [3, 4, 1, 0, 0, 0, 2, 0, 4, 0, 5, 2, 0, 2, 4, 0, 1, 0, 3, 2, 0][i],
      ultimo: m ? m.ultimo_acesso : i === 6 ? "2026-11-30" : i > 12 ? dia(i === 20 ? -18 : -1) : null,
      fim: a.compra ? validade(a.compra, 12) : "",
      pendente: a.oferta === "Oferta Janeiro",
      outro: i === 6 ? "gabi.costa.trabalho@exemplo.com" : "",
      pedido: fila?.pediu_em && fila.status === "aguardando" ? fila.pediu_em : i === 17 ? dia(-1) : "",
      rapido: i === 17,
      avaliado: i === 10 || ["Flow", "Peak"].includes(a.nivel) || m?.nivel === "Avançado",
      auto: i === 17 ? "Flow" : fila?.pediu_em ? "Base" : "",
      mensagens: [],
    });
  });
  // Registra também as vendas anteriores para a ficha contar a história de cada acesso.
  const log = alunos
    .filter((a) => a.reembolso || a.pendente)
    .map((a) => ({
      id: a.id,
      quando: a.reembolso || a.compra,
      por: 4,
      msg: a.reembolso
        ? ["Acesso removido por reembolso", "Access removed after refund"]
        : ["Venda recebida sem oferta cadastrada", "Sale received without an offer"],
    }));
  for (const a of alunos) {
    if (a.compra && !a.pendente)
      log.push({
        id: a.id,
        quando: a.compra,
        por: 4,
        msg: ["Compra aprovada · " + a.oferta, "Purchase approved · " + a.oferta],
      });
  }
  log.sort((a, b) => b.quando.localeCompare(a.quando));
  return {
    alunos,
    ofertas,
    log,
    faq: {},
    tickets: [],
    duracao: 20,
    pico: false,
    prof: [
      { nome: "Iara Rocha", horas: [0, 2, 2, 2, 2, 2, 0] },
      { nome: "Davi Torres", horas: [0, 2, 2, 2, 2, 2, 0] },
    ],
    eventos: [],
  };
}
