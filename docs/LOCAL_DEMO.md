# myVita DEMO local

O modo DEMO usa a API FastAPI, sessões `httpOnly`, CSRF, PostgreSQL e as permissões normais dos papéis. Os três utilizadores e o registo clínico são fictícios. O seletor só existe no frontend de desenvolvimento; a build normal do frontend elimina os seus módulos e nomes.

## Neste Mac

- PostgreSQL isolado: `.local-demo/pgdata`, base `myvita_demo`, porta `127.0.0.1:5434`.
- Segredos locais: `.env.demo.local` (permissões `0600`, ignorado pelo Git).
- API DEMO: `127.0.0.1:8000`, arrancada por `python3 backend/dev_only/run_local.py`.
- Frontend de desenvolvimento: `localhost:5173`.
- Janela nativa de desenvolvimento: `frontend/src-tauri/target/debug/bundle/macos/myVita DEMO.app`. Esta janela carrega o servidor local; requer Vite e API ativos. Não é um pacote de produção.

Para voltar a arrancar após reiniciar o Mac, na raiz do projeto:

```bash
pg_ctl -D .local-demo/pgdata -l .local-demo/postgres.log -o '-h 127.0.0.1 -p 5434 -k /Users/paulopotapov/Downloads/myvita-updated/.local-demo' start
python3 backend/dev_only/run_local.py
```

Noutro Terminal:

```bash
npm --prefix frontend run dev -- --host localhost --port 5173 --strictPort
open 'frontend/src-tauri/target/debug/bundle/macos/myVita DEMO.app'
```

O primeiro arranque já criou o esquema e os dados fictícios neste Mac. Para instalar noutro ambiente, usa o perfil separado `docker-compose.demo.yml` com dois segredos aleatórios em `.env.demo.local`, ou cria uma base PostgreSQL `myvita_demo` vazia, aplica `alembic upgrade head` e executa `python -m dev_only.seed` seguido de `python -m dev_only.extend`. A rotina de seed recusa alterar uma base não vazia que não corresponda aos três perfis esperados.

`dev_only.extend` acrescenta seis especialistas fictícios (Dermatologia, Cardiologia, Oftalmologia, Ortopedia, Neurologia e Fisioterapia) com especialidade, tipo de consulta e horário semanal, a especialidade e o horário do Dr. Miguel Santos, as consultas da Ana com esses especialistas (passadas, uma cancelada e próximas), cinco pacientes fictícios com a agenda do Dr. Miguel (o dia clínico actual, os sete seguintes e as últimas oito semanas), as ligações de acompanhamento só onde há consulta e quatro conversas. As datas são relativas ao dia em que corre. É idempotente e tudo-ou-nada: numa base já estendida não faz nada, e qualquer conta fora da fixture DEMO faz com que recuse. O login DEMO aceita a base com as três contas ou com a extensão completa, e mais nenhuma.

Durante a validação, a API foi deixada como serviço temporário da sessão macOS (`pt.myvita.demo.api`), para continuar disponível depois de fechar o Terminal. Para a parar: `launchctl remove pt.myvita.demo.api`. Este registo não persiste após reiniciar o Mac.

## Limites de segurança

`LOCAL_DEMO_MODE` tem de ser ativado explicitamente. A configuração recusa staging, produção, bases de dados com outro nome ou host remoto, cookies HTTPS de produção, origens não locais e criação pública de contas. O endpoint DEMO exige origem `http://localhost:5173` e JSON. A API do perfil local está ligada apenas a loopback. O módulo `backend/dev_only` é excluído da imagem Docker normal. A build distribuível do frontend não contém o seletor nem o endpoint DEMO.

O botão **Trocar de perfil** faz logout normal, revoga a sessão anterior e regressa ao seletor. Se o backend estiver parado, a aplicação deve apresentar um estado de ligação, não utilizar dados simulados no browser. A aplicação normal em `/Applications/myVita.app` continua com o login tradicional; não a substituas pela DEMO.
