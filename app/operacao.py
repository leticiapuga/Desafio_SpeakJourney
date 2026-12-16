"""Dados fictícios da campanha e visão operacional da simulação."""

from datetime import timedelta

from app.base import (
    HOJE,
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


def importar_campanha(estado: Estado, campanha: dict) -> str:
    produto = PRODUTOS.get(campanha["produto"])
    if not produto:
        return "Produto desconhecido. Confirme o grupo e a duração com a equipe."
    grupo, meses = produto
    nome = campanha["nome"]
    valor = f"{campanha['centavos_por_parcela'] / 100:.2f}".replace(".", ",")
    preco = f"{campanha['parcelas']}x de R$ {valor}"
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
