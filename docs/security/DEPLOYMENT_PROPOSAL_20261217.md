# App clínica: proposta de staging e produção (Tarefa A)

17/12/2026. Âmbito: só a Fase 1 da app clínica, sem website, GA4 nem SEO. **Isto é uma proposta, não um deployment.** Nada foi contratado, criado, publicado ou configurado fora do checkout. Não se pediram nem usaram credenciais.

- Checkout: `/Users/paulopotapov/.codex/worktrees/phase-1-security/myvita-app`, branch `codex/phase-1-security-20261217`.
- HEAD verificado: `45a04fa` (commit documental posterior a `5ab11f8`).
- Git limpo, base `ddded8c`.
- O branch não existe no remoto (`origin/codex/phase-1-security-20261217` é desconhecido localmente).

Tipo de evidência por secção:
- **[REPO]**: lido no código.
- **[DOC-FORNECEDOR]**: lido hoje na documentação oficial, com URL.
- **[PROPOSTA]**: escolha do executor, ainda por aprovar.
- **[DECISÃO]**: só um humano com competência a pode tomar.

## 1. Inventário do que já existe [REPO]

| Peça | Estado | Reutilizar? |
|---|---|---|
| `docker-compose.prod.yml` | Serviços: PostgreSQL 16 interno (rede `data` com `internal: true`), backend `read_only` e `cap_drop ALL`, migrate como owner que provisiona a role de runtime, frontend estático, proxy Nginx (único com porta publicada: `${HTTP_PORT:-80}:8080`) e backup com upload offsite cifrado com age. Os segredos não têm valor por omissão. | Sim, sem alterações |
| `docker-compose.monitoring.yml` | Prometheus, Grafana, Alertmanager e exporters, sem portas públicas. Grafana só em loopback. | Sim |
| `deploy/host/` | `cloud-init.yaml` (Ubuntu 24.04, SSH só por chave, UTC/NTP, unattended-upgrades sem reboot, fail2ban, ufw, Docker com `data-root` no volume cifrado). `setup_encrypted_storage.sh` (LUKS2 argon2id). `unlock_and_start.sh`. Wrapper `myvita-compose`. Overlay Let's Encrypt e hooks de renovação. | Sim, depois das correções da secção 6 |
| `scripts/production_preflight.sh` | Valida segredos, domínio, CORS, role ≠ owner, chaves distintas, recipient age e `promtool` | Sim, com as lacunas F3, F4 e F12 |
| `scripts/production_smoke.sh` | HTTPS, headers, `/metrics` oculto, login com e sem MFA, gate de pending action, sondas 403/404 | Sim. Já é compatível com MFA |
| `scripts/test_local_tls.sh` | Ensaio local da topologia TLS (exit 0, registado) | Só ensaio local |
| `scripts/test_offsite_recovery.sh` | Drill completo, mas só contra SeaweedFS local descartável | **Não serve para o destino remoto** (F5) |
| `backend/scripts/seed_staging.py` | Duas clínicas fictícias. Recusa correr numa BD que tenha clínicas não-seed. | Sim |
| `scripts/staging_acceptance.mjs` | Aceitação funcional multi-perfil | **Incompatível com MFA obrigatório** (F1) |
| Hetzner | `docs/p7-hetzner-pilot-host.md` já desenhou um host único na UE | Base desta proposta |
| DNS | A zona `myvita.pt` existe na Cloudflare (plano Free) e serve o website ([CLOUDFLARE_CONFIGURATION.md](CLOUDFLARE_CONFIGURATION.md)). A app **não** está na Cloudflare. | Decidido: subdomínios nesta zona, sem novo domínio. Falta nomear quem cria os registos. |

## 2. Proposta de arquitetura [PROPOSTA]

Host único por ambiente, Docker Compose, como no desenho existente. Staging e produção ficam **em projetos Hetzner separados**: chaves SSH, firewalls e tokens distintos, sem rede privada partilhada.

