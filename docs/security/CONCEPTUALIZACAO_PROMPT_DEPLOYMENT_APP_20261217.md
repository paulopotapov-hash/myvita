# APP CLÍNICA My Vita — conceptualização e prompt de continuidade para deployment

**Data:** 17/12/2026. **Âmbito:** exclusivamente Fase 1 de segurança e privacidade da app clínica. **Estado:** candidato validado localmente; sem publicação; Fase 1 aberta. Este relatório é o ponto de passagem para outro executor. Distingue resultados comprovados, problemas corrigidos e dependências que o utilizador tem de fornecer.

## 1. Objetivo e fronteira

Preparar a aplicação existente para uma primeira publicação controlada, com staging fictício, configuração operacional verificada, recuperação independente e aprovações aplicáveis. Não criar uma app nova, reconstruir controlos existentes ou tratar o website nesta tarefa.

O responsável confirmou que **a app ainda não foi publicada** e **não está alojada na Cloudflare**. Não procurar uma release clínica em produção como se existisse. Fornecedor, conta, região, hostname e staging remoto continuam sem identificação nesta conversa. A existência de planos/cloud-init no repositório não significa servidor contratado ou provisionado.

“Código pronto para ensaio” não equivale a “serviço clínico pronto para dados reais”. Não existe prova operacional suficiente para declarar segurança integral, conformidade RGPD ou conclusão da Fase 1.

## 2. Checkout, Git e preservação

- Checkout de trabalho: `/Users/paulopotapov/.codex/worktrees/phase-1-security/myvita-app`.
- Branch: `codex/phase-1-security-20261217`.
- Remoto: `https://github.com/paulopotapov-hash/myvita.git`.
- Base original: `main`, commit `ddded8c`.
- Último commit de implementação verificado antes deste relatório: `5ab11f8a797362172d02a82920188d240281d9e4`.
- Git estava limpo, sete commits à frente da referência local `origin/main`, no início deste relatório. Isto não é verificação atualizada do estado remoto; não se fez fetch/push nesta continuação.
- Não trabalhar no checkout antigo `/Users/paulopotapov/myvita-github`, que tinha alterações de terceiros.
- O diretório de entrada da conversa pode ser outro. Confirmar sempre `pwd`, branch, HEAD e `git status` no checkout acima antes de alterar ficheiros. Preservar alterações novas de terceiros; não usar reset/clean global.
- Este relatório será guardado num commit documental posterior; o executor deve descobrir o HEAD real, sem assumir que continua no commit acima.

Tecnologias existentes: React/TypeScript/Vite, FastAPI/Python, PostgreSQL, SQLAlchemy/Alembic, Docker Compose e Nginx. Monitorização configurada no repositório com Prometheus/Grafana/Alertmanager; configuração não prova operação humana.

## 3. Trabalho efetivamente concluído

| Área | Alteração ou resultado | Limite |
|---|---|---|
| Dependências frontend | Lockfile atualizado para corrigir alertas React Router/DOM e Zod | Não prova instalação numa release externa |
| SIEM opcional | Exportador recusa redirecionamentos HTTP | SIEM não ativado; destino/contrato não aprovados |
| Logs backend | Templates de rota e omissão de identificadores desnecessários em logs operacionais/autenticação | Logs do fornecedor/proxy real por validar; auditoria privada mantém atribuição necessária |
| Invariantes administrativas | `assert` substituídos por recusas explícitas em contas, SIEM e provisionamento | Proteção não depende de execução sem `python -O` |
| Segredos | 150 candidatos em 72 ficheiros rastreados classificados; nenhum segredo de produção confirmado nesse conjunto | Não cobre toda a história Git, ignorados, cofres ou ambiente publicado |
| Documentação de privacidade | Corrigidas afirmações antigas de ausência de MFA, recuperação e proteção da auditoria; incluído estado de segurança persistido | Não constitui aprovação jurídica/clínica |
| Ferramentas locais | Docker Desktop iniciado; Engine 29.7.2, Compose 5.5.1; age/age-keygen 1.4.0 instalados via Homebrew | Verificar disponibilidade atual; não se configurou arranque automático |
| Recuperação nativa anterior | Backup real e restauro em nova base fictícia no cluster PostgreSQL local | Não prova perda do host/fornecedor |
| Recuperação Docker cifrada | Nove controlos passaram com BD/documentos, S3 local, perda da origem fictícia e destino novo | S3 e origem na mesma máquina; não é independência física/offsite real |
| TLS local | Novo ensaio reproduzível da topologia de produção, com dados fictícios e portas loopback | Certificado descartável, não CA pública/renovação ou staging remoto |
| Proxy HTTPS | `/metrics` passa a devolver 404, como no proxy HTTP | Antes devolvia SPA/200, sem payload de métricas exposto |
| Compatibilidade do teste age | Gerador fictício escolhe X25519 clássico quando age suporta o novo seletor; versões antigas continuam compatíveis | Não relaxa validador de produção, não migra chaves reais, não demonstra proteção PQ |
| Decisões de privacidade | Dossier concreto com sete decisões e ficha de aprovação | Responsáveis e aprovações continuam pendentes |

