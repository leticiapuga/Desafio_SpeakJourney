from datetime import date

import pytest
from fastapi.testclient import TestClient

from api.index import SEED, app
from app.acoes import (
    concluir_chamado,
    executar_acao,
    resolver_automaticos,
    responder_chamado,
)
from app.agente import responder
from app.base import achar_membro
from app.conciliacao import calcular_metricas, conciliar
from app.modelos import Conversa
from app.triagem import detectar_intencao
from app.webhooks import aplicar_evento, normalizar
from tests.exemplos import WEBHOOK_C

JANEIRO = "oferta_nao_cadastrada:Oferta Janeiro"


@pytest.fixture
def estado():
    return SEED.model_copy(deep=True)


def conversar(estado, *mensagens):
    for m in mensagens:
        estado = responder(estado, m)
    return estado


def ultima(estado):
    """Todas as respostas do agente depois da última mensagem do aluno."""
    textos = []
    for m in reversed(estado.conversa.mensagens):
        if m.de == "aluno":
            break
        textos.append(m.texto)
    return "\n".join(reversed(textos))


@pytest.mark.parametrize(
    "texto,intencao",
    [
        ("Comprei e não tenho acesso", "sem_acesso"),
        ("paguei ontem e não recebi nada", "sem_acesso"),
        ("nao consigo entrar na comunidade", "sem_acesso"),
        ("cadê meu acesso??", "sem_acesso"),
        ("ESTOU NO GRUPO ERRADO e a cobrança já veio", "grupo_errado"),
        ("Me colocaram na turma errada", "grupo_errado"),
        ("Estou no grupo errado", "grupo_errado"),
        ("Qual é o meu nível?", "meu_nivel"),
        ("que horas é a aula ao vivo?", "aula_ao_vivo"),
        ("não consigo entrar na aula ao vivo", "aula_ao_vivo"),
        ("Quero meu dinheiro de volta", "financeiro"),
        ("comprei mas quero cancelar", "financeiro"),
        ("quero falar com um atendente", "humano"),
        ("oi", "saudacao"),
        ("Oi, qual meu nível?", "meu_nivel"),
        ("vocês vendem camiseta?", "outros"),
    ],
)
def test_intencoes(texto, intencao):
    assert detectar_intencao(texto) == intencao


@pytest.mark.parametrize(
    "texto",
    [
        "oi, paguei semana passada pelo pix e até agora nada de conseguir entrar na plataforma",
        "PAGUEI O BOLETO E NAO CONSIGO ACESSAR",
        "o link não abre, já foi cobrado no cartão",
        "Paguei a primeira parcela, cadê meu LOGIN?",
        "fui cobrada mas continuo sem acesso",
        "nao consigo ver nada do curso e ja paguei a fatura",
        "Quero reembolso, o aplicativo não abre!",
        "o boleto compensou ontem, quando posso entrar?",
        "n consigo logar, paguei no pix",
    ],
)
def test_sinal_de_acesso_vence_pagamento(texto):
    assert detectar_intencao(texto) == "sem_acesso"
    assert detectar_intencao(texto.upper()) == "sem_acesso"


@pytest.mark.parametrize(
    "texto",
    [
        "meu boleto venceu",
        "quero mudar a data da PARCELA",
        "Quero reembolso",
        "cobraram duas vezes",
        "recebi uma cobranca errada",
        "queria entrar em contato sobre uma cobrança",
    ],
)
def test_financeiro_sem_sinal_de_acesso(texto):
    assert detectar_intencao(texto) == "financeiro"


@pytest.mark.parametrize(
    "texto,intencao",
    [
        ("qual o link da aula ao vivo?", "aula_ao_vivo"),
        ("não consigo entrar na aula ao vivo", "aula_ao_vivo"),
        ("qual o link da aula de hoje?", "aula_ao_vivo"),
        ("Qual o HORÁRIO DA AULA?", "aula_ao_vivo"),
        ("cancelaram a aula de ontem?", "aula_ao_vivo"),
        ("quero a agenda", "aula_ao_vivo"),
        ("como entrar na aula de conversação?", "aula_ao_vivo"),
        ("não consigo acessar as aulas", "sem_acesso"),
        ("as aulas não abrem, não consigo ver", "sem_acesso"),
        ("não consigo entrar na aula do meu nível", "aula_ao_vivo"),
        ("tem aula ao vivo do meu nível?", "meu_nivel"),
        ("quando sai minha avaliação? paguei e quero acesso", "meu_nivel"),
        (
            "oi, paguei semana passada pelo pix e até agora nada de conseguir entrar na plataforma",
            "sem_acesso",
        ),
    ],
)
def test_prioridade_entre_assuntos(texto, intencao):
    assert detectar_intencao(texto) == intencao
    assert detectar_intencao(texto.upper()) == intencao