| Item | Staging (fictício) | Produção (piloto) |
|---|---|---|
| Servidor | CX33: 4 vCPU partilhados, 8 GB, 80 GB NVMe | CX33 (mínimo provisório de `p7-production-host.md`). Alternativa se faltar stock ou desempenho: CPX32, 4 vCPU AMD, 160 GB. |
| Região | Nuremberg (NBG1), Alemanha | NBG1 |
| SO | Ubuntu 24.04 LTS com `deploy/host/cloud-init.yaml` | Idem |
| Volume de dados | 20 GB, LUKS2, montado em `/srv/myvita-data` | 50 GB, LUKS2. Medir o crescimento e manter 30 % livre. |
| Disco raiz | Só SO e imagens. Confirmar que não há swap no disco raiz sem cifra. | Idem |
| Backup local | `myvita_backups` no volume cifrado, 14 dias por omissão | Idem, mas a retenção é uma [DECISÃO] (D3) |
| Backup independente | Bucket próprio de staging, só com dados fictícios | Ver secção 4 |
| Imagens | Build no host a partir do commit fixado (aceitável em staging) | GHCR privado, imagens por digest (`docker-compose.registry.yml.example`) |
| TLS | Let's Encrypt, primeiro `--staging` e depois produção. Renovação 04:17 UTC. | Idem |
| Hostname | `staging.myvita.pt` (decidido pelo responsável a 17/12/2026) | `app.myvita.pt` (decidido a 17/12/2026); o apex `myvita.pt` continua a ser do website |

### Forma de entrega e DNS (decidido a 17/12/2026)

- **Web, não nativa.** A app é a SPA React já existente, servida por HTTPS e usável no telemóvel e no computador. Apps nativas (App Store/Google Play) ficam fora desta fase.
- **Sem domínio novo.** Usam-se `app.myvita.pt` (produção) e `staging.myvita.pt` (staging), na zona `myvita.pt` que já existe. O website no apex não muda.
- Registos A/AAAA para o IP de cada servidor, em modo **DNS only** (sem proxy). Assim a app continua fora da Cloudflare, como foi confirmado, e o certificado Let's Encrypt é emitido no próprio host. Pôr a app atrás do proxy da Cloudflare seria uma decisão nova, com revisão de cache, TLS e subprocessador.
- Variáveis por ambiente: `PUBLIC_DOMAIN`, `ALLOWED_HOSTS=["<host>"]` e `CORS_ORIGINS=["https://<host>"]`, com o host exato de cada ambiente.
- HSTS: o template TLS emite `max-age=63072000; includeSubDomains`. Servido por `app.myvita.pt`, só abrange `app.myvita.pt` e os seus próprios subdomínios. Não afeta `myvita.pt` nem `staging.myvita.pt`.

### Portas e firewall (Hetzner Cloud Firewall como perímetro; ufw como defesa adicional)

| Porta | Origem | Uso |
|---|---|---|
| 443/tcp | Qualquer | HTTPS (proxy → frontend e `/api`) |
| 80/tcp | Qualquer | Só redirect HTTPS e desafio HTTP-01 do Let's Encrypt |
| 22/tcp | Só IPs nominais dos operadores, ou fechada e aberta por janela | Administração |
| Todas as outras | Negadas | PostgreSQL 5432, backend 8000, frontend/proxy 8080 e monitorização 9090/9093/9100/9115/9187 ficam só nas redes Docker internas. Grafana 3000 só por túnel SSH. |
| Saída | Restringir a 443/80 (apt), 53 e 123 | Registry, Let's Encrypt, bucket de backup, recetor de alertas |

## 3. Custos conhecidos [DOC-FORNECEDOR]

Fonte: páginas oficiais Hetzner consultadas a 17/12/2026. Valores em EUR, sem IVA. **No momento da consulta, todos os planos apareciam como "currently unavailable"**: confirmar o stock antes de aprovar.

