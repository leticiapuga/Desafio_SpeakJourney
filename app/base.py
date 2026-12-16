"""Funções pequenas compartilhadas por webhooks, conciliação e agente."""

from __future__ import annotations

import calendar
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from difflib import SequenceMatcher

from app.modelos import Estado, Membro, Oferta, Quem, RegistroLog, Venda

# Data fixa para a demonstração mostrar sempre os mesmos casos.
HOJE = date(2026, 12, 15)
BRASILIA = timezone(timedelta(hours=-3))


class ErroDeNegocio(Exception):
    """Erro com mensagem em português, pronta para mostrar na tela."""


def limpar_email(email: str) -> str:
    return email.strip().lower()


def limpar_telefone(telefone: str | None) -> str | None:
    """Só dígitos, com DDI 55."""
    digitos = re.sub(r"\D", "", telefone or "").lstrip("0")
    if not digitos:
        return None
    # DDD + número tem 10 ou 11 dígitos; acima disso o DDI já veio junto.
    return digitos if len(digitos) > 11 else "55" + digitos


def sem_acento(texto: str) -> str:
    decomposto = unicodedata.normalize("NFD", texto.lower())
    return "".join(c for c in decomposto if unicodedata.category(c) != "Mn")


def data_br(d: date) -> str:
    return d.strftime("%d/%m/%Y")


def somar_meses(d: date, meses: int) -> date:
    indice = d.month - 1 + meses
    ano, mes = d.year + indice // 12, indice % 12 + 1
    return date(ano, mes, min(d.day, calendar.monthrange(ano, mes)[1]))


def agora() -> str:
    """Dia fixo da demonstração com a hora real de Brasília."""
    return f"{data_br(HOJE)} {datetime.now(BRASILIA):%H:%M}"


# --- Consultas ao estado ---


def achar_oferta(estado: Estado, nome: str) -> Oferta | None:
    alvo = sem_acento(nome).strip()
    return next((o for o in estado.ofertas if sem_acento(o.oferta).strip() == alvo), None)


def achar_membro(estado: Estado, email: str) -> Membro | None:
    return next((m for m in estado.membros if m.email == email), None)


def vendas_do_email(estado: Estado, email: str) -> list[Venda]:
    return [v for v in estado.vendas if email in (v.email_compra, v.email_comunidade)]


def vencimento(estado: Estado, venda: Venda) -> date | None:
    oferta = achar_oferta(estado, venda.oferta)
    return somar_meses(venda.data, oferta.duracao_meses) if oferta else None


def venda_vencida(estado: Estado, venda: Venda) -> bool:
    fim = vencimento(estado, venda)
    return fim is not None and fim < HOJE


def tem_direito(estado: Estado, email: str) -> bool:
    """Existe ao menos uma venda aprovada e não vencida para este e-mail?"""
    return any(
        v.status == "aprovada" and not venda_vencida(estado, v) for v in vendas_do_email(estado, email)
    )


def nome_do_aluno(estado: Estado, email: str) -> str:
    for venda in vendas_do_email(estado, email):
        if venda.nome:
            return venda.nome
    return " ".join(p.capitalize() for p in re.split(r"[._\-+\d]+", email.split("@")[0]) if p)


def semelhanca_email(a: str, b: str) -> float:
    """0 a 1. Alta quando um e-mail é o outro com algo a mais (gabi.costa x gabi.costa.trabalho)."""
    local_a, local_b = a.split("@")[0], b.split("@")[0]
    if local_a == local_b:
        return 0.95
    partes_a = {p for p in re.split(r"[._\-+\d]+", local_a) if p}
    partes_b = {p for p in re.split(r"[._\-+\d]+", local_b) if p}
    if min(len(partes_a), len(partes_b)) >= 2 and (partes_a <= partes_b or partes_b <= partes_a):
        return 0.9
    proporcao = SequenceMatcher(None, local_a, local_b).ratio()
    return proporcao if proporcao >= 0.88 else 0.0


def membro_parecido(estado: Estado, venda: Venda) -> Membro | None:
    """Membro sem venda própria cujo e-mail lembra o da compra."""
    candidatos = [
        (semelhanca_email(venda.email_compra, m.email), m)
        for m in estado.membros
        if m.grupos
        and not vendas_do_email(estado, m.email)
        and f"{venda.id_venda}|{m.email}" not in estado.vinculos_recusados
    ]
    candidatos = [c for c in candidatos if c[0] > 0]
    return max(candidatos, key=lambda c: c[0])[1] if candidatos else None


# --- Alterações no estado (sempre com registro no log) ---


def registrar(
    estado: Estado,
    quem: Quem,
    acao: str,
    motivo: str,
    resolveu_sozinho: bool = False,
    *,
    venda_removida: str | None = None,
) -> None:
    estado.log.append(
        RegistroLog(
            id=len(estado.log) + 1,
            data_hora=agora(),
            quem=quem,
            acao=acao,
            motivo=motivo,
            venda_removida=venda_removida,
            resolveu_sozinho=resolveu_sozinho and quem != "atendente",
        )
    )


def liberar_acesso(estado: Estado, venda: Venda, quem: Quem, resolveu_sozinho: bool = True) -> None:
    oferta = achar_oferta(estado, venda.oferta)
    if venda.status != "aprovada" or oferta is None or venda_vencida(estado, venda):
        raise ErroDeNegocio(f"A venda {venda.id_venda} não dá direito a acesso agora.")
    membro = achar_membro(estado, venda.email_acesso)
    if membro is None:
        membro = Membro(email=venda.email_acesso, nivel="Básico")
        estado.membros.append(membro)
    if oferta.grupo not in membro.grupos:
        membro.grupos.append(oferta.grupo)
        membro.entrou_em = HOJE
    registrar(
        estado,
        quem,
        f"Liberou acesso de {membro.email} ao grupo {oferta.grupo}",
        f"venda {venda.id_venda} aprovada, {venda.oferta} cadastrada",
        resolveu_sozinho,
    )


def remover_acesso(
    estado: Estado,
    email: str,
    quem: Quem,
    motivo: str,
    resolveu_sozinho: bool = True,
    *,
    venda_id: str | None = None,
) -> None:
    membro = achar_membro(estado, email)
    if membro is None or not membro.grupos:
        raise ErroDeNegocio(f"{email} já não está em nenhum grupo.")
    grupos = ", ".join(membro.grupos)
    membro.grupos = []
    registrar(
        estado, quem, f"Removeu {email} do grupo {grupos}", motivo, resolveu_sozinho, venda_removida=venda_id
    )