def test_so_falar_de_pagamento_nao_e_financeiro():
    assert detectar_intencao("paguei no pix") == "sem_acesso"
    assert detectar_intencao("quanto custa o curso?") == "precos"


def test_frase_do_pix_segue_o_roteiro_de_acesso(estado):
    novo = conversar(
        estado,
        "oi, paguei semana passada pelo pix e até agora nada de conseguir entrar na plataforma",
        "elisa.rocha@exemplo.com",
    )
    assert novo.conversa.intencao == "sem_acesso"
    assert novo.chamados[0].pedidos[0].assunto == "Oferta não cadastrada"


def test_sim_quero_entrar_aceita_a_fila(estado):
    novo = conversar(estado, "meu nível", "diego.alves@exemplo.com", "Sim, quero entrar")
    assert "posição *4*" in ultima(novo)


def test_elisa_antes_e_depois_do_cadastro(estado):
    antes = conversar(estado, "Comprei e não tenho acesso", "Elisa.Rocha@exemplo.com")
    assert "V005" in ultima(antes) and "cadastrada" in ultima(antes)
    assert antes.chamados[0].excecao_id == JANEIRO
    assert (
        calcular_metricas(antes, conciliar(antes)).precisam_da_equipe == 4
    )  # não conta o mesmo caso duas vezes
    depois, _ = executar_acao(antes, JANEIRO, "cadastrar_oferta")
    assert depois.chamados[0].status == "aberto"
    assert "Elisa" in depois.chamados[0].rascunho
    depois, _ = responder_chamado(depois, 1, depois.chamados[0].rascunho)
    assert depois.chamados[0].status == "concluido"
    assert "ativo" in ultima(conversar(depois, "ainda estou sem acesso"))


def test_agente_libera_caso_seguro(estado):
    novo, _ = aplicar_evento(estado, normalizar("C", WEBHOOK_C))
    novo = conversar(novo, "paguei e não recebi o acesso, meu email é nina.castro@exemplo.com.")
    assert "liberei" in ultima(novo)
    assert achar_membro(novo, "nina.castro@exemplo.com").grupos == ["Alunos"]
    assert novo.log[-1].quem == "agente"


@pytest.mark.parametrize("email", ["gabi.costa@exemplo.com", "gabi.costa.trabalho@exemplo.com"])
def test_gabi_vai_para_humano(estado, email):
    novo = conversar(estado, "não tenho acesso", email)
    assert novo.chamados[0].excecao_id == "email_diferente:V007"
    assert next(v for v in novo.vendas if v.id_venda == "V007").email_comunidade is None


def test_reembolsado_e_vencido_nao_ganham_acesso(estado):
    assert "reembolsada" in ultima(conversar(estado, "sem acesso", "carla.mendes@exemplo.com"))
    leo = conversar(estado, "sem acesso", "leo.martins@exemplo.com")
    assert "10/11/2026" in ultima(leo) and len(leo.chamados) == 1
    assert len(conversar(leo, "sem acesso").chamados) == 1  # insistir não duplica o chamado


def test_busca_por_nome_mascara_email(estado):
    novo = conversar(estado, "sem acesso", "errado@exemplo.com", "Elisa Rocha")
    assert "e***a@exemplo.com" in ultima(novo) and "elisa.rocha@" not in ultima(novo)
    assert "V005" in ultima(conversar(novo, "elisa.rocha@exemplo.com"))


@pytest.mark.parametrize("segunda", ["Fulano de Tal", "comprei com outro@exemplo.com"])
def test_nao_localizado_transfere(estado, segunda):
    novo = conversar(estado, "sem acesso", "errado@exemplo.com", segunda)
    assert novo.chamados[0].pedidos[0].assunto == "Compra não localizada"


