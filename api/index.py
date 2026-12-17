"""Ponto de entrada (Vercel e local). A API não guarda nada: recebe o estado e devolve o novo estado."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from typing import Any

RAIZ = Path(__file__).resolve().parent.parent
# A função da Vercel pode iniciar dentro de api/, com app/ fora do caminho de importação.
if str(RAIZ) not in sys.path:
    sys.path.insert(0, str(RAIZ))

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402

from app import acoes, agente, operacao, webhooks  # noqa: E402
from app.base import ErroDeNegocio, achar_oferta, sem_acento  # noqa: E402
from app.conciliacao import calcular_metricas, conciliar  # noqa: E402
from app.modelos import (  # noqa: E402
    EntradaAcao,
    EntradaCampanha,
    EntradaChat,
    EntradaConciliar,
    EntradaWebhook,
    Estado,
)

SEED = Estado.model_validate_json((RAIZ / "app" / "seed.json").read_text(encoding="utf-8"))

app = FastAPI(
    title="Central de Acesso SpeakJourney (protótipo)", docs_url="/api/docs", openapi_url="/api/openapi.json"
)


def _saida(estado: Estado, mensagem: str = "", **extra: Any) -> dict[str, Any]:
    """Toda resposta passa pela automação: nenhum caso seguro fica esperando clique."""
    estado, automaticos = acoes.resolver_automaticos(estado)
    excecoes = conciliar(estado)
    return {
        "relatorio": operacao.relatorio(estado),
        "automaticos": automaticos,
        "estado": estado,
        "excecoes": excecoes,
        "metricas": calcular_metricas(estado, excecoes),
        "mensagem": mensagem,
        **extra,
    }


@app.exception_handler(ErroDeNegocio)
def _erro_de_negocio(_: Request, erro: ErroDeNegocio) -> JSONResponse:
    return JSONResponse({"erro": str(erro)}, status_code=400)


@app.exception_handler(RequestValidationError)
def _erro_de_validacao(_: Request, erro: RequestValidationError) -> JSONResponse:
    no_estado = any("estado" in e["loc"] for e in erro.errors())
    return JSONResponse(
        {"erro": "Os dados enviados não estão no formato esperado.", "estado_invalido": no_estado},
        status_code=422,
    )


@app.get("/api/comunidade")
def comunidade() -> dict[str, Any]:
    """A simulação aplica a política nova de vencimentos no navegador."""
    return SEED.model_dump(mode="json")


@app.get("/api/seed")
def seed() -> dict[str, Any]:
    return _saida(SEED)


@app.post("/api/webhook/{plataforma}")
def webhook(plataforma: str, entrada: EntradaWebhook) -> dict[str, Any]:
    normalizada = webhooks.normalizar(plataforma, entrada.payload)
    estado, frase = webhooks.aplicar_evento(entrada.estado, normalizada)
    return _saida(estado, frase, normalizada=normalizada)


@app.post("/api/catalogo")
def catalogo(entrada: EntradaCampanha) -> dict[str, Any]:
    nome = operacao.CAMPANHA["nome"] if entrada.nome is None else entrada.nome.strip()
    if not nome:
        raise ErroDeNegocio("Informe o nome da campanha.")
    if achar_oferta(entrada.estado, nome):
        raise ErroDeNegocio("Esta oferta já existe. Escolha outro nome para o lançamento.")
    # Um preço simulado não deve definir o acesso de quem já comprou uma oferta pendente.
    if any(sem_acento(v.oferta.strip()) == sem_acento(nome) for v in entrada.estado.vendas):
        raise ErroDeNegocio("Já há vendas nessa oferta. Confira os acessos na fila de casos.")
    mensagem = operacao.importar_campanha(entrada.estado, {**operacao.CAMPANHA, "nome": nome})
    return _saida(entrada.estado, mensagem)


@app.post("/api/conciliar")
def rota_conciliar(entrada: EntradaConciliar) -> dict[str, Any]:
    # Completa simulações antigas com as datas conhecidas sem sobrescrever eventos posteriores.
    datas = {v.id_venda: v.data_reembolso for v in SEED.vendas if v.data_reembolso}
    for venda in entrada.estado.vendas:
        if venda.status == "reembolsada" and not venda.data_reembolso:
            venda.data_reembolso = datas.get(venda.id_venda)
    return _saida(entrada.estado)


@app.post("/api/acao")
def rota_acao(entrada: EntradaAcao) -> dict[str, Any]:
    if entrada.acao == "responder_chamado" and entrada.chamado_id is not None:
        return _saida(
            *acoes.responder_chamado(
                entrada.estado, entrada.chamado_id, entrada.parametros.get("mensagem", "")
            )
        )
    if entrada.acao == "concluir_chamado" and entrada.chamado_id is not None:
        return _saida(*acoes.concluir_chamado(entrada.estado, entrada.chamado_id))
    if entrada.excecao_id is None:
        raise ErroDeNegocio("Faltou dizer qual exceção resolver.")
    return _saida(*acoes.executar_acao(entrada.estado, entrada.excecao_id, entrada.acao, entrada.parametros))


@app.post("/api/chat")
def chat(entrada: EntradaChat) -> dict[str, Any]:
    if not entrada.mensagem.strip():
        raise ErroDeNegocio("Escreva uma mensagem.")
    return _saida(agente.responder(entrada.estado, entrada.mensagem))


# Na Vercel, a pasta public/ é servida direto pela CDN. Localmente, quem serve é o FastAPI.
if not os.environ.get("VERCEL"):
    app.mount("/", StaticFiles(directory=RAIZ / "public", html=True), name="public")
