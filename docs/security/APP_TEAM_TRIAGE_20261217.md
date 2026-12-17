# Equipa app — triagem adicional de Fase 1

17/12/2026. Apenas checkout isolado; sem publicação ou acesso clínico real.

Ruff SAST assinalava 15 ocorrências. Triagem:
- Seis S101 em endpoints de contas eram invariantes clinic_id de administrador. Substituídos por negação HTTP 403 explícita: mantém comportamento seguro mesmo com Python -O e perante identidade sem clínica. Teste HTTP substitui a dependência de identidade por administrador fictício sem clínica e confirma rejeição antes da query.
- S101 do exportador SIEM substituído por erro explícito se faltar destino. S101 de quoting de SQL de provisionamento substituído por erro explícito se o dialecto não suportar quoting. Não se alterou criptografia nem queries de negócio.
- Seis S105 correspondem ao limite textual 5/minute e nomes de ações de auditoria password_change/password_reset: são constantes de configuração/evento, não palavras-passe.
- S310 em urllib.request.Request: destino validado na construção por siem_endpoint_problem (HTTPS ou HTTP loopback de teste), redirects proibidos e timeout fixado. O scanner não reconhece esta validação. Permanece risco administrativo: destinos HTTPS devem ser aprovados, mesmo não contendo dados clínicos no payload.

Não foram adicionadas exceções globais ao scanner. A redução esperada de 15 para 7 avisos não equivale a zero vulnerabilidades. Detect-secrets: os 72 ficheiros candidatos continuam a exigir triagem contextual completa e revisão de história; não se declara ausência de segredos.

Bloqueios: app não está na Cloudflare, conforme responsável; host, fornecedor e release ainda desconhecidos. Docker daemon indisponível e age/age-keygen ausentes impedem drill de recuperação existente. Nenhum dado foi restaurado ou removido. Políticas de retenção/DPIA, serviços de apoio, alertas e permissões do ambiente exigem responsáveis/acessos reais. SEO/GA4 são tratados pela equipa website.

Validação: mypy sem erros nos 97 ficheiros. Teste clinicless isolado passou. Primeira execução de regressão foi invalidada por sobreposição acidental de dois processos na mesma base de fixtures (68 passaram, 1 erro SQL de setup); repetida sequencialmente antes do commit. Resultados finais registados abaixo.

Resultado final sequencial: **70 passaram em 21,49 s** (account_lifecycle, audit_siem_export, authorization_p4_1). Ruff padrão e git diff --check passaram.

## Candidate triage completed (17/12/2026)

Reviewed all 150 detect-secrets candidates across 72 tracked files against baseline 6a3508a. Classification and sanitized justification for every finding: [SECRET_SCAN_TRIAGE_20261217.md](SECRET_SCAN_TRIAGE_20261217.md). No production secret confirmed; zero unclassified findings in that set. Fixtures/examples/constants/migration identifiers/scanner configuration explain these detections. No rotation or external operation performed. Full history, ignored files and deployed stores remain outside this scan. This update supersedes earlier statements that these 72 candidate files awaited triage. No application logic changed, so no additional suite run was necessary.