def test_nao_manda_email_transfere_na_segunda(estado):
    novo = conversar(estado, "sem acesso", "não sei")
    assert not novo.chamados
    assert len(conversar(novo, "não lembro").chamados) == 1


def test_bruno_espera_35_dias(estado):
    novo = conversar(estado, "Qual é o meu nível?", "bruno.lima@exemplo.com")
    assert "35 dias" in ultima(novo) and "posição *1*" in ultima(novo)


def test_karen_avaliada_e_diego_entra_na_fila(estado):
    assert "Intermediário" in ultima(conversar(estado, "meu nível", "karen.dias@exemplo.com"))
    novo = conversar(estado, "meu nível", "diego.alves@exemplo.com", "sim")
    assert "posição *4*" in ultima(novo)
    assert next(p for p in novo.fila_nivel if p.email == "diego.alves@exemplo.com").pediu_em == date(
        2026, 12, 15
    )


def test_financeiro_transfere_com_pedido_original(estado):
    novo = conversar(estado, "Quero reembolso", "ana.souza@exemplo.com")
    pedido = novo.chamados[0].pedidos[0]
    assert "V001" in pedido.resumo and pedido.mensagem == "Quero reembolso"


# --- casos duplicados ---


def test_transferencia_entra_no_caso_aberto_com_a_mensagem(estado):
    novo = conversar(estado, "Comprei e não tenho acesso", "elisa.rocha@exemplo.com")
    [chamado] = novo.chamados
    assert chamado.excecao_id == JANEIRO
    assert chamado.pedidos[0].mensagem == "Comprei e não tenho acesso"  # não o e-mail, que veio depois


def test_insistir_ou_mudar_de_conversa_nao_cria_outro_chamado(estado):
    novo = conversar(
        estado,
        "Comprei e não tenho acesso",
        "elisa.rocha@exemplo.com",
        "continuo sem acesso",
        "falar com atendente",
    )
    novo.conversa = Conversa()
    novo = conversar(novo, "não consigo entrar", "elisa.rocha@exemplo.com")
    assert [len(c.pedidos) for c in novo.chamados] == [4]
    depois, _ = executar_acao(novo, JANEIRO, "cadastrar_oferta")
    assert depois.chamados[0].status == "aberto"
    assert "Elisa" in depois.chamados[0].rascunho
    depois, _ = responder_chamado(depois, 1, depois.chamados[0].rascunho)
    assert depois.chamados[0].status == "concluido"


def test_outro_assunto_entra_no_caso_mas_nao_se_perde_quando_ele_fecha(estado):
    novo = conversar(estado, "sem acesso", "elisa.rocha@exemplo.com", "quero reembolso")
    assert len(novo.chamados) == 1 and novo.chamados[0].excecao_id == JANEIRO
    assert calcular_metricas(novo, conciliar(novo)).precisam_da_equipe == 4
    depois, _ = executar_acao(novo, JANEIRO, "cadastrar_oferta")
    [chamado] = depois.chamados
    assert chamado.status == "aberto" and chamado.excecao_id is None
    assert [p.mensagem for p in chamado.pedidos] == ["quero reembolso"]


@pytest.mark.parametrize(
    "email,caso",
    [
        ("diego.alves@exemplo.com", "nunca_acessou:diego.alves@exemplo.com"),
        ("gabi.costa.trabalho@exemplo.com", "email_diferente:V007"),
    ],
)
def test_qualquer_assunto_vai_para_o_caso_do_aluno(estado, email, caso):
    novo = conversar(estado, "quero reembolso", email)
    assert [c.excecao_id for c in novo.chamados] == [caso]


def test_sem_caso_aberto_cria_um_cartao_por_aluno(estado):
    novo = conversar(estado, "quero reembolso", "ana.souza@exemplo.com", "o link da aula ao vivo deu erro")
    assert [(c.excecao_id, len(c.pedidos)) for c in novo.chamados] == [(None, 2)]
    novo.conversa = Conversa()
    assert len(conversar(novo, "quero reembolso", "bruno.lima@exemplo.com").chamados) == 2


