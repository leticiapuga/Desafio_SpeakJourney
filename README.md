# SpeakJourney · Protótipo do desafio

Projeto de Letícia Puga para o processo seletivo de Analista de Tech e IA da SpeakJourney. A demonstração reúne compra e acesso, suporte e acompanhamento de nível e participação nas aulas.

**[Abrir a demonstração na Vercel](https://desafio-speakjourney.vercel.app/)**

Use **Ver como** para alternar entre visitante, aluno, equipe e professor. Os dados são fictícios e a data da simulação é 15/12/2026. A Lia consulta respostas editáveis por palavras-chave. Compras, mensagens e aulas são simuladas. Use apenas dados de teste. **Recomeçar do zero** restaura a demonstração neste navegador.

## Como rodar

Com Python 3.12, abra o PowerShell na pasta do projeto e execute

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn api.index:app --reload
```

Abra [localhost:8000](http://localhost:8000).