## 4. Evidência de testes — sem somar execuções sobrepostas

| Execução | Resultado comprovado | Revisão/limite |
|---|---|---|
| Backend baseline | 512 passaram | `ddded8c`, antes das correções finais; histórico |
| Regressão auth/logs/SIEM | 103 passaram | Execução anterior; não somar à suite completa |
| Regressão invariantes/contas/SIEM/autorização | 70 passaram | Execução anterior; não somar |
| Backend completo do candidato final de lógica | **519 passaram**, 3 avisos de depreciação, 160,32 s, sem skips | Código `48cfa5a`; mudanças posteriores de backend inexistentes nesta continuação; última alteração executável foi proxy/scripts |
| Privilégios PostgreSQL | Incluídos na execução de 519 com verificação obrigatória | Login local autorizado a criar roles descartáveis; não prova grants num futuro servidor |
| Ruff e mypy | Passaram; mypy 97 ficheiros | Executar em `backend/` com a configuração respetiva |
| Frontend unitários | 234 passaram | Após atualização de dependências; não repetidos na continuação documental/proxy |
| Frontend E2E | 175 passaram | Ambiente fictício local; não repetidos na última continuação |
| Scanners runtime anteriores | Zero vulnerabilidades conhecidas reportadas | Fotografia da execução anterior; repetir para a release com bases atualizadas |
| Restauro nativo local | 26 tabelas com contagens iguais, 113 constraints e 103 índices comparados, 4 entradas de triggers | Mesma instância; `--no-owner --no-privileges`; não valida ownership |
| Recuperação Docker/S3 cifrada | **9 controlos PASS** | Exclusivamente fictícia/local; ver abaixo |
| Suites dos scripts | Backup DB, documentos e offsite passaram | Offsite após ajuste de compatibilidade do age |
| Monitorização | Promtool validou configuração, 21 regras e testes de regras | Sem prova de entrega a operador |
| TLS produção local | **Exit 0** após correções | Paciente/admin fictícios, Secure/HttpOnly, MFA, logout/revogação, headers, TLS 1.2/1.3, redirect e no-store |

A execução de 519 usou uma base **nova** `myvita_phase1_final_20261217_02_test`, PostgreSQL local por socket e Python `.venv313`. O processo de testes usou chave JWT fictícia, `ENVIRONMENT=development`, `COOKIE_SECURE=false` e `MYVITA_REQUIRE_DB_PRIVILEGE_TESTS=1`. A suite destrói o schema da base de testes; nunca apontar a uma base existente com dados. Não usar os cookies não-Secure do processo de testes como configuração de produção. A base fictícia anterior foi mantida; os recursos Docker dos drills foram removidos pelos scripts.

### Recuperação Docker: o que foi realmente verificado

`postgres_backup`, `documents_backup`, `offsite_upload`, `offsite_download`, `postgres_restore`, `documents_restore`, `referential_integrity`, `document_download` e `orphan_detection` passaram. O teste:

1. Criou uma origem nova, dois documentos e relações/dados fictícios pela API.
2. Cifrou antes do upload para SeaweedFS S3 local.
3. Verificou falhas de credenciais, ausência/adulteração de objetos e falta de chave.
4. Destruiu apenas a origem fictícia e backups locais do teste.
5. Recuperou BD e documentos para recursos novos; recusou restauro sobre volume já preenchido.
6. Confirmou migrações, 26 tabelas, 59 FKs, dois documentos sem missing/orphans, diretório 0700, ficheiros 0600 e owner 999:999.
7. Validou login/MFA, downloads com bytes iguais, conversa e notificações após recuperação.

O verificador isolado reportou seis segundos, que **não são RTO operacional**. Não foi medido/aceite RPO de um fornecedor. Não confundir o resultado com bucket independente, ACL IAM reais, disco cifrado ou recuperação geográfica.

## 5. O que falhou, o que foi corrigido e o que permanece aberto