def test_dois_alunos_do_mesmo_caso_ficam_no_mesmo_cartao(estado):
    novo = conversar(estado, "sem acesso", "elisa.rocha@exemplo.com")
    novo.conversa = Conversa()
    novo = conversar(novo, "sem acesso", "fabio.nunes@exemplo.com")
    assert [c.excecao_id for c in novo.chamados] == [JANEIRO, JANEIRO]


def test_nao_identificado_so_e_juntado_na_mesma_conversa(estado):
    novo = conversar(estado, "xpto", "blá blá")
    assert len(novo.chamados) == 1
    assert len(conversar(novo, "sem acesso", "elisa.rocha@exemplo.com").chamados) == 1
    novo.conversa = Conversa()
    assert len(conversar(novo, "xpto").chamados) == 2


REEMBOLSO_BRUNO = {
    "tipo": "reembolso",
    "id_venda": "V002",
    "data_evento": "14/12/2026 09:40",
    "oferta": "Programa Anual 12x",
    "cliente": {"nome": "Bruno Lima", "email": "bruno.lima@exemplo.com", "telefone": "41999990002"},
}


def reembolsar_bruno(estado):
    corpo = {"estado": estado.model_dump(mode="json"), "payload": REEMBOLSO_BRUNO}
    return TestClient(app).post("/api/webhook/B", json=corpo).json()["estado"]


def test_reembolso_fecha_chamados_de_nivel_e_aula(estado):
    novo = conversar(
        estado, "qual é o meu nível?", "bruno.lima@exemplo.com", "o link da aula ao vivo deu erro"
    )
    assert [p.assunto for p in novo.chamados[0].pedidos] == ["Avaliação de nível atrasada", "Aula ao vivo"]
    depois = reembolsar_bruno(novo)
    assert depois["chamados"][0]["status"] == "concluido"
    [registro] = [r for r in depois["log"] if r["motivo"] == "aluno saiu do grupo"]
    assert registro["quem"] == "Automático" and "bruno.lima@exemplo.com" in registro["acao"]


def test_reembolso_mantem_pedido_financeiro_e_chamados_de_outros(estado):
    novo = conversar(estado, "qual é o meu nível?", "bruno.lima@exemplo.com", "quero reembolso")
    novo.conversa = Conversa()
    novo = conversar(novo, "não tem som na aula", "ana.souza@exemplo.com", "o link da aula ao vivo deu erro")
    bruno, *outros = reembolsar_bruno(novo)["chamados"]
    assert bruno["status"] == "aberto" and [p["assunto"] for p in bruno["pedidos"]] == ["Financeiro"]
    assert outros and all(c["status"] == "aberto" for c in outros)


def test_contrato_vencido_fecha_chamado_de_aula(estado):
    novo = conversar(estado, "meu nível", "leo.martins@exemplo.com", "não", "o link da aula ao vivo deu erro")
    assert novo.chamados[0].status == "aberto"
    novo, _ = resolver_automaticos(novo)
    assert novo.chamados[0].status == "concluido"
    assert novo.log[-1].motivo == "aluno saiu do grupo"


def test_leo_no_chat_entra_no_caso_de_renovacao():
    api = TestClient(app)
    estado = api.get("/api/seed").json()["estado"]
    for m in ("sem acesso", "leo.martins@exemplo.com"):
        r = api.post("/api/chat", json={"estado": estado, "mensagem": m}).json()
        estado = r["estado"]
    assert [c["excecao_id"] for c in estado["chamados"]] == ["renovacao:V012"]
    assert r["metricas"]["precisam_da_equipe"] == 5
    r = api.post(
        "/api/acao", json={"estado": estado, "excecao_id": "renovacao:V012", "acao": "oferecer_renovacao"}
    ).json()
    assert r["metricas"]["precisam_da_equipe"] == 4


def test_nao_entendeu_transfere_e_pode_ser_concluido(estado):
    novo = conversar(estado, "xpto blá")
    assert len(novo.chamados) == 1
    novo, _ = concluir_chamado(novo, 1)
    assert novo.chamados[0].status == "concluido"


