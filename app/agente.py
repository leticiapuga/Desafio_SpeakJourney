"""Conduz a conversa, consulta a situação do aluno e encaminha o que depende da equipe."""

from __future__ import annotations

import re

from app.acoes import AULA_AO_VIVO, NAO_IDENTIFICADO, NIVEL_ATRASADO, abrir_chamado
from app.base import (
    HOJE,
    achar_membro,
    achar_oferta,
    agora,
    data_br,
    liberar_acesso,
    limpar_email,
    limpar_telefone,
    membro_parecido,
    nome_do_aluno,
    registrar,
    sem_acento,
    vencimento,
    venda_vencida,
    vendas_do_email,
)
from app.conciliacao import conciliar
from app.modelos import Estado, Mensagem, Passo, Pedido, PedidoNivel, Venda
from app.triagem import (
    NOMES_INTENCAO,
    consultar_guia,
    detectar_intencao,
    sugerir_assunto,
)

DIAS_DE_ESPERA_PARA_PRIORIDADE = 30

MENU = "Posso ajudar com *acesso à comunidade*, *seu nível de inglês*, *aulas ao vivo* e *pagamentos*. O que você precisa?"


def _extrair_email(mensagem: str) -> str | None:
    achado = re.search(r"[\w.+\-]+@[\w\-]+(?:\.[\w\-]+)+", mensagem)
    return limpar_email(achado.group()) if achado else None


def _sem_email(mensagem: str) -> str:
    """Tira o e-mail antes de ler o assunto: ele pode conter palavras como "aula"."""
    return sem_acento(re.sub(r"\S+@\S+", " ", mensagem)).strip()


def _mascarar(email: str) -> str:
    local, dominio = email.split("@")
    return f"{local[0]}***{local[-1]}@{dominio}"