| Tentativa/problema | Causa ou limite identificado | Resolução/estado |
|---|---|---|
| Docker inicialmente indisponível | Desktop instalado, daemon parado | Iniciado e drills executados; bloqueio local resolvido |
| age/age-keygen ausentes | Ferramentas não instaladas | Instaladas; bloqueio local resolvido |
| Python 3.14 no baseline | Wheel psycopg fixada não suportava esse Python | Venv Python 3.13 usada; requirements não alterados por conveniência |
| Testes inicialmente sem JWT ou Secure em HTTP | Ambiente de teste incorreto | Corrigido só no processo de testes conforme CI |
| E2E sem Chromium exigido | Browser Playwright ausente | Instalada versão exigida; repetição passou |
| Suite baseline interrompida | Interrupção prematura durante execução | Repetição terminou; não manter alegação de deadlock confirmado |
| Regressão antiga sobreposta | Dois processos usaram a mesma base fictícia | Repetida sequencialmente; nunca partilhar base destrutiva entre processos |
| Comparação nativa de restauro | Resolver symlink do executável escapou à venv | Repetida pela venv sem desreferenciar; backup/restauro já tinham concluído |
| Mypy chamado da raiz | Não carregou configuração de backend; dois erros nessa invocação | Execução em `backend/` passou; sem supressões ou mudança de lógica |
| TLS local: rede sobreposta | Subnet fixa da topologia coincidia com rede existente | Script seleciona subnet livre e adapta proxy confiado no projeto novo; rede existente preservada |
| TLS local: `/metrics` SPA/200 | Template HTTPS não continha recusa já existente no HTTP | Regra explícita 404 adicionada; smoke passou |
| TLS 1.3 via curl do macOS | Backend SecureTransport não permitiu forçar esse protocolo | Verificação de TLS 1.2/1.3 passou com OpenSSL e validação de hostname/certificado |
| Teste offsite com age novo | Default passou a chave PQ, fora do formato clássico aceito pela imagem/validador atual | Fixture gera clássico explicitamente quando suportado; suite passou; evolução de cifragem de longo prazo continua por avaliar |
| Staging/hosting remoto | Sem conta/servidor, região, hostname e autorização de custos identificados | **Não resolvido por falta de inputs**, não por falha demonstrada do código |
| Privacidade | Sem decisor/decisões institucionalmente aprovadas | Dossier preparado; não inventar aprovação, base legal ou retenção |

As decisões de longo prazo sobre age/PQ exigem avaliação conjunta de versão de imagem, validador, geração/custódia de chaves e recuperação. Não mudar apenas regex nem ocultar avisos para obter um teste verde. O ensaio atual usa o formato já suportado e não autoriza por si só a configuração de backups clínicos de longo prazo.

## 6. Informação que o utilizador tem de indicar

Não pedir nem aceitar credenciais, tokens, chaves privadas ou documentos clínicos pelo chat. Identificadores de fornecedor/conta não secretos e decisões podem ser indicados; acesso efetivo deve usar ligação/cofre/canal seguro e privilégios mínimos.

### Infraestrutura

- Há servidor/conta já contratado? Qual fornecedor e conta/projeto (referência sem segredo)? Se não há, qual orçamento e quem autoriza contratação?
- Região aprovada para staging, produção e backups; quem revê acesso de suporte/subprocessadores.
- Hostname pretendido exclusivamente para a app e para staging; quem gere domínio/DNS. Não alterar o website por inferência.
- Modelo pretendido: VPS/VM compatível com Compose existente ou outra plataforma que será primeiro avaliada; não presumir Cloudflare.
- Quem disponibiliza diagnóstico seguro e quem é operador responsável. Não publicar SSH/BD/monitorização por conveniência.
- Destino de backup **independente do host**, conta/região, política de acessos e custódia da chave privada fora da origem.
- Canal/receiver e pessoa que recebe alertas de teste; cobertura e escalamento.
- Objetivos RPO/RTO a medir e aceitar; disponibilidade/capacidade esperadas para o piloto.

### Responsabilidade clínica e privacidade

- Entidade operadora e cada clínica responsável; contacto institucional de privacidade.
- Pessoa/função clínica, jurídica e DPO quando aplicável, com competência para decidir.
- Finalidades/fundamentos, conservação por categoria, DPIA, fornecedores/contratos/transferências, acesso de operadores e verificação de identidade.
- Decisor que autorizará a primeira publicação e condições para uso de dados reais.

Não é necessário que o utilizador desenhe a implementação técnica. Cabe ao executor apresentar uma proposta concreta de recursos/configuração, custos conhecidos e condições para aprovação quando esses inputs existirem.