def test_numeros_do_topo_acompanham_os_casos():
    api = TestClient(app)
    r = api.get("/api/seed").json()

    def numeros():
        m = r["metricas"]
        return (
            m["precisam_da_equipe"],
            m["resolvidos_automaticamente"],
            m["atendidos_pelo_assistente"],
            m["sem_precisar_da_equipe"],
        )

    def agir(**corpo):
        return api.post("/api/acao", json={"estado": r["estado"], **corpo}).json()

    def falar(*mensagens):
        resposta = r
        for m in mensagens:
            resposta = api.post("/api/chat", json={"estado": resposta["estado"], "mensagem": m}).json()
        return resposta

    assert numeros() == (5, 3, 0, 0)
    r = api.post("/api/webhook/C", json={"estado": r["estado"], "payload": WEBHOOK_C}).json()
    assert numeros() == (5, 4, 0, 0)  # compra nova se resolve sozinha
    r = falar("sem acesso", "elisa.rocha@exemplo.com")
    assert numeros() == (5, 4, 1, 0)  # entra no caso que já existe
    r = agir(excecao_id=JANEIRO, acao="cadastrar_oferta")
    assert numeros() == (5, 4, 1, 0)  # falta avisar a aluna
    r = agir(
        acao="responder_chamado", chamado_id=1, parametros={"mensagem": "Oi, Elisa! Seu acesso foi liberado."}
    )
    assert numeros() == (4, 4, 1, 0)  # resolvido por uma pessoa: não soma em "automaticamente"
    r["estado"].pop("conversa")
    r = falar("quero reembolso", "ana.souza@exemplo.com")
    assert numeros() == (5, 4, 2, 0)
    r = agir(acao="concluir_chamado", chamado_id=r["estado"]["chamados"][-1]["id"])
    assert numeros() == (4, 4, 2, 0)
    for x in list(r["excecoes"]):  # resolver um por um diminui de um em um, até zerar
        antes = r["metricas"]["precisam_da_equipe"]
        acao = "acesso_legitimo" if x["tipo"] == "membro_sem_venda" else x["acoes"][0]["id"]
        r = agir(excecao_id=x["id"], acao=acao)
        assert r["metricas"]["precisam_da_equipe"] == antes - 1
    assert numeros() == (0, 4, 2, 0)


def test_conversas_contam_uma_vez_e_chamado_tira_do_sem_equipe(estado):
    def contagem(e):
        return e.conversas_total, e.conversas_sem_equipe

    novo = conversar(estado, "oi")
    assert contagem(novo) == (1, 0)  # começou, mas ainda não resolveu nada
    novo = conversar(novo, "quais as próximas aulas ao vivo?", "quanto custa o curso?")
    assert contagem(novo) == (1, 1)  # duas respostas, uma conversa
    com_equipe = conversar(novo, "falar com atendente")
    assert contagem(com_equipe) == (1, 0)
    assert contagem(conversar(com_equipe, "quanto custa o curso?")) == (1, 0)  # já abriu chamado
    novo.conversa = Conversa()
    assert contagem(conversar(novo, "meu nível", "karen.dias@exemplo.com")) == (2, 2)


def test_api_de_ponta_a_ponta():
    api = TestClient(app)
    r = api.get("/api/seed").json()
    # Ao abrir do zero, os reembolsos e o contrato vencido já foram resolvidos.
    assert [(x["quem"], x["acao"].split()[1]) for x in r["estado"]["log"]] == [
        ("Automático", "carla.mendes@exemplo.com"),
        ("Automático", "julia.ramos@exemplo.com"),
        ("Automático", "leo.martins@exemplo.com"),
    ]
    assert r["metricas"] == {
        "precisam_da_equipe": 5,
        "resolvidos_automaticamente": 3,
        "atendidos_pelo_assistente": 0,
        "sem_precisar_da_equipe": 0,
    }
    r = api.post("/api/webhook/C", json={"estado": r["estado"], "payload": WEBHOOK_C}).json()
    assert (
        r["automaticos"] == ["Acesso de Nina liberado automaticamente."]
        and r["metricas"]["precisam_da_equipe"] == 5
    )
    reembolso = {**WEBHOOK_C, "status": "refunded"}
    r = api.post("/api/webhook/C", json={"estado": r["estado"], "payload": reembolso}).json()
    assert r["automaticos"] == ["Acesso de Nina removido automaticamente."]
    r = api.post("/api/conciliar", json={"estado": r["estado"]}).json()
    assert r["automaticos"] == []
    r = api.post(
        "/api/acao",
        json={"estado": r["estado"], "excecao_id": "email_diferente:V007", "acao": "recusar_vinculo"},
    ).json()
    assert r["automaticos"] == ["Acesso de Gabi liberado automaticamente."]


