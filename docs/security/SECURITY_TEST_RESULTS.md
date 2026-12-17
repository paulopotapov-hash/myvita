# Resultados e evidências — Fase 1

Data: 17/12/2026. Apenas fixtures fictícias. Sem envios de formulários reais, endpoints clínicos de produção, cópia de pacientes ou exposição de segredos.

|Verificação|Resultado|Limite|
|---|---|---|
|Backend suite completa baseline ddded8c|512 passaram, 3 warnings, 170,09 s|Antes das correções de SIEM/logging; regressão específica posterior abaixo|
|Backend SIEM após correção|34 passaram em 14,93 s|Inclui cinco tipos de redirect bloqueados|
|Backend logs após correção|18 passaram em 0,88 s|Template real pode ser só sufixo da rota devido a routers incluídos; não usa IDs|
|Backend Ruff|Passou|Lint padrão|
|Backend mypy|97 ficheiros sem erros|Após anotar NoRedirect|
|Frontend app após dependências|36 ficheiros, 234 testes passaram; tipos/build/lint passaram|Build avisa chunk >500 kB; sem alteração de performance fora de âmbito|
|App browser após dependências|175 passaram em 1,5 min|Ambiente local HTTP com cookies Secure false só no teste; produção continua exigir Secure|
|Website final|40 unitários; tipos 53 ficheiros sem erros/avisos; lint/build passaram|Build repetido pelo E2E|
|Website browser final|104 passaram, 1 ignorado, 20,9 s|Menu compacto não aplicável desktop; inclui regressão privacidade/API em três tamanhos|
|App pip-audit runtime|34 dependências; zero vulnerabilidades conhecidas|Não certifica código/infraestrutura|
|Website npm audit runtime final|Zero info/low/moderate/high/critical|Antes 4 entradas moderadas na cadeia css-what|
|App npm audit runtime final|Zero info/low/moderate/high/critical|Antes 3 entradas altas em React Router/DOM e Zod|
|Scripts backup DB e documentos|Ambas suites passaram|Mocks: não é restauro real|
|Offsite/restore|Não concluído|age/age-keygen ausentes; Docker daemon indisponível|
|SAST Ruff --select S|15 avisos antes da triagem|Inclui asserts, constantes de nomes PASSWORD e URL validada; não são 15 vulnerabilidades confirmadas. Rever junto à configuração de produção, sem silenciar globalmente|
|detect-secrets app|Candidatos em 72 ficheiros|Muitos fixtures, exemplos, IDs de migração e nomes; scan não certifica ausência de segredos nem cobre história completa|
|detect-secrets website|Candidatos em 2 ficheiros de testes|Fixtures de login/pedidos; sem segredo de produção confirmado|

## Cloudflare e amostra pública
GET /zones?name=myvita.pt 200: plano Free, zona ativa, não pausada. Leituras TLS/DNS/rulesets/firewall/bot recusadas com 403; ver CLOUDFLARE_CONFIGURATION.md. Não houve correlação WAF-evento nem confirmação de cache privada da app.

Browser de produção: /, /contacto, /iniciar-sessao 200; só hostname myvita.pt observado. cf-cache-status DYNAMIC; páginas públicas cache-control public,max-age=0,must-revalidate; API /api/pedidos GET 200, no-store,DYNAMIC. CSP, nosniff e referrer-policy presentes; HSTS não observado, corrigido só no candidato local. Sem alteração de política de crawlers.

## Execuções falhadas e correções de ambiente
Python 3.14 não suporta wheel psycopg-binary fixada: usou-se Python 3.13 em venv local, sem mexer nos requirements. Primeira execução backend sem JWT e depois Secure sobre HTTP falhou; corrigido apenas ambiente de testes conforme CI. Primeiro E2E app sem Chromium 1243 falhou; instalou-se a versão exigida pelo lockfile e repetiu-se (175 passaram). Chromium do website é versão distinta 1255. A interrupção anterior da suite completa foi prematura: na repetição verbose progrediu até aos 512 aprovados, sem prova de deadlock.

Teste novo de logging primeiro esperava o prefixo completo; FastAPI devolve template de sufixo em router incluído. A expectativa foi corrigida para exigir placeholder e ausência do identificador/query/email, mantendo a propriedade de privacidade. Não foi relaxada autorização.

## Reprodução
App: Python 3.13, requirements existentes, PostgreSQL local novo cujo nome termina _test, JWT fictício, COOKIE_SECURE=false no processo de testes; usar pytest em backend. A suite reseta o schema de teste: nunca apontar a dados reais. E2E usa outra base nova e E2E_DATABASE_URL/E2E_PYTHON explícitos.
Website: npm ci, npm test, npm run check, npm run lint, npm run build e npm run test:e2e; Playwright Chromium exigido pelo lockfile. Não reutilizar segredos de produção. Logs brutos locais em /tmp foram mantidos fora do Git e não contêm pacientes reais; documentação só resume evidência sanitizada.

