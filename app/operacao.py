"""Dados fictícios da campanha e visão operacional da simulação."""

import re
from datetime import timedelta

from app.base import (
    HOJE,
    ErroDeNegocio,
    achar_membro,
    achar_oferta,
    registrar,
    vencimento,
    venda_vencida,
)
from app.modelos import Estado, Oferta

# O produto vinculado define o direito. Uma mudança de preço não muda o contrato.
PRODUTOS = {"anual": ("Alunos", 12)}
CAMPANHA = {"produto": "anual", "nome": "Volta às aulas", "parcelas": 6, "centavos_por_parcela": 21900}


def formatar_preco(total_centavos: int, parcelas: int = 1) -> str:
    # Arredonda a parcela para o centavo mais próximo, sem usar ponto flutuante.
    centavos = (total_centavos + parcelas // 2) // parcelas
    reais, fracao = divmod(centavos, 100)
    valor = f"R$ {reais:,}".replace(",", ".")
    if parcelas > 1 or fracao:
        valor += f",{fracao:02d}"
    return f"{parcelas}x de {valor}" if parcelas > 1 else f"{valor} à vista"


def preco_do_cadastro(parametros: dict) -> str:
    texto = str(parametros.get("preco") or "").strip()
    forma = parametros.get("pagamento", "vista")
    if forma not in ("vista", "parcelado"):
        raise ErroDeNegocio("Escolha à vista ou parcelado.")
    if texto in ("", "a confirmar", "preço a confirmar") and forma == "vista":
        return "preço a confirmar"
    valor = re.fullmatch(r"(?:R\$\s*)?([0-9]{1,12}|[0-9]{1,3}(?:\.[0-9]{3}){1,3})(?:,([0-9]{1,2}))?", texto)
    if not valor:
        raise ErroDeNegocio("Informe o preço total em reais.")
    total = int(valor[1].replace(".", "")) * 100 + int((valor[2] or "").ljust(2, "0"))
    parcelas = 1
    if forma == "parcelado":
        quantidade = str(parametros.get("parcelas", ""))
        if not re.fullmatch("[0-9]{1,12}", quantidade) or int(quantidade) < 2:
            raise ErroDeNegocio("Informe pelo menos 2 parcelas.")
        parcelas = int(quantidade)
    if total < parcelas:
        raise ErroDeNegocio("O valor de cada pagamento precisa ser de pelo menos R$ 0,01.")
    return formatar_preco(total, parcelas)


def importar_campanha(estado: Estado, campanha: dict) -> str:
    produto = PRODUTOS.get(campanha["produto"])
    if not produto:
        return "Produto desconhecido. Confirme o grupo e a duração com a equipe."
    grupo, meses = produto
    nome = campanha["nome"]
    parcelas = campanha["parcelas"]
    preco = formatar_preco(campanha["centavos_por_parcela"] * parcelas, parcelas)
    oferta = achar_oferta(estado, nome)
    if oferta:
        if (oferta.grupo, oferta.duracao_meses) != produto:
            return "Cadastro divergente. Revise os dados antes de publicar."
        if oferta.preco == preco:
            return "Campanha já sincronizada."
        oferta.preco = preco
    else:
        estado.ofertas.append(Oferta(oferta=nome, preco=preco, grupo=grupo, duracao_meses=meses))
    registrar(estado, "Automático", f"Sincronizou {nome} · {preco}", "Catálogo simulado da plataforma C")
    return f"{nome} · {preco} · {meses} meses no grupo {grupo}."


def relatorio(estado: Estado) -> list[dict]:
    linhas = []
    removidas = {registro.venda_removida for registro in estado.log if registro.venda_removida}
    # Os registros salvos antes da inclusão do ID guardavam a venda no motivo.
    antigos = {r.motivo for r in estado.log if not r.venda_removida and r.acao.startswith("Removeu ")}
    for venda in estado.vendas:
        if venda.status == "reembolsada":
            motivo, data = "Reembolso", venda.data_reembolso
        elif venda_vencida(estado, venda):
            motivo, data = "Vencimento", vencimento(estado, venda)
        else:
            continue
        membro = achar_membro(estado, venda.email_acesso)
        # Sem data de reembolso, só podemos incluir a venda no histórico.
        linhas.append(
            {
                "id": venda.id_venda,
                "removido": venda.id_venda in removidas
                or f"venda {venda.id_venda} reembolsada" in antigos
                or f"contrato da venda {venda.id_venda} vencido" in antigos,
                "nome": venda.nome,
                "motivo": motivo,
                "data": data,
                "grupos": ", ".join(membro.grupos) if membro and membro.grupos else "Sem grupo",
                "semana": data is not None and HOJE - timedelta(days=6) <= data <= HOJE,
            }
        )
    return linhas