def test_api_erros():
    api = TestClient(app)
    estado = api.get("/api/seed").json()["estado"]
    r = api.post("/api/webhook/A", json={"estado": estado, "payload": {}})
    assert r.status_code == 400 and "Faltou" in r.json()["erro"]
    r = api.post("/api/chat", json={"estado": {"velho": 1}, "mensagem": "oi"})
    assert r.status_code == 422 and r.json()["estado_invalido"]


@pytest.mark.parametrize("resposta,pendente", [("Sim, consegui!", False), ("Ainda preciso de ajuda", True)])
def test_retorno_da_elisa(estado, resposta, pendente):
    antes = conversar(estado, "sem acesso", "elisa.rocha@exemplo.com")
    depois, _ = executar_acao(antes, JANEIRO, "cadastrar_oferta")
    assert depois.acessos_em_lote == [3]
    assert not depois.conversa.confirmar_acesso
    assert depois.conversa.mensagens == antes.conversa.mensagens
    depois, _ = responder_chamado(depois, 1, depois.chamados[0].rascunho)
    assert depois.conversa.mensagens[-1].de == "equipe"
    assert depois.conversa.confirmar_acesso and "Conseguiu entrar?" in ultima(depois)
    final = conversar(depois, resposta)
    assert not final.conversa.confirmar_acesso
    assert any(c.status == "aberto" for c in final.chamados) == pendente


def test_retorno_nao_aparece_para_outro_aluno(estado):
    antes = conversar(estado, "sem acesso", "elisa.rocha@exemplo.com")
    antes.conversa = Conversa()
    depois, _ = executar_acao(antes, JANEIRO, "cadastrar_oferta")
    depois, _ = responder_chamado(depois, 1, "Oi, Elisa!")
    assert not depois.conversa.mensagens


def test_triagem_opcional(monkeypatch, estado):
    monkeypatch.setattr("app.agente.sugerir_assunto", lambda texto: "precos")
    novo = conversar(estado, "quanto preciso investir por ano?")
    assert novo.conversa.intencao == "precos"
    assert not novo.log


def test_ia_indisponivel(monkeypatch, estado):
    def falha(*args, **kwargs):
        raise TimeoutError()

    monkeypatch.setenv("OLLAMA_MODEL", "teste")
    monkeypatch.setattr("app.triagem.urlopen", falha)
    assert conversar(estado, "mensagem desconhecida").chamados


def test_oferta_com_contrato_expirado_nao_confirma_acesso(estado):
    venda = next(v for v in estado.vendas if v.id_venda == "V005")
    venda.data = date(2024, 11, 23)
    antes = conversar(estado, "sem acesso", venda.email_compra)
    depois, _ = executar_acao(antes, JANEIRO, "cadastrar_oferta")
    assert depois.acessos_em_lote == [2]
    assert not depois.conversa.confirmar_acesso
    assert depois.chamados[0].status == "aberto"


def test_ia_so_aceita_assuntos_permitidos(monkeypatch):
    import json
    from io import BytesIO

    from app.triagem import sugerir_assunto

    monkeypatch.setenv("OLLAMA_MODEL", "teste")
    for assunto in ("financeiro", "liberar"):
        resposta = json.dumps({"response": json.dumps({"assunto": assunto})})
        monkeypatch.setattr(
            "app.triagem.urlopen", lambda *a, resposta=resposta, **kw: BytesIO(resposta.encode())
        )
        assert sugerir_assunto("mensagem") == (assunto if assunto == "financeiro" else None)


def test_guia_e_atendimento_individual(estado):
    guia = conversar(estado, "Posso começar do básico?")
    assert "20 minutos" in ultima(guia)
    assert any("Guia" in p.fonte for p in guia.conversa.raciocinio)
    assert not guia.chamados
    assert (
        conversar(estado, "Paguei e não consigo entrar, qual email devo usar?").conversa.etapa
        == "aguardando_email"
    )


