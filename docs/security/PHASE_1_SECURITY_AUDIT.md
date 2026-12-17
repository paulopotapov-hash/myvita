> Atualização operacional local (17/12/2026): Docker e age/age-keygen desbloqueados; recuperação cifrada BD/documentos via S3 local e ensaio TLS de produção passaram. Detalhes e limites em [LOCAL_OPERATIONAL_VALIDATION_20261217.md](LOCAL_OPERATIONAL_VALIDATION_20261217.md). Não substitui staging/offsite remoto ou decisões clínicas/jurídicas.

> Atualização da app clínica, 17/12/2026: o responsável confirmou que ainda não há publicação. O hostname/fornecedor/staging estão por definir. Estado e gates exclusivos da app em [APP_RELEASE_READINESS_20261217.md](APP_RELEASE_READINESS_20261217.md); referências ao website abaixo são históricas e pertencem a outra conversa.

> Estado mais recente: equipas concluídas localmente; triagem de candidatos e restauro nativo local documentados em SECRET_SCAN_TRIAGE_20261217.md e LOCAL_RECOVERY_VALIDATION_20261217.md. Bloqueios de infraestrutura/contas/decisões do responsável permanecem.

# Fase 1 — auditoria e entrega técnica

Verificação: 17/12/2026. Apenas segurança e privacidade. Não foi efetuado deployment, migração de produção, alteração DNS/WAF ou ativação de analytics. As cópias intake-2026-12-17 são arquivo histórico do checkout vazio, não o estado atual.

## Resumo executivo
Código original localizado e preservado: aplicação paulopotapov-hash/myvita, main ddded8c; website Astro prtlabsofficial/myvita-website, base a051050, publicação prévia 9c0384d. Checkouts separados em ~/.codex/worktrees/phase-1-security/{myvita-app,myvita-website}, branch codex/phase-1-security-20261217. Os originais e alterações de terceiros não foram modificados.

A aplicação contém controlos de sessão/CSRF/MFA/autorização já implementados e validados localmente com dados sintéticos. Corrigiram-se dependências vulneráveis, seguimento de redirecionamentos na exportação opcional SIEM, identificação de recursos em logs operacionais e headers de APIs do website. A validação operacional continua bloqueada. Não se declara aplicação segura ou conformidade RGPD.

## Arquitetura, fluxos e ameaças
Website: páginas Astro estáticas e React; Pages Functions /api/pedidos valida origem/input/Turnstile e encaminha pedidos públicos via Resend apenas se configurado. Fluxo: browser → Cloudflare Pages → Turnstile → Resend → caixa aprovada. Nome/email/clínica/mensagem podem ser pessoais; formulários instruem a não enviar saúde. Não usar estes formulários para documentação clínica.

App: browser React/Vite → proxy Nginx → FastAPI → PostgreSQL e armazenamento privado de documentos; auditoria em ligação separada à BD, métricas internas, backups e SIEM opcional desativado. Identidade e dados clínicos ficam no backend/BD/ficheiros; autenticação por cookies e JWT; negação por defeito e autorização por clínica, perfil, paciente e relação de cuidados. Ver inventário de endpoints em ../security-hardening.md e dados em ../privacy/DATA_FLOW.md e DATA_INVENTORY.md. Não há evidência atual de um host clínico publicado: docs/p7-go-live-checklist.md lista host/DNS/TLS como bloqueados; GitHub não devolveu deployments/environments na consulta realizada. Ausência de registo não prova ausência de publicação externa.

Ameaças prioritárias: sessão roubada/forjada (cookie/CSRF/revogação/MFA); BOLA/IDOR entre clínicas/pacientes (filtros e atribuição clínica); exposição de documentos (armazenamento privado/autorização); cache partilhada (no-store API); fuga por logs/analytics/SIEM (minimização e desativação); dependências vulneráveis (atualizações limitadas); recuperação sem prova (drill isolado pendente). Cloudflare não substitui autorização no servidor.

## Inventário de correções
|ID|Problema e gravidade|Solução / ficheiros|Validação / estado|Dependência e próxima ação|
|---|---|---|---|---|
|C1|Headers incompletos em Functions; médio|Website functions/_middleware.ts, tests/function-security.test.ts; API private/no-store, CSP, no-referrer, framing e Permissions-Policy|Unitários e emulação Pages; implementado, aguarda validação externa|Publicação aprovada e smoke tests|
|C2|Cadeia css-what vulnerável; médio|Website package.json/package-lock.json override css-what ^8.1.0; sem downgrade Astro|Audit runtime zero; unitários/tipos/build/E2E; concluído e validado localmente|Revalidar release publicada|
|C3|React Router/Zod vulneráveis; alto segundo advisories|App frontend/package-lock.json: React Router/DOM 7.18.8 e Zod 4.6.7|Audit runtime zero; testes frontend/build/tipos; 175 E2E passaram; concluído e validado localmente|Validar release publicada; app CSR reduz aplicabilidade SSR, sem ignorar correção|
|C4|Redirecionamento SIEM contornava destino validado; médio, condicionado a integração opcional|App backend/app/core/audit_export.py; HTTPRedirectHandler recusa redirects; testes 301/302/303/307/308|34 testes SIEM passaram; concluído e validado localmente|SIEM permanece desligado; não ativar sem autorização de tratamento|
|C5|IDs de recursos em logs de pedidos; médio|App backend/app/main.py usa template da rota, fallback unmatched; regressão de IDs/query/email|18 testes de regressão passaram; concluído e validado localmente|Nginx/logs do ambiente também precisam de revisão|
|C6|HSTS ausente nas respostas públicas observadas; baixo|Website public/_headers e functions/_middleware.ts, max-age 15552000 sem includeSubDomains/preload|Testes locais; implementado, aguarda validação externa|Aplicar só com release aprovada; reversão do header não remove imediatamente HSTS do browser|

