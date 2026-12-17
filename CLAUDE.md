# SpeakJourney

Protótipo independente para processo seletivo. Use apenas dados fictícios e avatares de iniciais. A interface em português e inglês usa pares de textos em t e tr. A página de compra é pública. O login simulado separa Aluno e Equipe. A equipe registra e confirma avaliações. Preserve a navegação por perfil e confira a versão móvel.

## Arquitetura

- FastAPI em api/index.py fornece GET /api/comunidade com a base de app/seed.json. Os endpoints anteriores continuam disponíveis para compatibilidade. A interface nova não envia formulários à API.
- public/dados.js completa os cenários e fixa a data em 15/12/2026. public/ui.js mantém a simulação no localStorage e o perfil na sessão. Recomeçar limpa os dados e mantém o idioma.
- public/app.js organiza as rotas. vendas.js, chat.js e nivel.js controlam as telas. As regras testáveis ficam em acesso.js, suporte.js e agenda.js.
- GitHub main está conectado à Vercel. Não versionar .env, .vercel nem credenciais.

## Regras

- CPF único com dois dígitos verificadores. Diego completa o CPF ao entrar. Senhas demo123 e admin123 são exemplos públicos. O login é uma simulação local.
- Valores em centavos. Validade inclusiva, com Programa Anual de reserva. Alterar o estado de uma oferta exige senha. Só excluir ofertas desativadas sem vendas. A oferta pendente libera as compras anteriores e depende de preço e ativação para novas vendas.
- Reembolso remove acesso na data do aviso. Vencimento aguarda a equipe. Risco entre vigentes se nenhuma aula em 30 dias ou progresso abaixo de 20% com mais de 14 dias sem acesso.
- Lia usa palavras-chave e FAQ editável, sem modelo de IA. Financeiro, cancelamento, pedidos de pessoa e dúvidas desconhecidas geram chamados com resposta revisável.
- Base direto. Flow e Peak na entrada mantêm Base até avaliação prioritária. Para mudança posterior, mínimo de 80%. Ordenar por via rápida, conclusão e espera. A equipe confirma o grupo indicado pelo professor.
- Aulas restritas ao nível. O calendário e as mensagens dos dias 7, 14 e 21 são simulados. Não integrar pagamentos ou enviar mensagens reais.

## Verificação

Após instalar requirements-dev.txt, execute com Python e Node 22

```powershell
.\.venv\Scripts\python.exe -m pytest -q
node --experimental-default-type=module --test tests/comunidade.mjs
```
