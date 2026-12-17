import { normal } from "./dados.js";
import { agenda, horario } from "./agenda.js";
export const temas = [
  [
    "Acesso e login",
    "Access and sign-in",
    /acess|entrar|entro|login|logar|senha|cpf|e-?mail|sign in|password|access/,
    "Tente entrar com o CPF da compra e a mesma senha do e-mail. Se ainda não conseguir, escreva “atendente” aqui que eu chamo alguém para ajudar.",
    "Try your purchase CPF and the same password you use with your email. Type “agent” here if you still need help.",
  ],
  [
    "Aulas ao vivo",
    "Live classes",
    /link|ao vivo|aula|horario|live|class|lesson/,
    "A aula de hoje é com a sua turma. Abra o calendário e escolha o encontro de hoje.",
    "Today’s class is with your group. Open the calendar and select today’s meeting.",
  ],
  [
    "Níveis e avaliação",
    "Levels and assessment",
    /nivel|avaliacao|mudar de turma|level|assessment|subir|turma|grupo/,
    "Com 80% do curso, você pode solicitar uma avaliação oral. Depois da conversa com o professor, a equipe confirma seu grupo.",
    "At 80% progress, you can request an oral assessment. The team confirms your group after you meet the teacher.",
  ],
  [
    "Pagamentos",
    "Payments",
    /bolet|parcela|pag|financeir|cartao|cobr|pix|fatura|debit|invoice|bill|instal|payment|credit card/,
    "Os dados do pagamento ficam no comprovante da compra. Para proteger seus dados, só a equipe pode conferir parcelas ou emitir uma segunda via.",
    "Payment details are on your receipt. For your privacy, only staff can check installments or issue another copy.",
  ],
  [
    "Cancelamento",
    "Cancellation",
    /cancel|reembols|estorno|devol|desisti|refund|money back/,
    "Entendo. A equipe vai conferir a compra e te orientar sobre o pedido, sem alterar seu acesso agora.",
    "I understand. Our team will check your purchase and explain the process. Your access stays unchanged for now.",
  ],
  [
    "Conteúdo e método",
    "Content and method",
    /conteudo|metod|estud|material|aprender|curso|lesson plan|study|learn|content|course/,
    "Comece com uma lição curta do seu grupo. Anote duas frases que gostaria de usar e experimente na próxima aula ao vivo.",
    "Start with a short lesson in your group. Write down two phrases and try them in your next live class.",
  ],
];
export const motivos = {
  3: ["Financeiro", "Billing"],
  4: ["Reembolso ou cancelamento", "Refund or cancellation"],
  6: ["Pedido do aluno", "Student request"],
  7: ["Fora da base", "Unanswered question"],
};
export const resposta = (d, i) => d.faq[i] || temas[i].slice(3);
export function assunto(text) {
  const q = normal(text);
  for (const i of [4, 3]) if (temas[i][2].test(q)) return i;
  if (/atendent|pessoa|human|equipe|suporte|agent|person|staff|someone/.test(q)) return 6;
  for (const i of [2, 1, 0, 5]) if (temas[i][2].test(q)) return i;
  return 7;
}
const repasse = [
  "Vou passar sua conversa para a nossa equipe, com tudo o que você me contou. Você não vai precisar repetir nada.",
  "I’ll share our conversation with the team so you won’t have to repeat anything.",
];
export function sugerir(a, i) {
  const nome = a.nome.split(" ")[0];
  return ["Oi, " + nome + "! Sou a Célia, da equipe. ", "Hi " + nome + "! I’m Célia from the team. "].map(
    (s, j) =>
      s +
      {
        3: [
          "Vou conferir a parcela com você. Pode confirmar o mês de vencimento? Não precisa enviar dados do cartão.",
          "I’ll check the installment. Can you confirm the due month? Please keep card details private.",
        ],
        4: [
          "Recebi seu pedido. Posso confirmar se é sobre a compra de " + a.oferta + "?",
          "I received your request. Is this about your purchase of " + a.oferta + "?",
        ],
        6: [
          "Já estou com a sua conversa. Como posso te ajudar por aqui?",
          "I have your conversation here. How can I help?",
        ],
        7: [
          "Vou verificar essa dúvida. Você pode me contar em qual situação isso aconteceu?",
          "I’ll look into this. Can you tell me when this happened?",
        ],
      }[i][j],
  );
}
export const aberto = (d, a) => d.tickets.find((c) => c.id === a.id && !c.closed);
export function receber(d, a, texto, minutos = 0) {
  a.mensagens.push({ texto });
  const atual = aberto(d, a);
  if (atual) {
    atual.ultima = texto;
    const novo = assunto(texto);
    if (novo === 4 || (novo === 3 && atual.i !== 4)) {
      atual.i = novo;
      atual.sugestao = sugerir(a, novo);
    }
    return atual;
  }
  const i = assunto(Array.isArray(texto) ? texto[0] : texto);
  const extra = ["", ""];
  if (i === 1) extra.fill(" · " + a.nivel + " · " + horario[a.nivel]);
  if (i === 2) {
    const s =
      a.nivel === "Peak" || a.resultado ? null : agenda(d, a.pedido ? null : a).find((x) => x.a.id === a.id);
    if (s) {
      const dt = new Date(s.data);
      extra[0] = " Horário: " + dt.toLocaleDateString("pt-BR", { timeZone: "UTC" }) + " · " + s.hora;
      extra[1] = " Slot: " + dt.toLocaleDateString("en", { timeZone: "UTC" }) + " · " + s.hora;
    }
  }
  if (temas[i]) {
    const texto = resposta(d, i).map((parte, j) => parte + extra[j]);
    a.mensagens.push({ por: "Lia", texto, link: i === 1 ? "live" : i === 2 ? "level" : "" });
  }
  if (!motivos[i]) return;
  a.mensagens.push({ por: "Lia", texto: repasse });
  const c = { id: a.id, i, inicio: Date.now() - minutos * 60000, texto, sugestao: sugerir(a, i) };
  d.tickets.push(c);
  return c;
}
export function enviar(d, c, texto) {
  if (!texto.trim() || c.closed) return false;
  d.alunos.find((a) => a.id === c.id).mensagens.push({ por: "Célia", texto });
  c.closed = true;
  return true;
}
export function metricas(d) {
  const lista = d.alunos.filter((a) => a.mensagens.length);
  const encaminhados = new Set(d.tickets.map((c) => c.id));
  const tempos = lista.map((a) => a.segundos ?? 1);
  return [
    lista.length,
    Math.round((100 * (lista.length - encaminhados.size)) / (lista.length || 1)) + "%",
    d.tickets.filter((c) => !c.closed).length,
    Math.round(tempos.reduce((a, b) => a + b, 0) / (lista.length || 1)) + " s",
  ];
}
export function exemplos(d) {
  if (d.iniciado) {
    // Separa os repasses da versão anterior sem apagar conversas já salvas.
    const antigo = ["Claro! " + repasse[0], "Of course! " + repasse[1]];
    for (const a of d.alunos) {
      a.mensagens = a.mensagens.flatMap((m) => {
        if (m.por !== "Lia" || !Array.isArray(m.texto) || !m.texto[0].endsWith(antigo[0])) return [m];
        const texto = m.texto.map((s, i) => s.slice(0, -antigo[i].length).trim());
        return [...(texto[0] ? [{ ...m, texto }] : []), { por: "Lia", texto: repasse }];
      });
    }
    return;
  }
  const lista = [
    ["V001", "Não consigo entrar", "I can’t sign in"],
    ["V002", "Qual o link da aula de hoje?", "What’s the link to today’s class?"],
    ["V011", "Quando posso mudar de nível?", "When can I move up a level?"],
    [
      "V009",
      "Preciso da segunda via do boleto da parcela 3 de 12.",
      "I need another invoice for installment 3 of 12.",
    ],
    ["E1", "Quero pedir reembolso.", "I’d like a refund."],
    ["E2", "Como funciona o método?", "How does the method work?"],
    ["E3", "Quero falar com uma pessoa.", "I want to talk to a person."],
  ];
  lista.forEach(([id, p, e], i) => {
    const a = d.alunos.find((a) => a.id === id);
    a.segundos = 2 + (i % 3);
    receber(d, a, [p, e], 17 - i * 2);
  });
  d.iniciado = true;
}