## 7. Plano de execução em tarefas pequenas e verificáveis

### Tarefa A — inventário e proposta de alojamento

Entrada: fornecedor/conta disponível, ou orçamento/autorização para proposta. Primeiro verificar capacidades e contratos/regiões com documentação atual. O cloud-init existente é apenas referência técnica; auditar antes de executar, em particular armazenamento cifrado, rede e chaves SSH. Não executar scripts de formatação contra volumes existentes.

Entrega: proposta de staging e produção com recursos, portas, persistência, região, custos, acesso, backup independente e responsáveis. Aprovação de criação/custos só depois de a proposta estar concreta. Sem contratação silenciosa ou publicação.

### Tarefa B — staging remoto fictício

Entrada: conta/projeto autorizado e acesso seguro. Provisionar recursos novos e isolados; manter registo do commit e configuração sem segredos. Configurar DNS/certificado público renovável, firewall, volumes privados/cifrados, role runtime distinta do owner e cofres. Manter registo público/desenvolvimento desativados. Criar apenas fixtures de duas clínicas, pacientes e perfis com o seed já existente.

Entrega: inventário sanitizado, builds/digests, revisões de migração e staging acessível por meios aprovados. Não equivale a autorização de produção ou de dados reais.

### Tarefa C — aceitação operacional de segurança

Executar no staging real: TLS/chain/hostname/expiração/renovação; cookies/CSRF; login, expiração, revogação e logout; TOTP/recovery codes; procedimentos humanos de recuperação e entrega; RBAC, relações profissionais, isolamento entre clínicas/pacientes; documentos privados e privilégios de BD/armazenamento; cache browser/proxy/fornecedor e navegação após logout.

Usar `production_smoke.sh` e ensaios existentes como base, sem assumir que cobrem tudo. **Rever `staging_acceptance.mjs` antes de o usar como gate:** o script existente assume login 200 em vários perfis e precisa de validação de compatibilidade com MFA obrigatório/pending actions do candidato; não desligar MFA para o fazer passar. O ensaio TLS novo já cobre paciente e admin, mas não toda a matriz browser remota.

Entrega: matriz por controlo com evidência, resultado e limite; corrigir falhas reproduzíveis e testar a superfície alterada. Não executar toda a suite destrutiva contra a BD persistente de staging; usar uma base descartável separada.

### Tarefa D — operação e recuperação independente

Configurar acessos nominativos, MFA, revogação e cofre; ensaiar alerta recebido pela pessoa nomeada; confirmar logs sanitizados. No destino externo aprovado, testar upload cifrado e recuperação de BD e documentos fictícios com origem indisponível e recursos novos; validar IAM, ownership, ficheiros, chaves fora da origem e RPO/RTO medidos. Não ativar SIEM ou integrações externas sem autorização aplicável.

Entrega: evidência do operador e ensaio remoto; distinguir métricas do verificador e tempo operacional total. Não restaurar sobre qualquer base existente.

### Tarefa E — decisões clínicas/jurídicas

Entregar o dossier preenchível ao responsável por canal institucional, sem o enviar autonomamente nesta tarefa. Reconciliar respostas com inventário/DPIA/políticas. Só implementar conservação/purge após decisão competente, especificação, ensaio fictício e revisão aplicável. Não apagar registos nem fixar prazos por defeito.

Entrega: decisões/condições datadas e atribuídas; itens ainda sem decisão permanecem bloqueados. Preparação técnica não substitui aprovação.

### Tarefa F — release e primeira publicação

Rever diff final, versões e resultados; executar CI/scanners atualizados para a revisão exata; repetir testes conforme mudanças desde a evidência disponível. Criar manifesto com commit, imagens por digest, configuração sanitizada, migrações, responsáveis e provas de aceitação. Imagens locais dos ensaios **não são imagens publicadas/aprovadas de release**.

Não existe versão clínica anterior instalada para rollback. Ensaiar retirada do candidato, bloqueio de novas escritas e indisponibilidade controlada, preservando TLS/volumes/dados. Nunca prometer que voltar à base vulnerável é seguro. Downgrade/restauro não são rollback automático.

Publicar somente após autorização explícita e condições suficientes. Depois, smoke tests com contas fictícias e confirmação de alertas. Se falhar controlo crítico, interromper disponibilização e preservar evidência; não apagar volumes. Sem autorização, parar com o candidato preparado e o pedido concreto de decisão.

## 8. Documentos e scripts a ler

Estado/evidência mais recentes:

