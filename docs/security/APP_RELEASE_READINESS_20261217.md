> Atualização operacional local (17/12/2026): Docker e age/age-keygen desbloqueados; recuperação cifrada BD/documentos via S3 local e ensaio TLS de produção passaram. Detalhes e limites em [LOCAL_OPERATIONAL_VALIDATION_20261217.md](LOCAL_OPERATIONAL_VALIDATION_20261217.md). Não substitui staging/offsite remoto ou decisões clínicas/jurídicas.

# App clínica — candidato e condições da primeira publicação

17/12/2026. Apenas Fase 1, sem website/GA4/SEO. O responsável confirmou nesta sessão: **a app ainda não foi publicada**. Não existe uma release publicada identificada para validar ou reverter. Fornecedor, hostname, regiões, staging e acessos continuam por definir. A app não está alojada na Cloudflare.

## Candidato concreto

Checkout: `/Users/paulopotapov/.codex/worktrees/phase-1-security/myvita-app`.
Branch: `codex/phase-1-security-20261217`; último commit executável verificado: `5ab11f8a797362172d02a82920188d240281d9e4`, base `ddded8c`. A lógica backend é a de `48cfa5a`; a continuação acrescentou correção do proxy TLS e scripts de ensaio, sem migrações. Git estava limpo antes de qualquer edição.

Delta executável face à base: lockfile frontend (React Router/Zod), bloqueio de redirects SIEM, minimização de logs, recusas explícitas em invariantes administrativas/SIEM/provisionamento. Ver `git diff ddded8c 48cfa5a -- backend frontend/package-lock.json`. Não foi criada imagem de release; digest, SBOM, CI da revisão final e manifesto de configuração sanitizado estão pendentes. Não há autorização de publicação.

## Gates e evidência exigida

| Gate | Responsável a nomear | Evidência necessária antes de dados reais |
|---|---|---|
| Alojamento e ambientes | Responsável técnico | Hostname, fornecedor/região, staging isolado, responsável pelo domínio, inventário de versões e armazenamento; acesso mínimo por canal seguro |
| Identidade e sessões | Clínica + técnico | Contas fictícias de cada perfil; TLS/cookies; expiração/revogação/logout; TOTP/recovery codes; ensaio de verificação de identidade e entrega de reset sem tokens nos tickets |
| Autorização e documentos | Técnico + clínico | Duas clínicas e pacientes fictícios; relações profissionais; recusas entre tenants; documentos sem acesso público; privilégios reais da BD e ownership/permissões do armazenamento |
| Cache | Técnico | Headers e comportamento browser/proxy após logout; sem respostas clínicas em cache partilhada; validar eventual CDN apenas se escolhida |
| Operação | Operador | Cofre e rotação de segredos; acessos nominativos/MFA e revogação; alertas de teste recebidos por pessoa identificada; logs sanitizados; nenhum SIEM ativado sem autorização |
| Recuperação | Operador | Ensaio cifrado/offsite isolado, BD e ficheiros fictícios, ACL/ownership, indisponibilidade da origem, chaves recuperáveis, RPO/RTO medidos e aceites |
| Privacidade | Responsável clínico/jurídico/DPO | Retenção, bases legais, DPIA, subprocessadores/contratos e procedimentos aprovados; não executar purge com base em defaults técnicos |
| Release | Responsável técnico + titular da autorização | Commit final, builds/digests, configuração sanitizada e resultados dos gates; autorização explícita de publicação e smoke tests acordados |

Não enviar credenciais pelo chat. Staging usa apenas fixtures; não copiar bases, backups ou documentos clínicos reais. Os testes destroem o schema da base de testes: criar sempre uma base nova, sem reutilizar bases existentes.

## Primeira publicação e rollback

Antes da primeira publicação, registar imagens por digest, configuração sem valores secretos, revisão de migrações, responsáveis e procedimento de interrupção. Ainda não existe uma imagem anterior para prometer rollback. Ensaiar em staging a retirada do candidato e reposição da página de indisponibilidade aprovada, mantendo TLS e impedindo novas escritas. Não eliminar volumes ou dados. Qualquer fallback para `ddded8c` exige análise: reintroduz as dependências e falhas corrigidas.

Com dados reais, rollback de imagem não reverte automaticamente dados, configuração ou chaves. Não fazer downgrade de schema/restauro sobre base existente como atalho. Identificar e validar uma versão anterior compatível antes de futuras atualizações. Após publicação autorizada, smoke tests com contas fictícias: login/MFA, cookies/CSRF, isolamento, documento privado, logout/revogação, no-store e alerta operacional. Interromper disponibilização se falhar algum controlo crítico e preservar evidência sanitizada.

## Limites locais atuais

Docker e age/age-keygen foram desbloqueados. O drill `scripts/test_offsite_recovery.sh` e o ensaio TLS local passaram; ver a evidência operacional ligada no início. Não existe staging ou offsite remoto validado. Não se iniciou serviço externo. O restauro local anterior no mesmo cluster não prova recuperação do fornecedor, cifragem/offsite, ACL/ownership, ficheiros ou RPO/RTO. A Fase 1 permanece aberta.

Regressão completa do código candidato nesta continuação: **519 passaram em 160,32 s**, 3 avisos de depreciação, sem skips, incluindo privilégios BD obrigatórios. Ruff e mypy (97 ficheiros) passaram. Base local nova e exclusivamente fictícia; reprodução e limites em [SECURITY_TEST_RESULTS.md](SECURITY_TEST_RESULTS.md). Não prova configuração de staging/produção.

Passagem detalhada para outro executor: [CONCEPTUALIZACAO_PROMPT_DEPLOYMENT_APP_20261217.md](CONCEPTUALIZACAO_PROMPT_DEPLOYMENT_APP_20261217.md).

Proposta de staging/produção (Tarefa A), auditoria dos scripts de deployment e inputs em falta: [DEPLOYMENT_PROPOSAL_20261217.md](DEPLOYMENT_PROPOSAL_20261217.md). É uma proposta: sem contratação, publicação nem acesso remoto.
