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
| DNS | A zona `myvita.pt` existe na Cloudflare (plano Free) e serve o website ([CLOUDFLARE_CONFIGURATION.md](CLOUDFLARE_CONFIGURATION.md)). A app **não** está na Cloudflare. | Um subdomínio da app exige um registo nessa zona → [DECISÃO] de quem a gere |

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
| Hostname | `<staging-app>.<domínio>` [DECISÃO] | `<app>.<domínio>` [DECISÃO], nunca o apex do website |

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
| Gestor DNS | Registo A/AAAA do hostname da app na zona do domínio | Por nomear |
| Custódios das chaves | Passphrase LUKS, chaves privadas age, cabeçalho LUKS | Por nomear (≥ 2) |
| Recetor de alertas | Recebe e confirma o alerta de teste; escalamento | Por nomear. Não existe fornecedor de email. |
| Aprovador do orçamento | Contratação | Por nomear |
| Responsável clínico, jurídico e DPO | D1–D7 em `../privacy/PHASE_1_DECISION_RECORD_20261217.md` | Por nomear |
| Autorizador da publicação | Tarefa F | Por nomear |

Os acessos são dados por canal seguro ou cofre, nunca pelo chat.

## 6. Auditoria: problemas encontrados

Nenhum destes problemas foi corrigido nesta tarefa. Os estados possíveis são "por corrigir" e "por decidir".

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

## 7. Sequência depois da aprovação (tarefas B–F, sem executar)

- **B.** Projeto de staging, servidor, firewall, volume LUKS, DNS e certificado. Commit fixado. Seed fictício. Correções F1, F3, F4 e F6 ensaiadas primeiro no ensaio TLS local.
- **C.** `production_smoke.sh` (paciente; admin com TOTP do cofre) e `staging_acceptance.mjs` corrigido. Matriz de controlos com evidência. A suite destrutiva só corre contra uma base descartável separada.
- **D.** Bucket independente, `check_offsite_bucket.sh`, upload cifrado, recuperação num host e volume **novos** com a origem indisponível, RPO/RTO cronometrados e alerta de teste recebido por uma pessoa.
- **E.** O dossier D1–D7 segue pelo canal institucional do responsável.
- **F.** Manifesto (commit, digests, migrações, configuração sanitizada) e ensaio de retirada. Só se publica com autorização explícita.

Os objetivos atuais de RPO 24 h e RTO 4 h (`docs/operations.md`) são metas de engenharia, **não aceites**: [DECISÃO].

## 8. Inputs que faltam (sem segredos)

| # | Informação | Quem decide | Bloqueia |
|---|---|---|---|
| 1 | Fornecedor do host (Hetzner proposto) e referência da conta/projeto. A conta já existe? | Titular / aprovador do orçamento | B–F |
| 2 | Região (NBG1 proposta) para staging, produção e backup | Operador + DPO (D5) | B, D |
| 3 | Hostnames da app e do staging, e quem gere o DNS da zona | Dono do domínio | B |
| 4 | Orçamento mensal e quem o aprova | Aprovador | B |
| 5 | Destino de backup independente (opção A ou B) e custódios da chave age, com escolha clássica ou PQ (F12) | Operador + DPO | D |
| 6 | Quem recebe alertas e por que canal (email/webhook) | Entidade operadora (D7) | D |
| 7 | RPO/RTO a aceitar | Entidade operadora + clínica | D |
| 8 | Responsáveis clínico, jurídico e DPO | Entidade operadora / clínica (D1) | E, F |

Enquanto estes inputs faltarem, a Fase 1 continua aberta. Não houve deployment, publicação, contratação nem uso de dados reais.