- `docs/security/SECURITY_TEST_RESULTS.md`.
- `docs/security/LOCAL_OPERATIONAL_VALIDATION_20261217.md`.
- `docs/security/APP_RELEASE_READINESS_20261217.md`.
- `docs/security/PHASE_1_SECURITY_AUDIT.md` (tem referências históricas do website fora deste âmbito).
- `docs/security/APP_TEAM_TRIAGE_20261217.md`.
- `docs/security/SECRET_SCAN_TRIAGE_20261217.md`.
- `docs/security/LOCAL_RECOVERY_VALIDATION_20261217.md`.
- `docs/security/ACCESS_CONTROL_MATRIX.md`, `ROLLBACK_PLAN.md` e `account-lifecycle.md`.
- `docs/privacy/`, sobretudo `PHASE_1_DECISION_RECORD_20261217.md`, `DPIA_DRAFT.md`, `RETENTION_MATRIX.md`, `SUBPROCESSORS.md`, `ACCESS_GOVERNANCE.md` e `DATA_INVENTORY.md`.
- `docs/p7-production-host.md`, `p7-deployment-runbook.md`, `p7-backup-and-restore.md` e `p7-secret-management.md`.

Ferramentas existentes a reutilizar após revisão: `docker-compose.prod.yml`, overlays em `deploy/host/`, `scripts/production_preflight.sh`, `production_smoke.sh`, `test_local_tls.sh`, `test_offsite_recovery.sh`, suites de backup e `backend/scripts/seed_staging.py`. Não tratar nomes `p6/p7` ou documentos históricos como autorização para alargar a tarefa a outras fases.

## 9. Prompt de continuidade a copiar para outro executor

> Continua a APP CLÍNICA My Vita apenas na Fase 1 de segurança/privacidade e preparação de deployment. Lê primeiro este relatório e os documentos de evidência referenciados. Confirma Git/branch/HEAD no checkout isolado e preserva mudanças existentes. A app ainda não foi publicada e não está na Cloudflare. Não criar uma app nova nem alterar website/GA4/SEO.
>
> O código já contém MFA/recuperação, autorização, privilégios BD, documentos privados e outros controlos. Não os reimplementar sem falha identificada. O backend completo teve 519 testes aprovados sobre a última lógica backend; frontend teve 234 unitários e 175 E2E anteriores. Docker/age já foram desbloqueados; recuperação cifrada S3 local e TLS de produção local passaram. Não somar testes sobrepostos nem apresentar esses ensaios como evidência de staging/offsite remoto.
>
> Começa pela menor tarefa desbloqueada do plano acima. Se não há conta/servidor e orçamento autorizado, prepara proposta concreta e pede apenas os inputs imprescindíveis; não criar serviços pagos nem publicar. Se os inputs já foram dados nesta conversa, reutiliza-os sem voltar a pedir. Para acesso usa canal seguro, nunca credenciais no chat. Cria staging novo com dados exclusivamente fictícios, configuração segura e contas sintéticas; não copies produção ou dados clínicos reais.
>
> Valida a revisão exata no ambiente real, incluindo MFA e entrega/verificação de recuperação, permissões e relações profissionais, isolamento, documentos, grants/ownership, TLS/cookies/sessões/logout/cache. Revê a compatibilidade do script antigo de aceitação com MFA obrigatório; não desligues MFA para o teste passar. Valida operadores, alertas, segredos e recuperação cifrada em destino independente, com recursos novos e RPO/RTO medidos. Nunca executes a suite destrutiva numa BD persistente nem restaures sobre bases existentes.
>
> Reúne decisões competentes com o dossier clínico/jurídico/DPO; não inventes prazos, bases legais, assinaturas ou aprovações e não apagues registos. Prepara manifesto de release e retirada/rollback concreto para primeira publicação. Publica só após autorização explícita e gates suficientes, depois faz smoke tests fictícios. Enquanto faltarem entradas ou decisões, documenta cada bloqueio com responsável, informação necessária e próximo passo. Conclui o trabalho reversível autorizado sem pedir confirmações repetidas; distingue implementação, prova local, prova remota e aprovação humana.

## 10. Resultado esperado da passagem

O próximo executor deve entregar mudanças concretas e evidência da tarefa escolhida, sem repetir trabalho comprovado. Se alojamento e decisores continuarem ausentes, o resultado correto é uma proposta e bloqueios precisos, não uma declaração fictícia de deployment concluído. A app não foi publicada, nenhum serviço pago foi criado e nenhuma credencial ou dado clínico real foi usado nesta intervenção.