| Item | Preço | Fonte |
|---|---|---|
| CX33, 4 vCPU / 8 GB / 80 GB, NBG1 ou HEL1 | €8,99/mês (máximo) ou €0,0144/h | https://www.hetzner.com/cloud/cost-optimized/ |
| CX23, 2 vCPU / 4 GB (mínimo de teste) | €5,99/mês ou €0,0096/h | idem |
| CPX32, 4 vCPU / 8 GB / 160 GB | €35,99/mês em NBG1, €30,49/mês em HEL1 | https://www.hetzner.com/cloud/regular-performance/ |
| CCX23, 4 vCPU dedicados / 16 GB | €86,49/mês em NBG1 | https://www.hetzner.com/cloud/general-purpose/ |
| IPv4 | Incluído no preço do plano | páginas de planos |
| Tráfego | 20 TB incluídos na UE | páginas de planos |
| Snapshots | €0,0143/GB/mês | páginas de planos |
| Object Storage | €6,49/mês com 1 TB de armazenamento e 1 TB de egress incluídos. Excedente a €0,0087/TB-hora. Localizações: FSN1, NBG1, HEL1. | https://www.hetzner.com/storage/object-storage/ e https://docs.hetzner.com/storage/object-storage/overview/ |
| Volumes | **Preço por GB não publicado** nas páginas lidas (https://www.hetzner.com/cloud/block-storage/). Confirmar na calculadora da consola. | — |
| Let's Encrypt | Sem custo | — |
| Backup noutro fornecedor (OVHcloud, Scaleway) | **Não confirmado.** As páginas de preços da OVHcloud não mostraram a tabela; a Scaleway recusou o acesso (403). | — |

Estimativa mensal **conhecida**, com servidores CX33 e sem IVA:
- staging €8,99 (ou só as horas usadas, se o servidor for apagado depois da aceitação);
- produção €8,99;
- Object Storage Hetzner €6,49 por projeto que o use;
- volumes: valor por confirmar.

Não há outros custos conhecidos. Domínio, recetor de alertas e destino de backup externo ficam por orçamentar.

## 4. Backup independente do host [PROPOSTA + DECISÃO]

O backup já é cifrado com age **antes** do upload, com a chave privada fora do servidor (`docs/p7-backup-and-restore.md`). Opções:

| Opção | Independência | Custo conhecido | Notas |
|---|---|---|---|
| **A (recomendada)**: Object Storage noutro fornecedor da UE, em conta própria | Fornecedor, conta e localização diferentes do host | Por confirmar | A OVHcloud anuncia versioning e Object Lock (WORM). Preço por confirmar na consola. |
| B: Hetzner Object Storage em HEL1, num projeto separado | Localização e credenciais diferentes; **mesmo fornecedor e mesma relação contratual** | €6,49/mês | Versioning e Object Lock anunciados. **Só SSE-C**, ver F2. |

Em qualquer das opções:
- chave de acesso limitada ao bucket e ao prefixo;
- versioning ou Object Lock ativos (`scripts/check_offsite_bucket.sh` verifica-os);
- pelo menos dois custódios da chave privada age, em cofre e fora do servidor;
- ensaio de recuperação num host **novo** (secção 7, Tarefa D).

## 5. Responsáveis e acesso [DECISÃO]

| Papel | Funções | Estado |
|---|---|---|
| Titular da conta do fornecedor | 2FA, faturação, projetos separados por ambiente | Por nomear |
| Operador(es) | Chaves SSH nominais, desbloqueio LUKS depois de cada reboot, deploy, rotação de segredos | Por nomear (≥ 2 para cobertura) |
| Gestor DNS | Registos A/AAAA de `app.myvita.pt` e `staging.myvita.pt` na zona Cloudflare de `myvita.pt`, sem mexer nos registos do website | Por nomear (quem tem acesso de edição à zona) |
| Custódios das chaves | Passphrase LUKS, chaves privadas age, cabeçalho LUKS | Por nomear (≥ 2) |
| Recetor de alertas | Recebe e confirma o alerta de teste; escalamento | Por nomear. Não existe fornecedor de email. |
| Aprovador do orçamento | Contratação | Por nomear |
| Responsável clínico, jurídico e DPO | D1–D7 em `../privacy/PHASE_1_DECISION_RECORD_20261217.md` | Por nomear |
| Autorizador da publicação | Tarefa F | Por nomear |

Os acessos são dados por canal seguro ou cofre, nunca pelo chat.

## 6. Auditoria: problemas encontrados

Estado a 17/12/2026 na secção 6.1, a seguir à tabela.

| ID | Ficheiro | Problema | Impacto | Correção proposta |
|---|---|---|---|---|
| F1 | `scripts/staging_acceptance.mjs` | Espera `200` no login de todos os perfis e usa `GET /staff` logo a seguir. O seed cria staff com `require_password_change=True` (valor por omissão de `StaffCreateRequest`), por isso médico e enfermeiro ficam em `pending_action=password_change` e qualquer endpoint clínico responde `403` com `X-Account-Action-Required`. `staffList.find` falha com um TypeError e o script termina a meio. Depois de enrolados em MFA, o login passa a `202` e as verificações de login falham. | Não serve de gate de staging com produção real (`MFA_REQUIRED_FOR_STAFF=true`) | Suportar `202` → `/auth/mfa/verify` com seeds TOTP fictícios vindos do cofre de staging. Tratar `pending_action` como BLOCKED explícito (e verificar o gate) em vez de falhar. Passo de preparação único: troca de password e enrolamento TOTP. Manter menos de 10 logins por minuto (`LOGIN_RATE_LIMIT=10/minute`). **Não desligar o MFA.** |
| F2 | `docker-compose.prod.yml`, `.env.production.example`, `upload_offsite_backup.sh` | `OFFSITE_S3_SSE` vale `AES256` (SSE-S3) por omissão. O Hetzner Object Storage só aceita SSE-C. | Upload provavelmente recusado na opção B; nunca foi testado contra a Hetzner | Usar `OFFSITE_S3_SSE=none` só nesse destino, porque a cifra age já protege o conteúdo; documentar e testar no Tarefa D. Não relaxar o age. |
| F3 | `scripts/production_preflight.sh` | Só faz render de `prod` e `monitoring`. O runbook (passo 7) exige também os overlays TLS (`deploy/host/docker-compose.tls-letsencrypt.yml`) e registry. | Um erro no overlay TLS passa despercebido | Incluir os overlays efetivamente usados (os mesmos de `myvita-compose`) |
| F4 | `production_preflight.sh` | Lê as variáveis do shell, não do `--env-file`. Se o operador não fizer `set -a`, o script diz BLOCKED ou valida outro ambiente. | Falso bloqueio ou validação errada | Aceitar o caminho do env file, ou documentar `set -a; . env; set +a` |
| F5 | `docs/p7-hetzner-pilot-host.md`, passo 10 | Chama "restauro real a partir do off-site" ao `test_offsite_recovery.sh`, que só usa SeaweedFS local | Evidência enganadora | Drill remoto: `download_offsite_backup.sh` + `verify_restore.sh` + restauro em host e volume novos, cronometrado |
| F6 | `deploy/host/cloud-init.yaml` | `git clone` de `main` sem commit fixado e com `\|\| true`. Se o repositório for privado, falha em silêncio. O branch da Fase 1 não está no remoto. | Pode instalar código diferente do candidato | Fixar o commit (checkout do SHA aprovado) ou usar imagens por digest; tirar `\|\| true` ou verificar depois |
| F7 | `deploy/host/cloud-init.yaml` | `myvita-ops` tem `NOPASSWD:ALL`; `ufw limit 22/tcp` fica aberto a qualquer origem ao nível do host | O perímetro depende só da Cloud Firewall | Utilizadores nominais por operador; ufw 22 só a partir dos IPs dos administradores; rever o sudo |
| F8 | `deploy/host/tls/issue_certificate.sh` | Usa `--agree-tos` | A aceitação dos termos do Let's Encrypt é do operador | Manter, mas registar quem aceita e quando; o executor nunca a corre por iniciativa própria |
| F9 | `docs/p7-hetzner-pilot-host.md` | Diz "Falkenstein/Nuremberg" e "preços subiram em 2026". O CX33 só aparece em NBG1/HEL1; não se encontrou aviso de subida de preços nas páginas lidas. | Pequena imprecisão | Atualizar com esta proposta |
| F10 | Volumes Hetzner | A documentação não diz que os volumes são cifrados pelo fornecedor (https://docs.hetzner.com/cloud/volumes/faq/) | Confirma que o LUKS é necessário | Manter o LUKS e fazer backup do cabeçalho fora do host |
| F11 | Disponibilidade | Planos sem stock no momento da consulta | Atraso | Confirmar na consola; alternativa CPX32 |
| F12 | `p7-hetzner-pilot-host.md` passo 6, `upload_offsite_backup.sh`, preflight | Manda correr `age-keygen -o …`. Com age ≥ 1.4 isso gera uma chave PQ por omissão, que o validador (regex X25519 `age1…{58}`) e a imagem atuais recusam. | O operador fica bloqueado, ou é tentado a mudar a regex | [DECISÃO] Ou chaves clássicas com `age-keygen -pq=false`, conscientemente e registado, ou atualizar em conjunto imagem, validador e recuperação para PQ, com ensaio. **Não mudar só a regex.** |

**F1 corrigido (prova local, não remota).** O `staging_acceptance.mjs` segue agora o contrato de MFA obrigatório e nunca desliga o MFA:
- um login 202 é completado com TOTP;
- as pending actions têm o gate verificado e, sem preparação, a execução termina como BLOCKED (exit 3);
- a preparação explícita (`STAGING_ACCEPTANCE_PREPARE=yes`) faz a troca de password forçada e o enrolamento TOTP das contas fictícias pela API real, com estado num ficheiro 0600 fora do Git;
- logins e verificações MFA respeitam o rate limit e nenhum passo TOTP é reutilizado.

A primeira execução revelou também uma falha que o script antigo escondia. A autorização clínica exige uma associação ativa à equipa de cuidados, e o seed não a cria. Agora é o admin da clínica que associa o médico e o enfermeiro pela API (`POST /patients/{id}/care-team`). Foi acrescentada a recusa de um médico sem associação na mesma clínica.

`scripts/test_local_tls.sh` inclui as três execuções. O resultado local de 17/12/2026 foi **exit 0**:
- sem estado MFA: BLOCKED (exit 3), como esperado;
- preparação: 64/64;
- estado estável: 46/46, com password + TOTP para todos os admins e profissionais.

Não foram usados dados reais. O ambiente descartável foi removido.

### 6.1 Estado das correções (17/12/2026)

| ID | Estado | O que mudou | Prova |
|---|---|---|---|
| F1 | **Corrigido** | `staging_acceptance.mjs` com MFA, pending actions e equipa de cuidados | Local: `test_local_tls.sh` exit 0 |
| F2 | **Mitigado, por provar** | O preflight avisa quando o endpoint é `*.your-objectstorage.com` (Hetzner) e `OFFSITE_S3_SSE≠none`; template e guia explicam `none` (o age já cifra) | Local: aviso testado. Upload real só na Tarefa D |
| F3 | **Corrigido** | `production_preflight.sh -f <overlay>` e `myvita-compose preflight` validam os overlays TLS e registry efetivamente usados | Local: render com o overlay Let's Encrypt |
| F4 | **Corrigido** | `--env-file` lido literalmente (nunca executado), exige 0600, com a mesma precedência do compose. Novos bloqueios: placeholders do offsite, registo público, host/CORS ≠ `PUBLIC_DOMAIN`, chave MFA inválida | Local: 12 casos (secção 6.2). O modo CI sem env file continua a passar |
| F5 | **Corrigido (doc)** | O guia separa o ensaio local do drill remoto: `download_offsite_backup.sh` + `verify_restore.sh` num host novo | Execução só na Tarefa D |
| F6 | **Corrigido** | `cloud-init` faz checkout de `<APPROVED_COMMIT_SHA>`; se falhar, `/opt/myvita` não é criado e fica registado `/var/log/myvita-bootstrap-FAILED`. O repositório é **público** | Local: simulação com SHA real e com placeholder |
| F7 | **Por decidir** | Documentado: sudo nominal por operador e IPs de SSH só na Cloud Firewall. Não se puseram IPs no cloud-init, porque um erro bloquearia o SSH | — |
| F8 | **Corrigido (doc)** | A aceitação dos termos Let's Encrypt é do operador e fica registada | — |
| F9 | **Corrigido (doc)** | Região NBG1, planos e preços com data no guia Hetzner | — |
| F10 | Sem mudança | O LUKS mantém-se necessário | — |
| F11 | Sem mudança | Confirmar stock na consola | — |
| F12 | **Por decidir, agora explícito** | O preflight recusa `age1pq1…` com explicação, valida cada recipient como o upload faz e indica `age-keygen -pq=false` como opção a decidir. A regex do upload não mudou | Local: chave PQ recusada, chave clássica aceite |

Novo: `deploy/host/generate_env.sh <hostname> <ficheiro> [--no-offsite]` gera os segredos **no host**, cria o ficheiro em 0600, nunca sobrescreve e não imprime valores. Os dados do bucket e as chaves age ficam como placeholders. Assim nenhum segredo precisa de passar por chat ou portátil.

### 6.2 Evidência local dos testes do preflight (dados fictícios)

1. O gerador `--no-offsite` cria o ficheiro em 0600.
2. Recusa sobrescrever.
3. O preflight com o env de staging e o overlay TLS dá exit 0 (3 ficheiros compose).
4. O gerador com offsite lista os 5 placeholders em falta.
5. O preflight bloqueia esses placeholders.
6. A chave age PQ é bloqueada.
7. Uma chave clássica com o endpoint Hetzner dá exit 0, com aviso de SSE.
8. Com `OFFSITE_S3_SSE=none` dá exit 0, sem aviso.
9. Um env file em 0644 é bloqueado.
10. Registo público é bloqueado.
11. Host diferente de `ALLOWED_HOSTS` é bloqueado.
12. Uma chave MFA inválida é bloqueada.

Os valores CI do workflow continuam a passar com exit 0. `myvita-compose preflight` não foi executado: exige o volume montado num host real.

## 7. Sequência depois da aprovação (tarefas B–F, sem executar)

- **B.** Projeto de staging, servidor, firewall, volume LUKS, DNS e certificado. Commit fixado. Seed fictício. Correções F1, F3, F4 e F6 ensaiadas primeiro no ensaio TLS local.
- **C.** `production_smoke.sh` (paciente; admin com TOTP do cofre) e `staging_acceptance.mjs` corrigido. Matriz de controlos com evidência. A suite destrutiva só corre contra uma base descartável separada.
- **D.** Bucket independente, `check_offsite_bucket.sh`, upload cifrado, recuperação num host e volume **novos** com a origem indisponível, RPO/RTO cronometrados e alerta de teste recebido por uma pessoa.
- **E.** O dossier D1–D7 segue pelo canal institucional do responsável.
- **F.** Manifesto (commit, digests, migrações, configuração sanitizada) e ensaio de retirada. Só se publica com autorização explícita.

Os objetivos atuais de RPO 24 h e RTO 4 h (`docs/operations.md`) são metas de engenharia, **não aceites**: [DECISÃO].

## 7.1 Tarefa B (staging remoto): o que está pronto e o que bloqueia

Pronto no repositório:
- cloud-init fixado a um commit;
- gerador de env no host;
- preflight completo;
- seed fictício;
- aceitação com MFA;
- smoke;
- TLS Let's Encrypt;
- hostnames decididos (`staging.myvita.pt`).

Bloqueios, sem os quais o executor não deve criar nada:

| Bloqueio | Responsável | Informação necessária | Próximo passo |
|---|---|---|---|
| Conta/projeto Hetzner de staging | Titular da conta | Referência do projeto (sem tokens); acesso por chave SSH do operador | O titular cria o projeto com 2FA e diz qual é |
| Orçamento | Aprovador | Valor mensal aprovado (estimativa conhecida: €8,99/mês + volume) | Aprovação explícita |
| Commit no GitHub | Paulo | Publicar o branch `codex/phase-1-security-20261217` (o repositório é **público**: os documentos de segurança ficam visíveis) ou fazer merge revisto | Decidir push/PR; depois fixar o SHA no cloud-init |
| DNS `staging.myvita.pt` | Quem edita a zona Cloudflare | Registo A/AAAA DNS-only para o IP do servidor | Criar depois de o servidor existir |
| Chave SSH do operador | Operador | Só a chave **pública** | Colar no cloud-init |
| Email para o Let's Encrypt | Operador | Endereço institucional para avisos de expiração | Indicar ao correr `issue_certificate.sh` |

## 8. Inputs que faltam (sem segredos)

| # | Informação | Quem decide | Bloqueia |
|---|---|---|---|
| 1 | Fornecedor do host (Hetzner proposto) e referência da conta/projeto. A conta já existe? | Titular / aprovador do orçamento | B–F |
| 2 | Região (NBG1 proposta) para staging, produção e backup | Operador + DPO (D5) | B, D |
| 3 | Hostnames **decididos**: `app.myvita.pt` e `staging.myvita.pt`. Falta: quem cria os registos na zona Cloudflare e confirmar o modo "DNS only" (recomendado: sem proxy, a app fica fora da Cloudflare e o Let's Encrypt HTTP-01 funciona no host) | Dono do domínio | B |
| 4 | Orçamento mensal e quem o aprova | Aprovador | B |
| 5 | Destino de backup independente (opção A ou B) e custódios da chave age, com escolha clássica ou PQ (F12) | Operador + DPO | D |
| 6 | Quem recebe alertas e por que canal (email/webhook) | Entidade operadora (D7) | D |
| 7 | RPO/RTO a aceitar | Entidade operadora + clínica | D |
| 8 | Responsáveis clínico, jurídico e DPO | Entidade operadora / clínica (D1) | E, F |

Enquanto estes inputs faltarem, a Fase 1 continua aberta. Não houve deployment, publicação, contratação nem uso de dados reais.