class Atendimento:
    """Uma rodada da conversa: recebe o estado (já copiado) e a mensagem, e escreve as respostas nele."""

    def __init__(self, estado: Estado, mensagem: str):
        self.estado = estado
        self.conversa = estado.conversa
        self.mensagem = mensagem.strip()
        self.texto = ""  # mensagem sem e-mail, sem acento e em minúsculas
        self.conversa.raciocinio = []

    # --- utilidades ---

    def dizer(self, texto: str) -> None:
        self.conversa.mensagens.append(Mensagem(de="agente", texto=texto, hora=agora()[-5:]))

    def passo(self, fonte: str, achado: str, tipo: str = "ok") -> None:
        self.conversa.raciocinio.append(Passo(fonte=fonte, achado=achado, tipo=tipo))

    def decidir(self, decisao: str) -> None:
        self.passo("Decisão", decisao, "decisao")

    def pedido_original(self) -> str:
        """A mensagem em que o aluno disse o que queria. A última costuma ser só o e-mail."""
        textos = [m.texto for m in reversed(self.conversa.mensagens) if m.de == "aluno"]
        do_assunto = [t for t in textos if detectar_intencao(_sem_email(t)) == self.conversa.intencao]
        com_texto = [t for t in textos if _sem_email(t)]
        return (do_assunto or com_texto or textos)[0]

    def resolver(self, decisao: str) -> None:
        self.decidir(decisao)
        c = self.conversa
        c.etapa, c.tentativas = "inicio", 0
        if c.chamado_id is None and not c.resolvida_sem_equipe:
            c.resolvida_sem_equipe = True
            self.estado.conversas_sem_equipe += 1

    def transferir(
        self, assunto: str, resumo: str, excecao_id: str | None = None, mensagem: str | None = None
    ) -> None:
        """`excecao_id`: o caso que, resolvido, também resolve este pedido."""
        c = self.conversa
        aluno = c.email or NAO_IDENTIFICADO
        pedido = Pedido(
            assunto=assunto,
            resumo=resumo,
            mensagem=mensagem or self.pedido_original(),
            do_caso=excecao_id is not None,
        )
        chamado, situacao = abrir_chamado(self.estado, aluno, pedido, excecao_id, c.chamado_id)
        c.chamado_id = chamado.id
        if c.resolvida_sem_equipe:  # acabou precisando de gente
            c.resolvida_sem_equipe = False
            self.estado.conversas_sem_equipe -= 1
        if situacao == "novo":
            registrar(self.estado, "agente", f"Transferiu para a equipe: {aluno}", f"{assunto}. {resumo}")
        elif situacao == "anexado":
            registrar(
                self.estado,
                "agente",
                f"Juntou uma mensagem ao chamado nº {chamado.id}: {aluno}",
                f"{assunto}. {resumo}",
            )
        self.decidir(f"Transferir para uma pessoa, com resumo pronto (chamado nº {chamado.id}).")
        self.dizer(
            {
                "novo": f"Passei seu caso para a nossa equipe com tudo anotado (chamado nº {chamado.id}). Você não vai precisar explicar de novo.",
                "anexado": f"Juntei sua mensagem ao seu caso, que já está com a nossa equipe (chamado nº {chamado.id}).",
                "repetido": f"Seu caso já está com a nossa equipe (chamado nº {chamado.id}). Eles continuam de onde paramos.",
            }[situacao]
        )
        c.etapa, c.tentativas = "inicio", 0

    def pedir_email(self, pergunta: str) -> None:
        self.conversa.etapa = "aguardando_email"
        self.decidir("Pedir o e-mail para consultar os dados reais.")
        self.dizer(pergunta)

    # --- entrada ---

    def atender(self) -> None:
        c = self.conversa
        if not c.mensagens:
            self.estado.conversas_total += 1
        c.mensagens.append(Mensagem(de="aluno", texto=self.mensagem, hora=agora()[-5:]))
        email = _extrair_email(self.mensagem)
        self.texto = _sem_email(self.mensagem)
        intencao = detectar_intencao(self.texto)
        if c.etapa == "inicio" and not c.confirmar_acesso and not email:
            artigo = consultar_guia(self.texto)
            if artigo:
                self.passo("Guia de atendimento · simulação", artigo["titulo"])
                self.dizer(artigo["texto"])
                return self.resolver("Orientação consultada no guia da escola.")
        if intencao == "outros" and not c.confirmar_acesso and c.etapa == "inicio" and not c.intencao:
            sugestao = sugerir_assunto(self.texto)
            if sugestao and sugestao != "outros":
                self.passo("IA local", f"Assunto sugerido: {NOMES_INTENCAO[sugestao]}")
                intencao = sugestao
        if c.confirmar_acesso:
            c.confirmar_acesso = False
            if not email and re.fullmatch(
                r"(sim|sim,? consegui|consegui|deu certo|entrei|funcionou)( entrar)?[!., ]*(obrigad[oa]|valeu)?[!. ]*",
                self.texto,
            ):
                self.decidir("Aluno confirmou que entrou.")
                return self.dizer("Que bom que deu certo! Boas aulas. Se precisar, estou por aqui.")
            if not email and re.match(
                r"^(nao (preciso|quero) (mais )?(de )?ajuda|ja consegui|agora (sim|foi|deu certo))\b",
                self.texto,
            ):
                self.decidir("Aluno encerrou o atendimento.")
                return self.dizer("Tudo bem! Se precisar, é só chamar. Boas aulas!")
            if not email and re.match(
                r"^(nao\b|ainda (nao|preciso|estou sem acesso)|continuo sem acesso|continua (dando erro|sem funcionar)|segue sem acesso)",
                self.texto,
            ):
                self.dizer(
                    "Obrigada por avisar. O acesso consta como ativo, mas você ainda não conseguiu entrar. Vou pedir ajuda à equipe."
                )
                return self.transferir(
                    "Acesso ainda indisponível",
                    "Acesso liberado, mas o aluno ainda não conseguiu entrar.",
                    mensagem=self.mensagem,
                )
        if email:
            c.email = email
            self.passo("Mensagem", f"E-mail informado: {email}")

        # "Sim, quero entrar" responde à pergunta da fila: não é um pedido de acesso.
        aceitou_fila = re.match(r"(sim|quero|pode|claro)\b", self.texto)
        if (
            c.etapa == "aguardando_fila"
            and not email
            and (aceitou_fila or intencao in ("outros", "agradecimento", "meu_nivel"))
        ):
            return self.responder_fila()

        esperando = c.etapa in ("aguardando_email", "aguardando_identificacao")
        if esperando and c.intencao and intencao in ("outros", "saudacao", "agradecimento", c.intencao):
            self.passo("Intenção", f"Continua o assunto: {NOMES_INTENCAO[c.intencao].lower()}")
            if email:
                if c.etapa == "aguardando_email":
                    c.tentativas = 0
                return self.seguir()
            return self.identificar() if c.etapa == "aguardando_identificacao" else self.cobrar_email()

        # E-mail solto, sem assunto: usa o assunto anterior, se houver.
        if email and intencao in ("outros", "saudacao") and c.intencao:
            intencao = c.intencao
        self.passo("Intenção", NOMES_INTENCAO[intencao])

        if intencao == "saudacao":
            self.decidir("Mostrar no que posso ajudar.")
            return self.dizer(f"Oi! Sou o assistente virtual da escola. {MENU}")
        if intencao == "agradecimento":
            self.decidir("Encerrar com gentileza.")
            return self.dizer("Por nada! Se precisar, é só chamar. Bons estudos!")
        if intencao == "outros":
            if email:
                self.decidir("Tenho o e-mail, mas falta o assunto: perguntar.")
                return self.dizer(f"Anotei seu e-mail. {MENU}")
            self.dizer("Não tenho certeza se entendi, e prefiro não arriscar uma resposta errada.")
            return self.transferir(
                "Mensagem não entendida",
                "O assistente não entendeu e preferiu não arriscar.",
                mensagem=self.mensagem,
            )
        if intencao == "humano":
            self.dizer("Claro!")
            anterior = NOMES_INTENCAO[c.intencao].lower() if c.intencao else "nenhum"
            # Ainda é a mesma falta de acesso? Então resolver o caso aberto atende este pedido também.
            atual = next(
                (x for x in self.estado.chamados if x.id == c.chamado_id and x.status == "aberto"), None
            )
            mesmo_caso = atual.excecao_id if atual and c.intencao in ("sem_acesso", "grupo_errado") else None
            return self.transferir(
                "Pediu atendimento humano", f"Assunto anterior: {anterior}.", mesmo_caso, self.mensagem
            )

        c.intencao, c.etapa, c.tentativas = intencao, "inicio", 0
        self.seguir()

    def seguir(self) -> None:
        """Encaminha para o roteiro da intenção atual."""
        intencao = self.conversa.intencao
        if intencao == "aula_ao_vivo":
            return self.aula_ao_vivo()
        if intencao == "precos":
            return self.precos()
        if not self.conversa.email:
            return self.pedir_email(
                {
                    "meu_nivel": "Vou consultar seu nível. Qual é o seu e-mail cadastrado?",
                    "financeiro": "Entendi, é sobre pagamento. Qual e-mail você usou na compra? Assim já localizo a venda.",
                }.get(intencao or "", "Vou conferir o que aconteceu. Qual e-mail você usou *na compra*?")
            )
        {"meu_nivel": self.meu_nivel, "financeiro": self.financeiro}.get(intencao or "", self.sem_acesso)()

    def cobrar_email(self) -> None:
        self.conversa.tentativas += 1
        if self.conversa.tentativas >= 2:
            self.dizer("Sem o e-mail não consigo consultar sua compra.")
            assunto = NOMES_INTENCAO[self.conversa.intencao or "outros"]
            return self.transferir(
                "Não informou o e-mail",
                f"Assunto: {assunto.lower()}. O aluno respondeu: “{self.mensagem[:300]}”.",
            )
        self.pedir_email("Não achei um e-mail na sua mensagem. Pode mandar no formato nome@exemplo.com?")

    # --- localizar a compra ---

    def localizar_venda(self) -> Venda | None:
        """Busca a compra pelo e-mail. Se não achar, já conduz a conversa e devolve None."""
        email = self.conversa.email or ""
        vendas = vendas_do_email(self.estado, email)
        if vendas:
            venda = max(
                vendas, key=lambda v: (v.status == "aprovada" and not venda_vencida(self.estado, v), v.data)
            )
            self.passo(
                "Vendas",
                f"{venda.id_venda}: {venda.oferta}, {data_br(venda.data)}, {venda.status}",
                "ok" if venda.status == "aprovada" else "alerta",
            )
            return venda
        self.passo("Vendas", f"Nenhuma venda com {email}", "alerta")

        # O aluno pode ter informado o e-mail da comunidade, e não o da compra.
        for e in conciliar(self.estado):
            if e.tipo == "email_diferente" and e.dados["email_comunidade"] == email:
                self.passo(
                    "Comunidade",
                    f"{email} está no grupo e lembra o e-mail da venda {e.alunos[0].id_venda}",
                    "alerta",
                )
                self.dizer(
                    "Encontrei seu cadastro na comunidade, mas a compra parece ter sido feita com outro e-mail. "
                    "Por segurança, uma pessoa precisa confirmar antes de juntarmos os dois."
                )
                self.transferir("E-mail da compra diferente", f"{e.explicacao} Confirmar e vincular.", e.id)
                return None

        if self.conversa.tentativas >= 1:
            self.dizer("Também não encontrei compra com esse e-mail.")
            self.transferir(
                "Compra não localizada", f"Nenhuma venda encontrada. Último e-mail informado: {email}."
            )
            return None
        self.conversa.tentativas += 1
        self.conversa.etapa = "aguardando_identificacao"
        self.decidir("Tentar achar a compra por nome, telefone ou número da venda.")
        self.dizer(
            f"Não encontrei compra com *{email}*. Você pode ter usado outro e-mail. "
            "Me mande outro e-mail, ou seu *nome completo*, telefone ou número da venda."
        )
        return None

    def identificar(self) -> None:
        """Procura por nome, telefone ou número da venda. Nunca mostra o e-mail encontrado por inteiro."""
        telefone = limpar_telefone(self.mensagem) if len(re.sub(r"\D", "", self.mensagem)) >= 10 else None
        palavras = set(re.findall(r"[a-z]+", self.texto))
        achadas = []
        for v in self.estado.vendas:
            nome = set(re.findall(r"[a-z]+", sem_acento(v.nome)))
            if (
                (telefone and v.telefone == telefone)
                or re.search(rf"\b{re.escape(v.id_venda.lower())}\b", self.texto)
                or (len(nome) >= 2 and nome <= palavras)
            ):
                achadas.append(v)
        if len(achadas) == 1:
            dica = _mascarar(achadas[0].email_compra)
            self.passo("Vendas", f"Possível compra: {achadas[0].id_venda}, e-mail {dica}", "alerta")
            self.decidir("Pedir o e-mail completo para confirmar que é a mesma pessoa.")
            return self.dizer(
                f"Achei uma compra que pode ser sua, feita com o e-mail *{dica}*. "
                "Se for seu, me mande esse e-mail completo para eu confirmar."
            )
        self.passo(
            "Vendas",
            f"{len(achadas)} compras possíveis, não dá para saber qual"
            if achadas
            else "Nada encontrado por nome, telefone ou número da venda",
            "alerta",
        )
        self.dizer("Não consegui localizar sua compra com segurança.")
        self.transferir(
            "Compra não localizada",
            f"E-mail informado: {self.conversa.email}. O aluno respondeu: “{self.mensagem[:300]}”.",
        )

    # --- roteiros ---

    def sem_acesso(self) -> None:
        estado, email = self.estado, self.conversa.email or ""
        venda = self.localizar_venda()
        if venda is None:
            return
        compra = f"sua compra *{venda.id_venda}* ({venda.oferta}, {data_br(venda.data)})"

        if venda.status == "reembolsada":
            self.dizer(
                f"Encontrei {compra}. Ela consta como *reembolsada*, e por isso o acesso é encerrado. "
                "Se você não pediu o reembolso, escreva *falar com atendente*."
            )
            return self.resolver("Explicar o reembolso. Não liberar acesso.")

        oferta = achar_oferta(estado, venda.oferta)
        fim = vencimento(estado, venda)
        if oferta is None or fim is None:
            self.passo("Ofertas", f"“{venda.oferta}” não está na planilha", "alerta")
            self.dizer(
                f"Encontrei {compra}. Seu pagamento está *aprovado*. A oferta ainda não foi cadastrada "
                "pela nossa equipe e isso atrasou a liberação. Desculpe pela espera."
            )
            return self.transferir(
                "Oferta não cadastrada",
                f"Venda {venda.id_venda} aprovada, mas “{venda.oferta}” não está na planilha. Cadastrar a oferta libera o acesso.",
                f"oferta_nao_cadastrada:{venda.oferta}",
            )

        self.passo(
            "Ofertas",
            f"{oferta.oferta}: grupo {oferta.grupo}, {oferta.duracao_meses} meses (até {data_br(fim)})",
            "alerta" if fim < HOJE else "ok",
        )
        if fim < HOJE:
            self.dizer(
                f"Encontrei {compra}. O contrato de {oferta.duracao_meses} meses venceu em *{data_br(fim)}*. "
                "Para continuar, é preciso renovar."
            )
            return self.transferir(
                "Contrato vencido",
                f"Venda {venda.id_venda} venceu em {data_br(fim)}. O aluno procurou o suporte: oportunidade de renovação.",
                f"renovacao:{venda.id_venda}",
            )

        membro = achar_membro(estado, venda.email_acesso)
        if membro and oferta.grupo in membro.grupos:
            acesso = (
                f"último acesso em {data_br(membro.ultimo_acesso)}"
                if membro.ultimo_acesso
                else "ainda sem nenhum acesso"
            )
            self.passo("Comunidade", f"{membro.email} está no grupo {oferta.grupo}, {acesso}")
            if self.conversa.intencao == "grupo_errado":
                self.dizer(
                    f"Conferi {compra}: ela dá direito ao grupo *{oferta.grupo}*, e é nele que você está. "
                    "Se você esperava outro grupo, escreva *falar com atendente*."
                )
            else:
                diferente = " (é diferente do e-mail da compra)" if membro.email != email else ""
                self.dizer(
                    f"Encontrei {compra} e seu acesso está *ativo* no grupo {oferta.grupo}. "
                    f"Entre com o e-mail *{membro.email}*{diferente}. "
                    "Se ainda assim não conseguir, escreva *falar com atendente*."
                )
            return self.resolver("O acesso já está correto: orientar como entrar.")

        parecido = None if membro else membro_parecido(estado, venda)
        if parecido:
            self.passo(
                "Comunidade",
                f"{venda.email_acesso} não está no grupo, mas há um e-mail parecido sem venda: {parecido.email}",
                "alerta",
            )
            self.dizer(
                f"Encontrei {compra}, aprovada. Parece que você entrou na comunidade com outro e-mail "
                f"(*{_mascarar(parecido.email)}*). Por segurança, uma pessoa precisa confirmar antes de juntarmos os dois."
            )
            return self.transferir(
                "E-mail da compra diferente",
                f"Venda {venda.id_venda} em {venda.email_compra}; na comunidade existe {parecido.email}. Confirmar e vincular.",
                f"email_diferente:{venda.id_venda}",
            )

        self.passo("Comunidade", f"{venda.email_acesso} não está no grupo {oferta.grupo}", "alerta")
        liberar_acesso(estado, venda, "agente")
        self.dizer(
            f"Pronto! Encontrei {compra}, aprovada, e *liberei seu acesso* ao grupo {oferta.grupo}. "
            f"Entre com o e-mail *{venda.email_acesso}*. Vale até {data_br(fim)}."
        )
        self.resolver("Caso seguro (pago e com oferta cadastrada): liberar o acesso agora.")

    def meu_nivel(self) -> None:
        estado, email = self.estado, self.conversa.email or ""
        membro = achar_membro(estado, email)
        if membro is None:
            venda = self.localizar_venda()
            if venda is None:
                return
            email = venda.email_acesso
            membro = achar_membro(estado, email)
        if membro is None or not membro.grupos:
            self.passo("Comunidade", f"{email} não está em nenhum grupo", "alerta")
            self.dizer("Antes do nível, notei que você não está na comunidade. Vou olhar isso primeiro.")
            self.conversa.intencao = "sem_acesso"
            return self.sem_acesso()

        self.passo("Comunidade", f"Nível registrado: {membro.nivel or 'nenhum'}")
        nivel = (
            f"Seu nível registrado hoje é *{membro.nivel}*."
            if membro.nivel
            else "Você ainda não tem um nível registrado."
        )
        pedido = next((p for p in estado.fila_nivel if p.email == email), None)

        if pedido and pedido.status.startswith("avaliada"):
            resultado = pedido.status.split(":", 1)[-1].strip()
            self.passo("Fila de avaliação", f"Avaliação concluída: {resultado}")
            self.dizer(f"Sua avaliação já foi feita e seu nível é *{resultado}*.")
            return self.resolver("Responder com o resultado da avaliação.")

        if pedido and pedido.status == "aguardando" and pedido.pediu_em:
            na_fila = sorted(
                (p for p in estado.fila_nivel if p.status == "aguardando" and p.pediu_em),
                key=lambda p: p.pediu_em,
            )
            posicao, dias = na_fila.index(pedido) + 1, (HOJE - pedido.pediu_em).days
            atrasado = dias >= DIAS_DE_ESPERA_PARA_PRIORIDADE
            self.passo(
                "Fila de avaliação",
                f"Aguardando desde {data_br(pedido.pediu_em)}: {dias} dias, posição {posicao}",
                "alerta" if atrasado else "ok",
            )
            self.dizer(
                f"{nivel} Ele pode mudar: você pediu a avaliação com professor em *{data_br(pedido.pediu_em)}* "
                f"e está na posição *{posicao}* da fila, há *{dias} dias*."
            )
            if atrasado:
                self.dizer("Essa espera já passou de um mês, desculpe. Vou pedir prioridade à equipe.")
                return self.transferir(
                    NIVEL_ATRASADO,
                    f"{nome_do_aluno(estado, email)} espera avaliação há {dias} dias (posição {posicao}). Autoavaliação: “{pedido.autoavaliacao}”.",
                )
            return self.resolver("Informar o nível e a posição na fila.")

        self.passo("Fila de avaliação", "Nunca pediu avaliação")
        self.decidir("Oferecer entrada na fila.")
        self.conversa.etapa = "aguardando_fila"
        self.dizer(
            f"{nivel} Você ainda não pediu a avaliação com um professor. Se preferir, pode continuar no Básico. Quer entrar na fila para conversar com um professor?"
        )

    def responder_fila(self) -> None:
        if re.search(r"\b(nao|depois|ficar no basico|comecar (pelo|do|no) basico)\b", self.texto):
            self.dizer("Tudo bem! Quando quiser, é só me pedir.")
            return self.resolver("O aluno preferiu não entrar na fila.")
        if not re.search(r"\b(sim|quero|pode|claro|ok|beleza|certo|s)\b", self.texto):
            self.decidir("A resposta não ficou clara: perguntar de novo.")
            return self.dizer("Só para confirmar: quer entrar na fila de avaliação? Responda *sim* ou *não*.")
        estado, email = self.estado, self.conversa.email or ""
        if achar_membro(estado, email) is None:
            email = next((v.email_acesso for v in vendas_do_email(estado, email)), email)
        pedido = next((p for p in estado.fila_nivel if p.email == email), None)
        if pedido is None:
            pedido = PedidoNivel(email=email, status="aguardando")
            estado.fila_nivel.append(pedido)
        pedido.status, pedido.pediu_em = "aguardando", HOJE
        posicao = sum(p.status == "aguardando" for p in estado.fila_nivel)
        registrar(
            estado, "agente", f"Colocou {email} na fila de avaliação de nível", "pedido do aluno no chat"
        )
        self.passo("Fila de avaliação", f"Pedido criado, posição {posicao}")
        self.dizer(f"Feito! Você entrou na fila de avaliação, na posição *{posicao}*.")
        self.resolver("Incluir na fila, a pedido do aluno.")

    def aula_ao_vivo(self) -> None:
        problema = r"nao (funciona|abre|abriu|carrega|consigo|consegui|entra|to conseguindo|estou conseguindo)|\berro\b|\btrav|caiu|sem som|cancel|gravac|gravad"
        if re.search(problema, self.texto):
            self.passo("Agenda de aulas", "Não há resposta segura para esse caso", "alerta")
            self.dizer("Vou pedir ajuda à equipe para conferir o que aconteceu com a aula.")
            return self.transferir(
                AULA_AO_VIVO, "Problema com uma aula ao vivo: conferir e responder.", mensagem=self.mensagem
            )
        aulas = self.estado.aulas
        self.passo("Agenda de aulas", f"{len(aulas)} próximas aulas (dados fictícios)")
        membro = achar_membro(self.estado, self.conversa.email or "")
        if membro and membro.nivel:
            self.passo("Comunidade", f"Nível do aluno: {membro.nivel}")
            aulas = [a for a in aulas if a.nivel == membro.nivel] or aulas
        lista = "\n".join(f"• *{a.titulo}* ({a.nivel})\n  {a.quando}\n  {a.link}" for a in aulas)
        self.dizer(f"Próximas aulas ao vivo:\n{lista}\nÉ só abrir o link no horário.")
        self.resolver("Responder com a agenda.")

    def precos(self) -> None:
        self.passo("Ofertas", f"{len(self.estado.ofertas)} ofertas cadastradas")
        lista = "\n".join(
            f"• *{o.oferta}*: {o.preco}, {o.duracao_meses} meses de acesso" for o in self.estado.ofertas
        )
        self.dizer(f"Estas são as nossas ofertas:\n{lista}")
        self.resolver("Responder com a planilha de ofertas.")

    def financeiro(self) -> None:
        venda = self.localizar_venda()
        if venda is None:
            return
        if venda.status == "reembolsada":
            quando = f" em {data_br(venda.data_reembolso)}" if venda.data_reembolso else ""
            self.dizer(
                f"Sua compra *{venda.id_venda}* ({venda.oferta}) já consta como *reembolsada*{quando}. "
                "Se o valor não apareceu para você, escreva *falar com atendente*."
            )
            return self.resolver("Informar que o reembolso já consta.")
        self.dizer(
            f"Localizei sua compra *{venda.id_venda}* ({venda.oferta}, {data_br(venda.data)}). "
            "Assuntos de pagamento são sempre decididos por uma pessoa."
        )
        dias = (HOJE - venda.data).days
        self.transferir(
            "Financeiro",
            f"Venda {venda.id_venda}, {venda.oferta}, comprada há {dias} dias na plataforma {venda.plataforma}.",
        )


def responder(estado: Estado, mensagem: str) -> Estado:
    """Recebe a mensagem do aluno e devolve um novo estado, com as respostas em `conversa`."""
    estado = estado.model_copy(deep=True)
    Atendimento(estado, mensagem).atender()
    return estado
