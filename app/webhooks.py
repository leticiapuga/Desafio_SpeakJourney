"""Recebe o aviso de cada plataforma de pagamento e transforma num formato único."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, datetime
from typing import Any

from pydantic import ValidationError

from app.base import BRASILIA, ErroDeNegocio, limpar_email, limpar_telefone, registrar
from app.modelos import Estado, Venda, VendaNormalizada

# O desafio só mostra "venda aprovada" na A e "reembolso" na B.
# Os nomes dos outros eventos são suposições, a confirmar na documentação de cada plataforma.
EVENTOS_A = {"PURCHASE_APPROVED": "aprovada", "PURCHASE_REFUNDED": "reembolsada"}
EVENTOS_B = {"compra_aprovada": "aprovada", "reembolso": "reembolsada"}
EVENTOS_C = {"paid": "aprovada", "refunded": "reembolsada"}


def _evento(mapa: dict[str, str], valor: Any) -> str:
    if valor not in mapa:
        raise ErroDeNegocio(f"Evento desconhecido: {valor!r}. Esperado: {', '.join(mapa)}.")
    return mapa[valor]


def _iso(valor: str) -> str:
    """Data ISO no horário de Brasília (plataformas podem mandar em UTC)."""
    data = datetime.fromisoformat(valor)
    data = data.replace(tzinfo=BRASILIA) if data.tzinfo is None else data.astimezone(BRASILIA)
    return data.isoformat()


def _normalizar_a(p: dict[str, Any]) -> dict[str, Any]:
    dados, comprador = p["data"], p["data"]["buyer"]
    evento = _evento(EVENTOS_A, p["event"])
    data = dados["approved_at"] if evento == "aprovada" else dados.get("refunded_at") or dados["approved_at"]
    return {
        "id_venda": dados["transaction"],
        "evento": evento,
        "data": _iso(data),
        "oferta": dados["product"]["offer_name"].strip(),
        "nome": comprador["name"].strip(),
        "email": limpar_email(comprador["email"]),
        "telefone": limpar_telefone(comprador.get("phone")),
    }


def _normalizar_b(p: dict[str, Any]) -> dict[str, Any]:
    cliente = p["cliente"]
    data = datetime.strptime(p["data_evento"], "%d/%m/%Y %H:%M").replace(tzinfo=BRASILIA)
    return {
        "id_venda": p["id_venda"],
        "evento": _evento(EVENTOS_B, p["tipo"]),
        "data": data.isoformat(),
        "oferta": p["oferta"].strip(),
        "nome": cliente["nome"].strip(),
        "email": limpar_email(cliente["email"]),
        "telefone": limpar_telefone(cliente.get("telefone")),
    }


def _normalizar_c(p: dict[str, Any]) -> dict[str, Any]:
    """Formato FICTÍCIO: o desafio não traz exemplo da plataforma C."""
    return {
        "id_venda": p["order_id"],
        "evento": _evento(EVENTOS_C, p["status"]),
        "data": _iso(p["event_time"]),
        "oferta": p["item_name"].strip(),
        "nome": p["customer_name"].strip(),
        "email": limpar_email(p["customer_email"]),
        "telefone": limpar_telefone(p.get("customer_phone")),
    }


NORMALIZADORES: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
    "A": _normalizar_a,
    "B": _normalizar_b,
    "C": _normalizar_c,
}


def normalizar(plataforma: str, payload: dict[str, Any]) -> VendaNormalizada:
    plataforma = plataforma.upper()
    if plataforma not in NORMALIZADORES:
        raise ErroDeNegocio(f"Plataforma desconhecida: {plataforma}.")
    try:
        return VendaNormalizada(plataforma=plataforma, **NORMALIZADORES[plataforma](payload))
    except KeyError as erro:
        raise ErroDeNegocio(f"Faltou o campo {erro} no aviso da plataforma {plataforma}.") from erro
    except ValidationError as erro:
        campos = ", ".join(str(e["loc"][0]) for e in erro.errors())
        raise ErroDeNegocio(f"Valor inválido no aviso da plataforma {plataforma}: {campos}.") from erro
    except (ValueError, TypeError, AttributeError) as erro:
        raise ErroDeNegocio(
            f"O aviso da plataforma {plataforma} veio num formato inesperado: {erro}"
        ) from erro


def aplicar_evento(estado: Estado, n: VendaNormalizada) -> tuple[Estado, str]:
    """Devolve um novo estado e uma frase explicando o que aconteceu."""
    estado = estado.model_copy(deep=True)
    chave = f"{n.plataforma}:{n.id_venda}:{n.evento}"
    if chave in estado.eventos_processados:
        return (
            estado,
            f"Aviso repetido: a venda {n.id_venda} ({n.evento}) já tinha sido processada. Nada mudou.",
        )

    dia = date.fromisoformat(n.data[:10])
    venda = next((v for v in estado.vendas if v.id_venda == n.id_venda), None)
    if venda and venda.plataforma != n.plataforma:
        raise ErroDeNegocio(
            f"A venda {n.id_venda} já existe na plataforma {venda.plataforma}. Aviso recusado."
        )

    if venda is None:
        estado.vendas.append(
            Venda(
                id_venda=n.id_venda,
                data=dia,
                nome=n.nome,
                email_compra=n.email,
                telefone=n.telefone,
                plataforma=n.plataforma,
                oferta=n.oferta,
                status=n.evento,
                data_reembolso=dia if n.evento == "reembolsada" else None,
            )
        )
        frase = f"Venda {n.id_venda} de {n.nome} registrada como {n.evento}."
    else:
        venda.telefone = venda.telefone or n.telefone
        venda.nome = venda.nome or n.nome
        if n.evento == "reembolsada":
            mudou = venda.status != "reembolsada"
            venda.status, venda.data_reembolso = "reembolsada", dia
            frase = (
                f"Venda {n.id_venda} de {venda.nome} passou de aprovada para reembolsada."
                if mudou
                else f"A venda {n.id_venda} já constava como reembolsada. Completamos a data do reembolso e o telefone."
            )
        elif venda.status == "reembolsada":
            # Avisos podem chegar fora de ordem: uma aprovação atrasada não desfaz o reembolso.
            venda.data = dia
            frase = f"A venda {n.id_venda} já foi reembolsada. O aviso de aprovação chegou atrasado e não reativa o acesso."
        else:
            frase = (
                f"A venda {n.id_venda} já estava na planilha. Completamos o telefone, sem duplicar a venda."
            )

    estado.eventos_processados.append(chave)
    registrar(
        estado,
        "Automático",
        f"Recebeu aviso da plataforma {n.plataforma}: venda {n.id_venda} {n.evento}",
        frase,
    )
    return estado, frase
