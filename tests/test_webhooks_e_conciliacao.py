from datetime import date

import pytest

from api.index import SEED
from app.acoes import executar_acao, resolver_automaticos
from app.base import ErroDeNegocio, achar_membro, limpar_telefone, somar_meses
from app.conciliacao import calcular_metricas, conciliar
from app.webhooks import aplicar_evento, normalizar
from tests.exemplos import WEBHOOK_A, WEBHOOK_B, WEBHOOK_C

JANEIRO = "oferta_nao_cadastrada:Oferta Janeiro"


@pytest.fixture
def estado():
    return SEED.model_copy(deep=True)


# --- webhooks ---


def test_normaliza_a():
    n = normalizar("A", WEBHOOK_A)
    assert (n.id_venda, n.evento, n.email, n.telefone) == (
        "V005",
        "aprovada",
        "elisa.rocha@exemplo.com",
        "5541999990005",
    )
    assert n.data == "2026-11-23T14:02:11-03:00"


def test_normaliza_b():
    n = normalizar("B", WEBHOOK_B)
    assert (n.evento, n.data, n.telefone) == ("reembolsada", "2026-11-28T10:15:00-03:00", "5541999990010")


def test_normaliza_c_converte_utc_para_brasilia():
    n = normalizar("C", WEBHOOK_C)
    assert n.data == "2026-12-14T22:30:00-03:00"
    assert (n.email, n.telefone) == ("nina.castro@exemplo.com", "5541999990013")


@pytest.mark.parametrize(
    "plataforma,payload",
    [
        ("A", {}),
        ("A", {"data": "texto"}),
        ("A", {**WEBHOOK_A, "event": "OUTRO"}),
        ("B", {**WEBHOOK_B, "data_evento": "2026-11-28"}),
        ("B", {**WEBHOOK_B, "cliente": None}),
        ("C", {**WEBHOOK_C, "customer_email": "sem-arroba"}),
        ("C", {**WEBHOOK_C, "status": []}),
        ("Z", {}),
    ],
)
def test_payload_ruim_vira_erro_claro(plataforma, payload):
    with pytest.raises(ErroDeNegocio):
        normalizar(plataforma, payload)


def test_telefone():
    assert limpar_telefone("55 99999-0010") == "5555999990010"  # DDD 55, sem DDI
    assert limpar_telefone(None) is None


def test_webhook_repetido_nao_muda_nada(estado):
    um, _ = aplicar_evento(estado, normalizar("C", WEBHOOK_C))
    dois, frase = aplicar_evento(um, normalizar("C", WEBHOOK_C))
    assert "repetido" in frase and dois == um
    assert len(um.vendas) == 13 and len(estado.vendas) == 12


def test_webhook_a_completa_venda_sem_duplicar(estado):
    novo, _ = aplicar_evento(estado, normalizar("A", WEBHOOK_A))
    assert len(novo.vendas) == 12
    assert next(v for v in novo.vendas if v.id_venda == "V005").telefone == "5541999990005"


def test_aprovacao_atrasada_nao_desfaz_reembolso(estado):
    novo, _ = aplicar_evento(estado, normalizar("C", {**WEBHOOK_C, "status": "refunded"}))
    novo, _ = aplicar_evento(novo, normalizar("C", WEBHOOK_C))
    assert novo.vendas[-1].status == "reembolsada"


# --- conciliação ---


def test_casos_dos_anexos(estado):
    excecoes = conciliar(estado)
    assert {e.id for e in excecoes} == {
        JANEIRO,
        "email_diferente:V007",
        "reembolsado_com_acesso:V003",
        "reembolsado_com_acesso:V010",
        "contrato_vencido:V012",
        "membro_sem_venda:marcos.vieira@exemplo.com",
        "nunca_acessou:diego.alves@exemplo.com",
    }
    assert [a.nome for a in excecoes[0].alunos] == ["Elisa Rocha", "Fábio Nunes", "Helena Prado"]


