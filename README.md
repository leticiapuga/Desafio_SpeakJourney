# Central de Acesso e Suporte - SpeakJourney

Protótipo desenvolvido para o desafio do processo seletivo de Analista de Tech e IA da SpeakJourney. Com dados fictícios, o sistema cruza compras e cadastros da comunidade para identificar problemas de acesso e ajudar a equipe no atendimento aos alunos.

**[Acessar e testar o protótipo na Vercel](https://desafio-speakjourney.vercel.app/)**

## Como rodar

O projeto usa Python 3.12. Abra o PowerShell na pasta do projeto e execute:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn api.index:app --reload
```

Abra [http://localhost:8000](http://localhost:8000) no navegador.
