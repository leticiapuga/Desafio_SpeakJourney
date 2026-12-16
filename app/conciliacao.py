"""Cruza vendas x ofertas x comunidade e devolve a lista de exceções. Só lê, nunca altera."""

from __future__ import annotations

from app.base import (
    HOJE,
    achar_membro,
    achar_oferta,
    data_br,
    membro_parecido,
    nome_do_aluno,
    tem_direito,
    vencimento,
    venda_vencida,
    vendas_do_email,
)
from app.modelos import Acao, AlunoAfetado, Estado, Excecao, Membro, Metricas, Venda

DIAS_PARA_ALERTA_DE_ENGAJAMENTO = 7

# Resolvidos sem clique: {tipo: ação}. São fatos confirmados pelos dados da venda e fáceis de desfazer.
ACOES_AUTOMATICAS = {
    "pago_sem_acesso": "liberar",
    "reembolsado_com_acesso": "remover",
    "contrato_vencido": "remover",
}

ORDEM = [
    "oferta_nao_cadastrada",
    "pago_sem_acesso",
    "email_diferente",
    "reembolsado_com_acesso",
    "contrato_vencido",
    "renovacao",
    "membro_sem_venda",
    "nunca_acessou",
]


def _aluno(estado: Estado, venda: Venda) -> AlunoAfetado:
    return AlunoAfetado(
        nome=nome_do_aluno(estado, venda.email_compra), email=venda.email_compra, id_venda=venda.id_venda
    )


def _tem_acesso(estado: Estado, venda: Venda) -> bool:
    """Está no grupo certo? (Sem oferta cadastrada não há grupo certo, então vale qualquer um.)"""
    membro = achar_membro(estado, venda.email_acesso)
    if membro is None:
        return False
    oferta = achar_oferta(estado, venda.oferta)
    return oferta.grupo in membro.grupos if oferta else bool(membro.grupos)


def _ofertas_nao_cadastradas(estado: Estado) -> list[Excecao]:
    grupos = sorted({grupo for membro in estado.membros for grupo in membro.grupos if grupo})
    sugerido = "Alunos" if "Alunos" in grupos else next(iter(grupos), "")
    por_oferta: dict[str, list[Venda]] = {}
    for v in estado.vendas:
        if v.status == "aprovada" and achar_oferta(estado, v.oferta) is None:
            por_oferta.setdefault(v.oferta, []).append(v)
    excecoes = []
    for oferta, vendas in por_oferta.items():
        sem_acesso = sum(not _tem_acesso(estado, v) for v in vendas)
        excecoes.append(
            Excecao(
                id=f"oferta_nao_cadastrada:{oferta}",
                tipo="oferta_nao_cadastrada",
                titulo=f"“{oferta}” não está na planilha de ofertas",
                alunos=[_aluno(estado, v) for v in vendas],
                explicacao=(
                    f"Vendas aprovadas com essa oferta: {len(vendas)}. Como ela não foi cadastrada, o sistema não sabe "
                    f"em qual grupo colocar cada aluno. Pagaram e estão sem acesso: {sem_acesso}."
                ),
                sugestao="Cadastrar a oferta e liberar todos de uma vez.",
                confianca="média",
                requer_confirmacao=True,
                acoes=[Acao(id="cadastrar_oferta", rotulo="Cadastrar e liberar acessos", principal=True)],
                dados={"oferta": oferta, "grupo": sugerido, "grupos": grupos, "duracao_meses": 12},
            )
        )
    return excecoes


def _renovacao(estado: Estado, v: Venda, aluno: AlunoAfetado) -> Excecao | None:
    """Contrato vencido e já sem acesso: é oportunidade de venda. Some se o aluno comprar de novo."""
    vendas = vendas_do_email(estado, v.email_acesso)
    if tem_direito(estado, v.email_acesso) or v is not max(vendas, key=lambda x: x.data):
        return None
    return Excecao(
        id=f"renovacao:{v.id_venda}",
        tipo="renovacao",
        titulo="Contrato vencido: oferecer renovação",
        alunos=[aluno],
        explicacao=f"O contrato da venda {v.id_venda} ({v.oferta}) venceu em {data_br(vencimento(estado, v))}. O acesso já foi encerrado.",
        sugestao="Entrar em contato e oferecer a renovação.",
        confianca="alta",
        requer_confirmacao=True,
        acoes=[Acao(id="oferecer_renovacao", rotulo="Oferecer renovação", principal=True)],
    )