def test_campanha_conhecida_e_produto_desconhecido(estado):
    from app.operacao import CAMPANHA, importar_campanha

    n = len(estado.ofertas)
    importar_campanha(estado, dict(CAMPANHA, produto="desconhecido"))
    assert len(estado.ofertas) == n
    importar_campanha(estado, CAMPANHA)
    importar_campanha(estado, CAMPANHA)
    assert len(estado.ofertas) == n + 1
    assert estado.ofertas[-1].preco == "6x de R$ 219,00"
    importar_campanha(estado, dict(CAMPANHA, parcelas=4))
    assert estado.ofertas[-1].preco == "4x de R$ 219,00"


def test_relatorio_separa_datas_ausentes(estado):
    from app.operacao import relatorio

    assert not any(linha["semana"] for linha in relatorio(estado))
    venda = next(v for v in estado.vendas if v.id_venda == "V002")
    venda.status, venda.data_reembolso = "reembolsada", date(2026, 12, 14)
    assert [linha["id"] for linha in relatorio(estado) if linha["semana"]] == ["V002"]


def test_aluno_pode_preferir_o_basico(estado):
    novo = conversar(estado, "quero avaliação", "diego.alves@exemplo.com", "prefiro ficar no básico")
    assert novo.conversa.etapa == "inicio"
    assert not any(p.email.startswith("diego.") and p.status == "aguardando" for p in novo.fila_nivel)


def test_resposta_editada_nao_duplica_e_preserva_financeiro(estado):
    from app.base import ErroDeNegocio

    antes = conversar(estado, "sem acesso", "elisa.rocha@exemplo.com", "quero reembolso")
    depois, _ = executar_acao(antes, JANEIRO, "cadastrar_oferta")
    with pytest.raises(ErroDeNegocio):
        responder_chamado(depois, 1, "   ")
    final, _ = responder_chamado(depois, 1, "Oi, Elisa! Tudo certo?")
    assert final.conversa.mensagens[-1].texto == "Oi, Elisa! Tudo certo?"
    assert final.chamados[0].status == "aberto"
    assert final.chamados[0].pedidos[0].assunto == "Financeiro"
    with pytest.raises(ErroDeNegocio):
        responder_chamado(final, 1, "Duplicada")


def test_reembolso_antes_do_envio_invalida_rascunho(estado):
    antes = conversar(estado, "sem acesso", "elisa.rocha@exemplo.com")
    depois, _ = executar_acao(antes, JANEIRO, "cadastrar_oferta")
    next(v for v in depois.vendas if v.id_venda == "V005").status = "reembolsada"
    final, _ = resolver_automaticos(depois)
    assert not final.chamados[0].rascunho
    assert final.chamados[0].status == "aberto"
    assert not final.conversa.confirmar_acesso


def test_resumo_de_remocoes_e_data_do_evento_b():
    api = TestClient(app)
    dados = api.get("/api/seed").json()
    linhas = dados["relatorio"]
    assert sum(linha["removido"] for linha in linhas) == 3
    assert not any(linha["semana"] for linha in linhas)
    assert next(linha for linha in linhas if linha["id"] == "V010")["data"] == "2026-11-28"
    estado = dados["estado"]
    next(v for v in estado["vendas"] if v["id_venda"] == "V010")["data_reembolso"] = None
    antigo = api.post("/api/conciliar", json={"estado": estado}).json()
    assert antigo["relatorio"] == linhas


def test_reembolso_sem_remocao_nao_inflaciona_resumo(estado):
    from app.operacao import relatorio

    assert not any(linha["removido"] for linha in relatorio(estado))


def test_lancamento_usa_nome_informado():
    api = TestClient(app)
    estado = api.get("/api/seed").json()["estado"]
    dados = api.post("/api/catalogo", json={"estado": estado, "nome": "  Férias de julho  "}).json()
    assert dados["estado"]["ofertas"][-1]["oferta"] == "Férias de julho"


@pytest.mark.parametrize("nome", ["   ", "Programa Anual", "oferta janeiro"])
def test_lancamento_preserva_ofertas_e_vendas_pendentes(nome):
    api = TestClient(app)
    estado = api.get("/api/seed").json()["estado"]
    assert api.post("/api/catalogo", json={"estado": estado, "nome": nome}).status_code == 400
