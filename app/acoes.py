"""Executa as ações das exceções e da fila humana. Sempre devolve um novo estado."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import ValidationError

from app.base import (
    ErroDeNegocio,
    achar_membro,
    achar_oferta,
    agora,
    liberar_acesso,
    membro_parecido,
    registrar,
    remover_acesso,
    venda_vencida,
    vendas_do_email,
)
from app.conciliacao import ACOES_AUTOMATICAS, conciliar
from app.modelos import Chamado, Estado, Excecao, Mensagem, Oferta, Pedido, Quem, Venda
from app.operacao import preco_do_cadastro

NAO_IDENTIFICADO = "Aluno não identificado"

# Pedidos que só fazem sentido para quem está no grupo.
NIVEL_ATRASADO, AULA_AO_VIVO = "Avaliação de nível atrasada", "Aula ao vivo"


def _emails_do_aluno(estado: Estado, email: str) -> set[str]:
    """O e-mail informado, mais os da compra e da comunidade que já estão vinculados a ele."""
    vendas = vendas_do_email(estado, email)
    return {email} | {v.email_compra for v in vendas} | {v.email_acesso for v in vendas}


def caso_aberto_do_aluno(estado: Estado, email: str) -> str | None:
    """Id do primeiro caso que espera uma pessoa e envolve este aluno."""
    emails = _emails_do_aluno(estado, email)
    for e in conciliar(estado):
        if e.requer_confirmacao and emails & (
            {a.email for a in e.alunos} | {e.dados.get("email_comunidade")}
        ):
            return e.id
    return None


def abrir_chamado(
    estado: Estado, aluno: str, pedido: Pedido, excecao_id: str | None = None, chamado_id: int | None = None
) -> tuple[Chamado, Literal["novo", "anexado", "repetido"]]:
    """Registra o pedido (altera `estado`) sem duplicar: usa o chamado aberto do aluno, se houver,
    e prende o chamado ao caso que já está aberto para ele. `chamado_id` é o chamado desta conversa."""
    identificado = aluno != NAO_IDENTIFICADO
    abertos = [c for c in estado.chamados if c.status == "aberto"]
    chamado = None
    if identificado:
        emails = _emails_do_aluno(estado, aluno)
        chamado = next((c for c in abertos if c.aluno in emails), None)
    if chamado is None:  # quem não se identificou só é reconhecido dentro da mesma conversa
        chamado = next(
            (c for c in abertos if c.id == chamado_id and NAO_IDENTIFICADO in (c.aluno, aluno)), None
        )

    situacao = "anexado"
    if chamado is None:
        situacao = "novo"
        chamado = Chamado(id=len(estado.chamados) + 1, aluno=aluno, pedidos=[pedido], criado_em=agora())
        estado.chamados.append(chamado)
    elif any((p.assunto, p.mensagem) == (pedido.assunto, pedido.mensagem) for p in chamado.pedidos):
        situacao = "repetido"
    else:
        chamado.pedidos.append(pedido)
    if identificado:
        chamado.aluno = aluno
        chamado.excecao_id = excecao_id or caso_aberto_do_aluno(estado, aluno) or chamado.excecao_id
    return chamado, situacao


def _acesso_confirmado(estado: Estado, email: str, excecao_id: str) -> Venda | None:
    tipo, _, chave = excecao_id.partition(":")
    for venda in vendas_do_email(estado, email):
        referencia = venda.oferta if tipo == "oferta_nao_cadastrada" else venda.id_venda
        if referencia != chave or venda.status != "aprovada":
            continue
        oferta = achar_oferta(estado, venda.oferta)
        membro = achar_membro(estado, venda.email_acesso)
        if oferta and membro and oferta.grupo in membro.grupos and not venda_vencida(estado, venda):
            return venda
    return None


def _fechar_pedidos_do_caso(estado: Estado, excecao_id: str) -> None:
    """Conclui o que o caso resolveu. Pedidos de outro assunto (ex.: reembolso) continuam com a equipe."""
    for c in estado.chamados:
        if c.status == "aberto" and c.excecao_id == excecao_id:
            if excecao_id.startswith(("oferta_nao_cadastrada:", "email_diferente:")) and any(
                p.do_caso for p in c.pedidos
            ):
                venda = _acesso_confirmado(estado, c.aluno, excecao_id)
                if not venda:
                    c.excecao_id = caso_aberto_do_aluno(estado, c.aluno)
                    continue
                if excecao_id.startswith("oferta_nao_cadastrada:"):
                    nome = f", {venda.nome.split()[0]}" if venda.nome.strip() else ""
                    c.retorno_venda = venda.id_venda
                    c.mensagem_original = next(
                        (p.mensagem for p in c.pedidos if p.do_caso and p.mensagem), ""
                    )
                    c.rascunho = (
                        f"Oi{nome}! Já liberamos seu acesso à comunidade. Entre com o e-mail {venda.email_acesso}.\n\n"
                        "Obrigada por avisar e desculpe pela espera. Conseguiu entrar? "
                        "Se precisar de mais alguma coisa, é só chamar por aqui!"
                    )
            # Liberar a entrada não resolve, por exemplo, uma dúvida sobre cobrança.
            restantes = [p for p in c.pedidos if not p.do_caso]
            if restantes or c.retorno_venda:
                c.pedidos, c.excecao_id = restantes, None
            else:
                c.status = "concluido"


def _fechar_pedidos_de_quem_saiu(estado: Estado, email: str, quem: Quem) -> None:
    """Fecha nível e aula ao vivo de quem saiu do grupo. Outros pedidos (ex.: financeiro) continuam abertos."""
    emails = _emails_do_aluno(estado, email)
    for c in estado.chamados:
        if c.status != "aberto" or c.aluno not in emails:
            continue
        if c.retorno_venda:
            c.retorno_venda = None
            c.rascunho = ""
            c.excecao_id = None
            c.pedidos.append(
                Pedido(
                    assunto="Revisar resposta sobre acesso",
                    resumo="O acesso foi removido antes do envio. Confira a venda e oriente o aluno.",
                    mensagem=c.mensagem_original,
                )
            )
        fechados = [p for p in c.pedidos if p.assunto in (NIVEL_ATRASADO, AULA_AO_VIVO)]
        if not fechados:
            continue
        restantes = [p for p in c.pedidos if p not in fechados]
        if restantes:
            c.pedidos = restantes
        else:
            c.status = "concluido"
        assuntos = " e ".join(dict.fromkeys(p.assunto for p in fechados))
        registrar(
            estado, quem, f"Fechou “{assuntos}” no chamado nº {c.id} ({c.aluno})", "aluno saiu do grupo"
        )


def _venda(estado: Estado, excecao: Excecao) -> Venda:
    id_venda = excecao.alunos[0].id_venda
    return next(v for v in estado.vendas if v.id_venda == id_venda)


def _cadastrar_oferta(estado: Estado, excecao: Excecao, parametros: dict[str, Any], quem: Quem) -> str:
    dados = {
        **excecao.dados,
        **{k: v for k, v in parametros.items() if k in ("grupo", "duracao_meses")},
    }
    grupo = str(dados["grupo"]).strip()
    if grupo not in excecao.dados["grupos"]:
        raise ErroDeNegocio("Escolha um grupo existente na comunidade.")
    meses = str(dados["duracao_meses"])
    if not meses.isascii() or not meses.isdigit():
        raise ErroDeNegocio("Informe os meses de curso usando apenas números inteiros.")
    try:
        oferta = Oferta(
            oferta=dados["oferta"],
            grupo=grupo,
            duracao_meses=dados["duracao_meses"],
            preco=preco_do_cadastro(parametros),
        )
    except ValidationError as erro:
        raise ErroDeNegocio("A duração precisa ser um número de 1 a 60 meses.") from erro
    estado.ofertas.append(oferta)
    registrar(
        estado, quem, f"Cadastrou a oferta {oferta.oferta}", f"grupo {grupo}, {oferta.duracao_meses} meses"
    )

    liberados = []
    for v in estado.vendas:
        if v.status != "aprovada" or achar_oferta(estado, v.oferta) is not oferta or venda_vencida(estado, v):
            continue
        membro = achar_membro(estado, v.email_acesso)
        if membro and grupo in membro.grupos:
            continue
        if membro is None and membro_parecido(estado, v):
            continue  # possível e-mail diferente: vira exceção para uma pessoa confirmar
        liberar_acesso(
            estado, v, "Automático", resolveu_sozinho=False
        )  # quem resolveu foi a pessoa que cadastrou
        liberados.append(v.nome or v.email_compra)
    estado.acessos_em_lote.append(len(liberados))
    return f"Oferta cadastrada. Acesso liberado para: {', '.join(liberados) or 'ninguém pendente'}."


def _executar(estado: Estado, excecao: Excecao, acao: str, parametros: dict[str, Any], quem: Quem) -> str:
    aluno = excecao.alunos[0]
    if acao == "cadastrar_oferta":
        return _cadastrar_oferta(estado, excecao, parametros, quem)
    if acao == "liberar":
        liberar_acesso(estado, _venda(estado, excecao), quem)
        return f"Acesso liberado: {aluno.nome}."
    if acao == "remover":
        email = _venda(estado, excecao).email_acesso if aluno.id_venda else aluno.email
        motivo = {
            "reembolsado_com_acesso": f"venda {aluno.id_venda} reembolsada",
            "contrato_vencido": f"contrato da venda {aluno.id_venda} vencido",
        }.get(excecao.tipo, "sem venda correspondente")
        remover_acesso(estado, email, quem, motivo, venda_id=aluno.id_venda)
        if excecao.tipo in ("reembolsado_com_acesso", "contrato_vencido"):
            _fechar_pedidos_de_quem_saiu(estado, email, quem)
        return f"Acesso removido: {aluno.nome}."
    if acao == "vincular":
        venda = _venda(estado, excecao)
        venda.email_comunidade = excecao.dados["email_comunidade"]
        registrar(
            estado,
            quem,
            f"Vinculou {venda.email_compra} a {venda.email_comunidade}",
            f"mesma pessoa, venda {venda.id_venda}",
        )
        return f"E-mails vinculados: {aluno.nome}."
    if acao == "recusar_vinculo":
        outro = excecao.dados["email_comunidade"]
        estado.vinculos_recusados.append(f"{aluno.id_venda}|{outro}")
        registrar(estado, quem, f"Recusou o vínculo entre {aluno.email} e {outro}", "são pessoas diferentes")
        return "Vínculo recusado: são pessoas diferentes."

    # Ações que encerram a exceção sem mexer no acesso.
    estado.excecoes_tratadas.append(excecao.id)
    if acao == "investigar":
        abrir_chamado(
            estado,
            aluno.email,
            Pedido(assunto="Investigar: membro sem venda", resumo=excecao.explicacao),
            excecao.id,
        )
        registrar(estado, quem, f"Abriu investigação sobre {aluno.email}", "está na comunidade sem venda")
        return f"Investigação aberta na fila da equipe: {aluno.nome}."
    if acao == "acesso_legitimo":
        registrar(estado, quem, f"Manteve o acesso de {aluno.email}", "acesso conferido por uma pessoa")
        return f"Acesso mantido: {aluno.nome}."
    if acao in ("oferecer_renovacao", "boas_vindas") and "mensagem" in parametros:
        texto = _validar_mensagem(parametros["mensagem"])
        motivo = "Renovação" if acao == "oferecer_renovacao" else "Boas-vindas"
        registrar(estado, quem, f"{motivo} para {aluno.nome} (envio simulado)", texto)
        return f"Envio simulado para {aluno.nome}."
    if acao == "oferecer_renovacao":
        registrar(
            estado,
            quem,
            f"Ofereceu renovação a {aluno.email}",
            f"contrato da venda {aluno.id_venda} vencido (envio simulado)",
        )
        return f"Renovação oferecida (simulado): {aluno.nome}."
    if acao == "boas_vindas":
        registrar(
            estado, quem, f"Enviou boas-vindas a {aluno.email}", "nunca acessou a comunidade (envio simulado)"
        )
        return f"Boas-vindas enviadas (simulado): {aluno.nome}."
    raise ErroDeNegocio(f"Ação desconhecida: {acao}.")


def executar_acao(
    estado: Estado,
    excecao_id: str,
    acao: str,
    parametros: dict[str, Any] | None = None,
    quem: Quem = "atendente",
) -> tuple[Estado, str]:
    estado = estado.model_copy(deep=True)
    # A exceção é recalculada aqui: nunca confiamos no que veio da tela.
    excecao = next((e for e in conciliar(estado) if e.id == excecao_id), None)
    if excecao is None:
        raise ErroDeNegocio("Essa exceção já foi resolvida.")
    if acao not in {a.id for a in excecao.acoes}:
        raise ErroDeNegocio("Essa ação não vale para este caso.")
    frase = _executar(estado, excecao, acao, parametros or {}, quem)
    if acao != "investigar":  # a investigação continua justamente no chamado
        _fechar_pedidos_do_caso(estado, excecao_id)
    return estado, frase


def resolver_automaticos(estado: Estado) -> tuple[Estado, list[str]]:
    """Resolve sem clique os tipos de ACOES_AUTOMATICAS. Devolve uma frase por aluno, para avisar na tela."""
    frases = []
    for e in conciliar(estado):
        if e.tipo not in ACOES_AUTOMATICAS:
            continue
        try:
            estado, _ = executar_acao(estado, e.id, ACOES_AUTOMATICAS[e.tipo], quem="Automático")
        except ErroDeNegocio:
            continue  # já resolvida por outra venda do mesmo aluno
        feito = "liberado" if e.tipo == "pago_sem_acesso" else "removido"
        frases.append(f"Acesso de {e.alunos[0].nome.split()[0]} {feito} automaticamente.")
    return estado, frases


def concluir_chamado(estado: Estado, chamado_id: int) -> tuple[Estado, str]:
    estado = estado.model_copy(deep=True)
    chamado = next((c for c in estado.chamados if c.id == chamado_id and c.status == "aberto"), None)
    if chamado is None:
        raise ErroDeNegocio("Esse chamado já foi concluído.")
    if chamado.retorno_venda:
        raise ErroDeNegocio("Revise a resposta antes de concluir o chamado.")
    chamado.status = "concluido"
    registrar(
        estado,
        "atendente",
        f"Concluiu o chamado nº {chamado.id} ({chamado.aluno})",
        "; ".join(dict.fromkeys(p.assunto for p in chamado.pedidos)),
    )
    return estado, f"Chamado nº {chamado.id} concluído."


def _validar_mensagem(texto: str) -> str:
    if not isinstance(texto, str) or not 1 <= len(texto.strip()) <= 1000:
        raise ErroDeNegocio("Escreva uma mensagem de até 1.000 caracteres.")
    return texto.strip()


def responder_chamado(estado: Estado, chamado_id: int, texto: str) -> tuple[Estado, str]:
    estado = estado.model_copy(deep=True)
    chamado = next((c for c in estado.chamados if c.id == chamado_id and c.status == "aberto"), None)
    if not chamado or not chamado.retorno_venda:
        raise ErroDeNegocio("Não há resposta pendente para este chamado.")
    texto = _validar_mensagem(texto)
    # A compra pode ter sido reembolsada enquanto a equipe editava o rascunho.
    venda = next((v for v in estado.vendas if v.id_venda == chamado.retorno_venda), None)
    oferta = achar_oferta(estado, venda.oferta) if venda else None
    membro = achar_membro(estado, venda.email_acesso) if venda else None
    if (
        not venda
        or venda.status != "aprovada"
        or not oferta
        or venda_vencida(estado, venda)
        or not membro
        or oferta.grupo not in membro.grupos
        or chamado.aluno not in (venda.email_compra, venda.email_acesso)
    ):
        raise ErroDeNegocio("O acesso mudou. Confira a compra antes de responder.")
    chat = estado.conversa
    if chat.chamado_id == chamado.id and chat.email in _emails_do_aluno(estado, chamado.aluno):
        chat.mensagens.append(Mensagem(de="equipe", texto=texto, hora=agora()[-5:]))
        chat.confirmar_acesso = True
    chamado.resposta_enviada = texto
    chamado.retorno_venda = None
    chamado.rascunho = ""
    if not chamado.pedidos:
        chamado.status = "concluido"
    registrar(estado, "atendente", f"Respondeu ao chamado nº {chamado.id} de {chamado.aluno}", texto)
    return estado, "Mensagem enviada no chat simulado."
