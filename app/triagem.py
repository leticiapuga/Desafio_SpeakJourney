"""Identifica o assunto da mensagem antes de consultar dados do aluno."""

import json
import os
import re
from pathlib import Path
from urllib.request import Request, urlopen

from app.base import sem_acento

ASSUNTOS = ("financeiro", "precos", "humano", "outros")


GUIA = json.loads(Path(__file__).with_name("guia.json").read_text(encoding="utf-8"))

# A primeira regra que combinar vence. Uma dificuldade para entrar na aula
# do próprio nível, por exemplo, precisa de suporte antes de uma avaliação.
PRIORIDADES: list[tuple[str, str]] = [
    (
        "sem_acesso",
        r"\b(nao|n) (to|estou|tava) conseguindo (entrar|acessar)\b(?! na aula)|\bnao (chegou|recebi) (o |meu )?convite\b",
    ),
    ("grupo_errado", r"\b(grupo|turma|comunidade) errad[oa]\b"),
    ("aula_ao_vivo", r"\bnao (consigo|consegui|estou conseguindo|to conseguindo) .{0,30}aula do meu nivel\b"),
    (
        "meu_nivel",
        r"\bmeu nivel\b|\bavaliacao\b|\bnivelamento\b|\b(qual|que) (o )?nivel\b|\bteste de ingles\b",
    ),
    # "aula" sozinha não basta: "não consigo acessar as aulas" fala das gravadas, e é falta de acesso.
    (
        "aula_ao_vivo",
        r"\bao vivo\b|\baulas? de conversacao\b|\bagenda\b|\bhorarios? d[ae]s? aulas?\b|\blinks? d[ae]s? aulas?\b"
        r"|\bcancel\w+ (a|as|minha) aulas?\b|\baulas? (foi|foram) cancelad|\bproximas? aulas?\b|\bque horas\b.{0,20}\baula\b",
    ),
    # Qualquer sinal de acesso vence pagamento: "paguei no pix e não consigo entrar".
    (
        "sem_acesso",
        r"\bentrar\b(?! em contato)|\bacess(o|os|a|ar|ei|ando)\b|\b(links?|login|logar|senha|convite)\b"
        r"|\b(nao|n) (consigo|consegui|to conseguindo|estou conseguindo)\b"
        r"|\b(nao|n) (abre|abriu|ta abrindo|esta abrindo)\b|\b(nao|n) (recebi|chegou) nada\b",
    ),
    ("grupo_errado", r"\b(grupo|turma|comunidade) trocad|\b(outro|mudar de|trocar de) grupo\b"),
    # Só boleto, parcela, reembolso/cancelamento e cobrança.
    (
        "financeiro",
        r"\b(reembols\w*|estorn\w*|dinheiro de volta|cancel\w*)|\b(boletos?|parcel\w*|faturas?|cobranca\w*|cobrad\w*|cobraram|cobrou)\b",
    ),
    ("humano", r"\b(atendente|humano|pessoa de verdade|falar com (alguem|uma pessoa))\b"),
    ("precos", r"\b(precos?|quanto custa|qual o valor|valor do curso)\b"),
    # Sinais mais fracos, só quando nada acima apareceu.
    (
        "sem_acesso",
        r"\b(comprei|paguei|assinei|fiz a compra|liberar|liberem|liberado|bloquead\w+)\b|\b(nao|n) (recebi|chegou)\b",
    ),
    ("meu_nivel", r"\bnivel\b|\b(sou|estou no) (basico|intermediario|avancado)\b"),
    ("agradecimento", r"\b(obrigad\w+|valeu|brigad\w+|agradeco)\b|^(ok|certo|beleza|perfeito)\b"),
    ("saudacao", r"^(oi+|ola|bom dia|boa tarde|boa noite|e ai|opa|hey|hello)\b"),
]

NOMES_INTENCAO = {
    "sem_acesso": "Comprou e está sem acesso",
    "grupo_errado": "Está no grupo errado",
    "meu_nivel": "Quer saber o nível",
    "aula_ao_vivo": "Dúvida de aula ao vivo",
    "financeiro": "Assunto financeiro",
    "precos": "Quer saber o preço",
    "humano": "Quer falar com uma pessoa",
    "saudacao": "Cumprimento",
    "agradecimento": "Agradecimento",
    "outros": "Não identificada",
}


def detectar_intencao(mensagem: str) -> str:
    texto = sem_acento(mensagem).strip()
    return next((intencao for intencao, padrao in PRIORIDADES if re.search(padrao, texto)), "outros")


def consultar_guia(texto: str) -> dict | None:
    # Uma dúvida geral pode virar um pedido pessoal na mesma mensagem.
    if re.search(r"nao consigo|nao consegui|paguei|comprei|reembolso|atendente|erro|sem acesso", texto):
        return None
    return next((artigo for artigo in GUIA if any(frase in texto for frase in artigo["busca"])), None)


def sugerir_assunto(texto: str) -> str | None:
    modelo = os.getenv("OLLAMA_MODEL")
    if not modelo or not texto:
        return None
    dados = {
        "model": modelo,
        "stream": False,
        "system": "Classifique a mensagem de um aluno de inglês. Em caso de dúvida use outros.",
        "prompt": texto,
        "format": {
            "type": "object",
            "properties": {"assunto": {"type": "string", "enum": ASSUNTOS}},
            "required": ["assunto"],
        },
    }
    req = Request(
        "http://127.0.0.1:11434/api/generate",
        data=json.dumps(dados).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(req, timeout=3) as resposta:
            assunto = json.loads(json.load(resposta)["response"])["assunto"]
        return assunto if assunto in ASSUNTOS else None
    except (OSError, ValueError, TypeError, KeyError):
        return None