def _da_venda(estado: Estado, v: Venda) -> Excecao | None:
    aluno = _aluno(estado, v)

    if v.status == "reembolsada":
        membro = achar_membro(estado, v.email_acesso)
        if membro and membro.grupos and not tem_direito(estado, membro.email):
            quando = f" em {data_br(v.data_reembolso)}" if v.data_reembolso else ""
            return Excecao(
                id=f"reembolsado_com_acesso:{v.id_venda}",
                tipo="reembolsado_com_acesso",
                titulo="Reembolsado, mas ainda no grupo",
                alunos=[aluno],
                explicacao=f"A venda {v.id_venda} foi reembolsada{quando}, e {aluno.nome} continua no grupo {', '.join(membro.grupos)}.",
                sugestao="Remover do grupo.",
                confianca="alta",
                requer_confirmacao=False,
                acoes=[Acao(id="remover", rotulo="Remover do grupo", principal=True)],
            )
        return None

    oferta = achar_oferta(estado, v.oferta)
    if oferta is None:
        return None  # tratada em _ofertas_nao_cadastradas

    if venda_vencida(estado, v):
        membro = achar_membro(estado, v.email_acesso)
        if membro and membro.grupos and not tem_direito(estado, membro.email):
            fim = vencimento(estado, v)
            return Excecao(
                id=f"contrato_vencido:{v.id_venda}",
                tipo="contrato_vencido",
                titulo="Contrato vencido, ainda no grupo",
                alunos=[aluno],
                explicacao=(
                    f"Comprou em {data_br(v.data)} com {oferta.duracao_meses} meses de acesso. "
                    f"Venceu em {data_br(fim)}, há {(HOJE - fim).days} dias."
                ),
                sugestao="Remover do grupo.",
                confianca="alta",
                requer_confirmacao=False,
                acoes=[Acao(id="remover", rotulo="Remover do grupo", principal=True)],
            )
        return _renovacao(estado, v, aluno)

    if _tem_acesso(estado, v):
        return None

    parecido = None if achar_membro(estado, v.email_acesso) else membro_parecido(estado, v)
    if parecido:
        return Excecao(
            id=f"email_diferente:{v.id_venda}",
            tipo="email_diferente",
            titulo="Comprou com um e-mail e entrou com outro",
            alunos=[aluno],
            explicacao=(
                f"A venda {v.id_venda} está em {v.email_compra}. Na comunidade existe "
                f"{parecido.email}, sem nenhuma venda. Parece ser a mesma pessoa."
            ),
            sugestao="Confirmar com o aluno e vincular os dois e-mails.",
            confianca="média",
            requer_confirmacao=True,
            acoes=[
                Acao(id="vincular", rotulo="É a mesma pessoa: vincular", principal=True),
                Acao(id="recusar_vinculo", rotulo="Não é a mesma pessoa"),
            ],
            dados={"email_comunidade": parecido.email},
        )

    return Excecao(
        id=f"pago_sem_acesso:{v.id_venda}",
        tipo="pago_sem_acesso",
        titulo="Pagou e está sem acesso",
        alunos=[aluno],
        explicacao=f"A venda {v.id_venda} está aprovada e a oferta está cadastrada, mas {v.email_acesso} não está no grupo {oferta.grupo}.",
        sugestao=f"Liberar o grupo {oferta.grupo}.",
        confianca="alta",
        requer_confirmacao=False,
        acoes=[Acao(id="liberar", rotulo="Liberar acesso", principal=True)],
    )


def _do_membro(estado: Estado, m: Membro, emails_parecidos: set[str]) -> Excecao | None:
    if not m.grupos:
        return None
    vendas = vendas_do_email(estado, m.email)
    aluno = AlunoAfetado(
        nome=nome_do_aluno(estado, m.email), email=m.email, id_venda=vendas[0].id_venda if vendas else None
    )

    if not vendas:
        if m.email in emails_parecidos:
            return None  # já aparece como "e-mail diferente"
        acesso = f"Último acesso em {data_br(m.ultimo_acesso)}." if m.ultimo_acesso else "Nunca acessou."
        return Excecao(
            id=f"membro_sem_venda:{m.email}",
            tipo="membro_sem_venda",
            titulo="Está na comunidade sem nenhuma venda",
            alunos=[aluno],
            explicacao=f"Não há venda ligada a {m.email}. {acesso}",
            sugestao="Investigar: pode ser bolsista, equipe, compra com outro e-mail ou acesso indevido.",
            confianca="baixa",
            requer_confirmacao=True,
            acoes=[
                Acao(id="investigar", rotulo="Abrir investigação", principal=True),
                Acao(id="acesso_legitimo", rotulo="Acesso correto, manter"),
                Acao(id="remover", rotulo="Remover do grupo"),
            ],
        )

    if m.ultimo_acesso is None and tem_direito(estado, m.email):
        entrada = m.entrou_em or min(v.data for v in vendas)
        dias = (HOJE - entrada).days
        if dias >= DIAS_PARA_ALERTA_DE_ENGAJAMENTO:
            return Excecao(
                id=f"nunca_acessou:{m.email}",
                tipo="nunca_acessou",
                titulo="Tem acesso, mas nunca entrou",
                alunos=[aluno],
                explicacao=f"Está com acesso há {dias} dias e nunca entrou na comunidade. Há risco de não renovar.",
                sugestao="Enviar mensagem de boas-vindas com o passo a passo.",
                confianca="alta",
                requer_confirmacao=True,
                acoes=[Acao(id="boas_vindas", rotulo="Enviar boas-vindas (simulado)", principal=True)],
            )
    return None


def conciliar(estado: Estado) -> list[Excecao]:
    das_vendas = [e for v in estado.vendas if (e := _da_venda(estado, v))]
    parecidos = {e.dados["email_comunidade"] for e in das_vendas if e.tipo == "email_diferente"}
    dos_membros = [e for m in estado.membros if (e := _do_membro(estado, m, parecidos))]
    todas = _ofertas_nao_cadastradas(estado) + das_vendas + dos_membros
    abertas = [e for e in todas if e.id not in estado.excecoes_tratadas]
    return sorted(abertas, key=lambda e: ORDEM.index(e.tipo))


def calcular_metricas(estado: Estado, excecoes: list[Excecao]) -> Metricas:
    """Os números do topo. Casos são contados como a tela mostra: um por cartão."""
    ids = {e.id for e in excecoes}
    # Um chamado preso a uma exceção que já está na lista é o mesmo caso: conta uma vez só.
    chamados = sum(c.status == "aberto" and c.excecao_id not in ids for c in estado.chamados)
    return Metricas(
        precisam_da_equipe=sum(e.requer_confirmacao for e in excecoes) + chamados,
        resolvidos_automaticamente=sum(r.resolveu_sozinho for r in estado.log),
        atendidos_pelo_assistente=estado.conversas_total,
        sem_precisar_da_equipe=estado.conversas_sem_equipe,
    )
