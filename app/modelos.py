"""Modelos de dados. O `Estado` inteiro vai e volta em cada requisição (API sem estado)."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Plataforma = Literal["A", "B", "C"]
Quem = Literal["agente", "Automático", "atendente"]


class Modelo(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Venda(Modelo):
    id_venda: str
    data: date
    nome: str = ""
    email_compra: str
    telefone: str | None = None
    plataforma: Plataforma
    oferta: str
    status: Literal["aprovada", "reembolsada"]
    data_reembolso: date | None = None
    # E-mail que o aluno usa na comunidade, quando é diferente do e-mail da compra.
    email_comunidade: str | None = None

    @property
    def email_acesso(self) -> str:
        return self.email_comunidade or self.email_compra


class Oferta(Modelo):
    oferta: str
    preco: str = "preço a confirmar"
    grupo: str
    duracao_meses: int = Field(ge=1, le=60)


class Membro(Modelo):
    email: str
    grupos: list[str] = []
    nivel: str | None = None
    ultimo_acesso: date | None = None  # None = nunca acessou
    entrou_em: date | None = None


class PedidoNivel(Modelo):
    email: str
    pediu_em: date | None = None
    autoavaliacao: str = ""
    status: str


class Aula(Modelo):
    titulo: str
    nivel: str
    quando: str
    link: str


class RegistroLog(Modelo):
    id: int
    data_hora: str
    quem: Quem
    acao: str
    motivo: str
    resolveu_sozinho: bool = False
    venda_removida: str | None = None


class Pedido(Modelo):
    """Um pedido de ajuda do aluno, com um resumo pronto para a atendente."""

    assunto: str
    resumo: str
    mensagem: str = ""  # nas palavras do aluno; vazio quando foi a equipe que abriu
    do_caso: bool = False  # resolver o caso ligado também resolve este pedido?


class Chamado(Modelo):
    """Tudo o que um aluno pediu e ainda espera uma pessoa. Cada aluno tem no máximo um aberto."""

    id: int
    aluno: str
    pedidos: list[Pedido]
    excecao_id: str | None = None  # caso já aberto em que os pedidos aparecem
    status: Literal["aberto", "concluido"] = "aberto"
    criado_em: str
    retorno_venda: str | None = None
    rascunho: str = ""
    mensagem_original: str = ""
    resposta_enviada: str = ""


class Mensagem(Modelo):
    de: Literal["aluno", "agente", "equipe"]
    texto: str = Field(max_length=2000)
    hora: str


class Passo(Modelo):
    """Um passo do raciocínio do agente, mostrado ao lado do chat."""

    fonte: str
    achado: str
    tipo: Literal["ok", "alerta", "decisao"] = "ok"


class Conversa(Modelo):
    etapa: Literal["inicio", "aguardando_email", "aguardando_identificacao", "aguardando_fila"] = "inicio"
    intencao: str | None = None
    email: str | None = None
    tentativas: int = 0
    chamado_id: int | None = None
    confirmar_acesso: bool = False
    resolvida_sem_equipe: bool = False
    mensagens: list[Mensagem] = []
    raciocinio: list[Passo] = []


class Estado(Modelo):
    vendas: list[Venda]
    ofertas: list[Oferta]
    membros: list[Membro]
    fila_nivel: list[PedidoNivel]
    aulas: list[Aula] = []
    log: list[RegistroLog] = []
    chamados: list[Chamado] = []
    eventos_processados: list[str] = []
    vinculos_recusados: list[str] = []
    excecoes_tratadas: list[str] = []
    acessos_em_lote: list[int] = []
    conversas_total: int = 0
    conversas_sem_equipe: int = 0
    conversa: Conversa = Conversa()


class VendaNormalizada(Modelo):
    """Formato único: é nisto que os webhooks A, B e C se transformam."""

    id_venda: str = Field(min_length=1)
    plataforma: Plataforma
    evento: Literal["aprovada", "reembolsada"]
    data: str
    oferta: str = Field(min_length=1)
    nome: str
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    telefone: str | None = None


class AlunoAfetado(Modelo):
    nome: str
    email: str
    id_venda: str | None = None


class Acao(Modelo):
    id: str
    rotulo: str
    principal: bool = False


class Excecao(Modelo):
    id: str
    tipo: str
    titulo: str
    alunos: list[AlunoAfetado]
    explicacao: str
    sugestao: str
    confianca: Literal["alta", "média", "baixa"]
    requer_confirmacao: bool
    acoes: list[Acao]
    dados: dict[str, Any] = {}


class Metricas(Modelo):
    precisam_da_equipe: int
    resolvidos_automaticamente: int
    atendidos_pelo_assistente: int  # conversas no chat
    sem_precisar_da_equipe: int  # dessas, as resolvidas sem abrir chamado


# --- Entradas da API ---


class EntradaWebhook(Modelo):
    estado: Estado
    payload: dict[str, Any]


class EntradaConciliar(Modelo):
    estado: Estado


class EntradaCampanha(EntradaConciliar):
    nome: str | None = Field(default=None, max_length=80)


class EntradaAcao(Modelo):
    estado: Estado
    acao: str
    excecao_id: str | None = None
    chamado_id: int | None = None
    parametros: dict[str, Any] = {}


class EntradaChat(Modelo):
    estado: Estado
    mensagem: str = Field(min_length=1, max_length=1000)