def test_cadastrar_oferta_libera_todos(estado):
    novo, _ = executar_acao(estado, JANEIRO, "cadastrar_oferta", {"duracao_meses": "12"})
    for nome in ("elisa.rocha", "fabio.nunes", "helena.prado"):
        assert achar_membro(novo, f"{nome}@exemplo.com").grupos == ["Alunos"]
    assert len(conciliar(novo)) == 6  # quem acabou de entrar não vira "nunca acessou"
    assert (
        calcular_metricas(novo, conciliar(novo)).resolvidos_automaticamente == 0
    )  # foi uma pessoa que resolveu
    assert len(estado.ofertas) == 2  # o estado original não muda


@pytest.mark.parametrize("parametros", [{"duracao_meses": "abc"}, {"duracao_meses": 0}, {"grupo": " "}])
def test_cadastro_invalido(estado, parametros):
    with pytest.raises(ErroDeNegocio):
        executar_acao(estado, JANEIRO, "cadastrar_oferta", parametros)


def test_vincular_e_recusar_email(estado):
    novo, _ = executar_acao(estado, "email_diferente:V007", "vincular")
    assert not any("gabi" in e.id or "V007" in e.id for e in conciliar(novo))
    recusado, _ = executar_acao(estado, "email_diferente:V007", "recusar_vinculo")
    ids = {e.id for e in conciliar(recusado)}
    assert {"pago_sem_acesso:V007", "membro_sem_venda:gabi.costa.trabalho@exemplo.com"} <= ids


def test_automatico_resolve_seguros_e_nao_toca_nos_duvidosos(estado):
    novo, frases = resolver_automaticos(estado)
    for nome in ("carla.mendes", "julia.ramos", "leo.martins"):
        assert achar_membro(novo, f"{nome}@exemplo.com").grupos == []
    assert "Acesso de Carla removido automaticamente." in frases and len(frases) == 3
    assert {r.quem for r in novo.log} == {"Automático"}
    assert [r.motivo for r in novo.log] == [
        "venda V003 reembolsada",
        "venda V010 reembolsada",
        "contrato da venda V012 vencido",
    ]
    assert {e.tipo for e in conciliar(novo)} == {
        "oferta_nao_cadastrada",
        "email_diferente",
        "renovacao",
        "membro_sem_venda",
        "nunca_acessou",
    }
    assert resolver_automaticos(novo) == (novo, [])  # rodar de novo não repete nada


def test_contrato_vencido_remove_sozinho_e_abre_renovacao(estado):
    assert "renovacao:V012" not in {e.id for e in conciliar(estado)}  # só depois de encerrar o acesso
    novo, _ = resolver_automaticos(estado)
    caso = next(e for e in conciliar(novo) if e.id == "renovacao:V012")
    assert caso.requer_confirmacao and [a.rotulo for a in caso.acoes] == ["Oferecer renovação"]
    feito, _ = executar_acao(novo, caso.id, "oferecer_renovacao")
    assert caso.id not in {e.id for e in conciliar(feito)}
    assert feito.log[-1].quem == "atendente" and achar_membro(feito, "leo.martins@exemplo.com").grupos == []


def test_quem_renovou_nao_recebe_oferta_de_renovacao(estado):
    novo, _ = resolver_automaticos(estado)
    novo, _ = aplicar_evento(
        novo,
        normalizar(
            "C", {**WEBHOOK_C, "customer_email": "leo.martins@exemplo.com", "customer_name": "Leo Martins"}
        ),
    )
    novo, frases = resolver_automaticos(novo)
    assert frases == ["Acesso de Leo liberado automaticamente."]
    assert not any(e.tipo == "renovacao" for e in conciliar(novo))


def test_compra_nova_libera_sozinha(estado):
    novo, _ = aplicar_evento(estado, normalizar("C", WEBHOOK_C))
    novo, frases = resolver_automaticos(novo)
    assert "Acesso de Nina liberado automaticamente." in frases
    assert achar_membro(novo, "nina.castro@exemplo.com").grupos == ["Alunos"]