Não há vulnerabilidades críticas confirmadas. Os alertas altos das dependências foram corrigidos no lockfile local, sem afirmar que produção foi atualizada. Risco residual: ambientes, WAF/cache, retenção e recuperação não demonstrados.

## Estado por requisito principal
|ID|Estado|Evidência e trabalho restante|
|---|---|---|
|1.1|Parcialmente implementado|Arquitetura/código e fluxos identificados; inventário de alojamento real pendente|
|1.2|Parcialmente implementado|Suite local cobre assinatura/expiração/revogação/logout/CSRF/MFA/rate limit; TLS/cookies/recuperação real por validar|
|1.3|Parcialmente implementado|Matriz e testes multi-clínica/paciente, profissionais e documentos; validar permissões da BD/ficheiros em ambiente real|
|1.4|Implementado, aguarda validação|API clínica no-store e API website private/no-store; CDN privada e comportamento pós-logout real pendentes|
|1.5|Parcialmente implementado|Scanners, correções e regressão local; triagem local SAST/segredos concluída; história completa e configuração real pendentes|
|1.6|Bloqueado por falta de acesso|Zona Cloudflare Free ativa; TLS/DNS/rulesets/WAF/bots retornam 403|
|1.7|Aguarda aprovação|Inventários/DPIA/runbooks existentes; retenção e base legal exigem responsável competente; sem purge arbitrário|
|1.8|Aguarda aprovação|Sem GA4/GTM na pesquisa e sem tráfego de tracking na amostra; não utilização formal pedida ao responsável|
|1.9|Parcialmente implementado|Testes de scripts DB/documentos e restauro nativo fictício passaram; drill Docker/offsite pendente|
|1.10|Parcialmente implementado|Builds e regressão local executados; staging, review de release, aprovação deployment e smoke pós-publicação pendentes|

## Bloqueios e decisões necessárias
B1: para a app clínica, confirmar se existe ambiente; se existir, hostname, serviço e release, acesso seguro a staging com dados fictícios e metadados de infraestrutura. Não enviar credenciais pelo chat.
B2: Cloudflare atual não permite leitura de DNS/TLS/WAF/cache/eventos. Ligar acesso restrito à zona myvita.pt com Zone/DNS/Zone Settings/WAF/Cache Rules Read e eventos de segurança conforme disponível no plano. Primeiro leitura; alterações devem preservar bots/crawlers e não ativar custos. Não atribuir poderes globais por conveniência.
B3: confirmar não utilização de GA4/GTM, ou fornecer acesso seguro à propriedade e autorização para integração desativada até validação. Não criar tracking por defeito.
B4: disponibilizar Docker local/ambiente isolado e age/age-keygen para testes reais de backup/offsite; identificar operador, cofre, armazenamento, retenção e receiver de alertas. Nenhuma restauração sobre produção.
B5: responsável clínico/jurídico/DPO deve validar DPIA, finalidades/bases legais, retenção e contratos/subcontratantes. O código mantém registos indefinidamente hoje; essa limitação está explicitada em docs/privacy/RETENTION_MATRIX.md. Não inventar prazos nem apagar dados.
B6: autorizar publicação apenas após resolver os gates aplicáveis; revisão local não demonstra configuração operacional.

## Percentagens e decisão
Denominador conservador: os dez grupos 1.1–1.10 integralmente fechados. Implementação integral 0/10 = 0%; validação operacional integral 0/10 = 0%. Isto não mede quantidade de código existente: há correções e centenas de testes locais, detalhados acima. Não atribuir 100% parcial aos grupos sem evidência. Seis bloqueios agregados B1–B6; quantidade total de vulnerabilidades de produção desconhecida. As correções locais confirmadas constam de C1–C6, sem extrapolar para produção. Publicação não realizada. Fases 2–5 não iniciadas nesta intervenção. Fase 1 não concluída; não avançar à Fase 2.

Logs de autenticação também deixam de imprimir user_id; auditoria privada mantém a atribuição necessária. Backend baseline completo 512 passou; regressões finais detalhadas em SECURITY_TEST_RESULTS.md. Frontend clínico 234 unitários e 175 E2E; website 40 unitários e 104 E2E (1 ignorado).

Atualização expressa do responsável: a app clínica não está na Cloudflare; hostname/alojamento continuam desconhecidos. Foi solicitado GA4 com consentimento apenas no website; integração candidata no checkout do website, desativada e sem propriedade confirmada. A aprovação de não utilização deixou de ser o caminho escolhido. Ver documentação GA4 atualizada.