Regressão final após todas as alterações backend de autenticação/logging/SIEM: **103 passaram em 21,21 s** (auth_integration, auth_regression_phase3, phase1_security, audit_siem_export). A suite completa de 512 refere-se ao baseline, não é somada aos 103.

## Candidate triage completed (17/12/2026)

Reviewed all 150 detect-secrets candidates across 72 tracked files against baseline 6a3508a. Classification and sanitized justification for every finding: [SECRET_SCAN_TRIAGE_20261217.md](SECRET_SCAN_TRIAGE_20261217.md). No production secret confirmed; zero unclassified findings in that set. Fixtures/examples/constants/migration identifiers/scanner configuration explain these detections. No rotation or external operation performed. Full history, ignored files and deployed stores remain outside this scan. This update supersedes earlier statements that these 72 candidate files awaited triage. No application logic changed, so no additional suite run was necessary.

## Fecho das equipas e restauro local
Triagem detect-secrets:150 candidatos/72 ficheiros, todos classificados, sem segredo de produção confirmado; detalhes em SECRET_SCAN_TRIAGE_20261217.md. Não cobre história completa/ignorados/configuração publicada. App commit1e260b8 substitui asserts por negação explícita; regressão70 passou, mypy97 sem erros, Ruff/diff check passaram. Backup_db.sh real e pg_restore em base fictícia nova passaram:26 tabelas,113 constraints,103 índices,4 entradas de triggers; detalhes e limites em LOCAL_RECOVERY_VALIDATION_20261217.md. Sem restauração em produção.

## Continuação — regressão completa do candidato 48cfa5a

17/12/2026: **519 testes backend passaram, 3 avisos de depreciação Starlette, em 160,32 s**, sobre o código candidato `48cfa5a59306276977d566a03479e674f48aeeef`. Esta execução inclui as correções finais de invariantes, SIEM e logging; substitui a lacuna de cobertura completa do candidato, sem somar os 512/103/70 anteriores. Nenhuma lógica foi alterada nesta continuação, apenas documentação.

Base **nova**, criada com `createdb myvita_phase1_final_20261217_02_test` (sem substituição): PostgreSQL local via socket, exclusivamente fixtures fictícias. Execução sequencial a partir de `backend/`, Python `.venv313`, `ENVIRONMENT=development`, `TEST_DATABASE_URL=postgresql+psycopg:///myvita_phase1_final_20261217_02_test`, chave JWT fictícia, `COOKIE_SECURE=false` apenas no processo de testes, `MYVITA_REQUIRE_DB_PRIVILEGE_TESTS=1`, `python -m pytest -q`. Nenhum teste ignorado; testes de privilégios reais da BD incluídos. A base sintética foi mantida; nenhuma base existente foi restaurada ou apagada.

Ruff passou; `mypy app` a partir de `backend/` passou nos 97 ficheiros. Uma invocação inicial de mypy a partir da raiz não carregou a configuração backend e reportou dois erros; a execução no diretório/configuração usados pelo CI passou, sem alteração de código ou supressões. `git diff --check` passou. Frontend/E2E/scanners não foram repetidos nesta continuação documental; os resultados anteriores conservam os seus limites.

O responsável confirmou que a app ainda não foi publicada. Não foram efetuados testes de produção, deployment ou contactos externos. Docker daemon continua indisponível e age/age-keygen ausentes; recuperação cifrada/offsite permanece pendente. Ver [APP_RELEASE_READINESS_20261217.md](APP_RELEASE_READINESS_20261217.md).

## Docker/age desbloqueados e integração operacional local

Continuação de 17/12/2026, a partir de `667076a`: Docker Desktop iniciado (Engine 29.7.2, Compose 5.5.1), age/age-keygen 1.4.0 instalados. `test_offsite_recovery.sh` **passou nos 9 controlos** com PostgreSQL, documentos e S3 local cifrado, perda da origem fictícia, restauro novo, permissões/owner e leituras/MFA após recuperação. As três suites de scripts de backup passaram; promtool validou configuração, 21 regras e testes de alertas. Sem entrega de alerta a pessoa nem bucket remoto.

Novo `test_local_tls.sh` terminou com **exit 0** em topologia de produção, exclusivamente loopback e fixtures: smoke de paciente e admin, TOTP/recovery challenge, Secure/HttpOnly, logout/revogação, headers, `/metrics` 404, TLS 1.2/1.3 com hostname/certificado verificados, redirect HTTP e API no-store. Corrigida recusa `/metrics` no template TLS (antes caía na SPA, sem métricas expostas). Ajustada geração de chaves de teste para formato compatível com imagem/validador existentes quando age 1.4 altera o default; nenhuma validação de produção foi relaxada. `bash -n` e `git diff --check` passaram.

Evidência/limites: [LOCAL_OPERATIONAL_VALIDATION_20261217.md](LOCAL_OPERATIONAL_VALIDATION_20261217.md). Isto substitui o bloqueio **local** anterior Docker/age, não prova staging remoto, offsite fisicamente independente, certificado público/renovação ou RPO/RTO operacional. Os 519 testes backend são a execução anterior do código backend, que não foi alterado nesta continuação; não foram somados a estes ensaios.