@pytest.mark.parametrize(
    "mudanca",
    [
        {"item_name": "Oferta Relâmpago"},  # oferta não cadastrada
        {
            "customer_email": "marcos.vieira.pessoal@exemplo.com",
            "customer_name": "Marcos Vieira",
        },  # e-mail diferente
    ],
)
def test_compra_nova_duvidosa_espera_pessoa(estado, mudanca):
    payload = {**WEBHOOK_C, **mudanca}
    novo, _ = aplicar_evento(estado, normalizar("C", payload))
    novo, frases = resolver_automaticos(novo)
    assert not any("liberado" in f for f in frases)
    assert achar_membro(novo, payload["customer_email"].lower()) is None


def test_toda_acao_oferecida_funciona_e_fecha_a_excecao(estado):
    for inicial in (estado, resolver_automaticos(estado)[0]):  # antes e depois da automação
        for e in conciliar(inicial):
            for a in e.acoes:
                novo, _ = executar_acao(inicial, e.id, a.id)
                assert e.id not in {x.id for x in conciliar(novo)}
                assert len(novo.log) > len(inicial.log)


def test_acao_fora_do_caso_e_recusada(estado):
    with pytest.raises(ErroDeNegocio):
        executar_acao(estado, "email_diferente:V007", "remover")
    with pytest.raises(ErroDeNegocio):
        executar_acao(estado, "nao_existe", "remover")


def test_somar_meses():
    assert somar_meses(date(2025, 11, 10), 12) == date(2026, 11, 10)
    assert somar_meses(date(2027, 8, 31), 6) == date(2028, 2, 29)


@pytest.mark.parametrize(
    ("parametros", "preco"),
    [
        ({}, "preço a confirmar"),
        ({"preco": ""}, "preço a confirmar"),
        ({"preco": "R$ 1.497,00", "pagamento": "vista"}, "R$ 1.497 à vista"),
        ({"preco": "999,90"}, "R$ 999,90 à vista"),
        ({"preco": "R$ 1.000,00", "pagamento": "parcelado", "parcelas": "12"}, "12x de R$ 83,33"),
        ({"preco": "1497", "pagamento": "parcelado", "parcelas": 12}, "12x de R$ 124,75"),
        ({"preco": "10,01", "pagamento": "parcelado", "parcelas": 2}, "2x de R$ 5,01"),
    ],
)
def test_preco_da_oferta(estado, parametros, preco):
    novo, _ = executar_acao(estado, JANEIRO, "cadastrar_oferta", parametros)
    assert novo.ofertas[-1].preco == preco


@pytest.mark.parametrize(
    "parametros",
    [
        {"grupo": "Grupo inexistente"},
        {"duracao_meses": "1e1"},
        {"duracao_meses": "12.0"},
        {"duracao_meses": "61"},
        {"pagamento": "parcelado", "preco": "1000"},
        {"pagamento": "parcelado", "preco": "1000", "parcelas": 1},
        {"pagamento": "parcelado", "preco": "", "parcelas": "12"},
        {"preco": "desconhecido"},
        {"preco": "R$ 0,00"},
    ],
)
def test_cadastro_invalido_nao_libera_acessos(estado, parametros):
    with pytest.raises(ErroDeNegocio):
        executar_acao(estado, JANEIRO, "cadastrar_oferta", parametros)
    assert not achar_membro(estado, "elisa.rocha@exemplo.com")


def test_grupos_disponiveis_na_comunidade(estado):
    estado.membros[0].grupos.append("Conversação")
    caso = next(x for x in conciliar(estado) if x.id == JANEIRO)
    assert caso.dados["grupos"] == ["Alunos", "Conversação"]
    assert caso.dados["grupo"] == "Alunos"
    novo, _ = executar_acao(estado, JANEIRO, "cadastrar_oferta", {"grupo": "Conversação"})
    assert achar_membro(novo, "elisa.rocha@exemplo.com").grupos == ["Conversação"]
