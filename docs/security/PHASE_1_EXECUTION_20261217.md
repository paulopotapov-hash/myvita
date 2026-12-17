> Atualização: este diário inicial foi sucedido por [PHASE_1_SECURITY_AUDIT.md](PHASE_1_SECURITY_AUDIT.md) e [SECURITY_TEST_RESULTS.md](SECURITY_TEST_RESULTS.md). As pendências e resultados históricos abaixo não substituem o relatório atual.

# Fase 1 — execução de 17/12/2026

## Âmbito e bases
Website: Astro/React/Pages, base a051050 (publicação registada: 9c0384d). Aplicação: React/FastAPI/PostgreSQL/Docker/Nginx, base remota main ddded8c. Branch em ambos: codex/phase-1-security-20261217. Os sete documentos em intake-2026-12-17 preservam o diagnóstico histórico do checkout vazio; esse bloqueio foi entretanto resolvido. Não usar os seus 0% como estado atual.

## Resultado implementado
Website: functions/_middleware.ts aplica aos caminhos /api/ cache private/no-store, CSP restritiva para respostas de API, no-referrer, nosniff, proteção contra framing e Permissions-Policy. Preserva corpo, status e Retry-After; páginas públicas conservam headers/cache próprios. Justificação: _headers de Pages não abrange respostas de Functions. tests/function-security.test.ts cobre sucesso, erros e preservação de páginas públicas. Ainda sem validação externa/staging ou publicação.

App: sem alterações de código nesta etapa. Controlos existentes identificados: cookies seguros em produção, JWT assinado e expiração, token_epoch para revogação, CSRF ligado à sessão, MFA e isolamento por clínica/recurso. Documentação existente em docs/security-hardening.md e docs/privacy/ é a referência de arquitetura e permissões; existência não equivale a validação de produção.

## Evidência local
- Website: 40 testes unitários passaram; Astro check: 53 ficheiros, zero erros/avisos; lint passou; build passou (36 páginas).
- Backend: 96 testes passaram nos módulos test_phase1_security, test_auth_hardening, test_presession_routes e test_mfa; incluem dataset fictício multi-clínica, autorização, CSRF, revogação e MFA. Ruff app passou.
- Base de testes criada de raiz: myvita_phase1_20261217_test, PostgreSQL local. Só dados sintéticos; nenhuma base existente restaurada ou consultada.
- Instalação Python 3.14 incompatível com psycopg-binary fixado; ambiente isolado Python 3.13 resolveu sem alterar dependências. Primeira execução HTTP com cookies Secure falhou; repetida com COOKIE_SECURE=false exclusivamente no processo de testes, igual ao CI. Produção permanece Secure.
- pip-audit runtime: 34 dependências, nenhuma vulnerabilidade conhecida reportada.
- npm audit --omit=dev: 4 entradas moderadas na cadeia Astro/svgo/css-select/css-what. Três advisories css-what, não quatro vulnerabilidades independentes. Sem críticas/altas reportadas por este scanner; não equivale a ausência na aplicação.
- E2E inicial: bloqueio por Chromium Playwright ausente. Não declarar suite aprovada.

## Matriz de riscos
Médio: advisories css-what GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff; risco de injeção CSS/indisponibilidade no processamento de seletores não confiáveis. Website estático; exposição a input remoto nesta cadeia não demonstrada. Atualização compatível e regressão pendentes; não executar correção automática que propõe downgrade major do Astro.
Informativo: hostname/versionamento de produção clínica não confirmado. Risco real de produção permanece indeterminado.

## Inventário e estados
| Grupo | Estado | Evidência / dependência |
|---|---|---|
|1.1 Arquitetura|Parcialmente implementado|Dois repositórios encontrados; mapa operacional completo pendente|
|1.2 Sessões|Parcialmente implementado|Testes locais passaram; cookies/TLS e fluxos reais em staging pendentes|
|1.3 Permissões|Parcialmente implementado|Matriz e testes sintéticos existentes; configuração efetiva pendente|
|1.4 Cache|Implementado, aguarda validação|API clínica já no-store; middleware website novo com testes; CDN pendente|
|1.5 Código/dependências|Parcialmente implementado|Ruff e scanners executados; cadeia moderada pendente|
|1.6 Cloudflare|Parcialmente implementado|Acesso Pages confirmado na descoberta; WAF/cache/eventos ainda não auditados|
|1.7 Privacidade|Parcialmente implementado|Documentação existente; decisões jurídicas e fluxos reais por validar|
|1.8 GA4|Pendente|Não identificado script GA4/GTM na pesquisa src/functions; rede/conta e decisão de não utilização pendentes|
|1.9 Recuperação|Pendente|Runbooks existentes; restauro isolado não executado|
|1.10 Publicação|Pendente|Sem publicação; validação completa e staging necessários|

## Rollback, bloqueios e retoma
Nenhuma migração ou alteração de produção. Reverter apenas os dois novos ficheiros de código/testes do website, após rever alterações posteriores; não usar reset/clean global. Bases e checkouts originais preservados. Dependências locais são ferramentas de teste, não deployment.
Para validar a app publicada, responsável deve indicar hostname e ambiente de alojamento e disponibilizar acesso seguro a metadados de release, sem credenciais no chat. Docker local indisponível; PostgreSQL local permitiu testes backend. Staging isolado e autorização de deployment ainda necessários. Não foram tomadas decisões jurídicas, ativados serviços pagos ou analytics.

## Progresso
Dos 10 grupos principais, nenhum foi integralmente concluído com validação operacional: 0/10 concluídos; implementação parcial e evidência local conforme tabela. Não é possível dar percentagem operacional granular fiável sem fechar inventário e acesso aos ambientes. Quantidade de vulnerabilidades de aplicação por resolver desconhecida; scanner website assinala 4 entradas moderadas. Produção inalterada; fases 2–5 não implementadas. Não recomendar passagem à Fase 2.

## Atualização de validação
Chromium instalado e E2E repetido: **101 passaram, 1 ignorado** (menu compacto apenas em ecrãs estreitos), 22,5 s. São regressões existentes, sem implementar melhorias da Fase 3. O servidor local usou build Astro e emulação Pages. O symlink temporário de dependências foi removido após os testes; não integra o diff. A suite backend completa foi iniciada separadamente; resultado a registar no fim.

Suite backend completa: interrompida manualmente após deixar de progredir (último progresso cerca de 42%, espera em threading.py:359). O teardown da interrupção produziu KeyError do pytest/tmpdir. Não atribuir aprovação à suite completa; causa da espera ainda por diagnosticar. Os 96 testes selecionados concluíram independentemente. Nenhum processo de teste ficou em execução.
