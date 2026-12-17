# P7 — Servidor do piloto (Hetzner Cloud, host único)

Estado: **ficheiros prontos; execução depende de conta, domínio e decisões humanas.**
Nada aqui prova conformidade — cada passo gera evidência que tem de ser guardada (ver `p7-go-live-checklist.md`).

Ficheiros: `deploy/host/` (cloud-init, encriptação do volume, TLS, wrapper `myvita-compose`).

## Decisões já tomadas neste desenho

- Um único servidor por ambiente, Ubuntu 24.04, região UE: **Nuremberg (NBG1)**. Os planos CX33 e CX23 só aparecem em NBG1 e HEL1 nas páginas oficiais consultadas a 17/12/2026 (ver `security/DEPLOYMENT_PROPOSAL_20261217.md`).
- Hostnames decididos: `app.myvita.pt` (produção) e `staging.myvita.pt` (staging), registos DNS-only na zona `myvita.pt`.
- Dados de pacientes **só** num Volume encriptado com LUKS (o Hetzner não encripta volumes do lado do fornecedor). Consequência: depois de cada reboot alguém tem de correr `unlock_and_start.sh` e escrever a passphrase. Não há reboot automático.
- HTTPS com Let's Encrypt; renovação automática às 04:17 UTC com ~15–30 s de indisponibilidade a cada ~60 dias.
- Firewall do Hetzner Cloud como perímetro principal (o Docker contorna o `ufw` nas portas publicadas).

## O que só tu (humano) podes fazer

1. **Conta Hetzner Cloud** em nome da empresa (ou dos fundadores até existir empresa). Activar 2FA. Um projeto por ambiente (staging e produção). Confirmar preço e stock na consola: a 17/12/2026 o CX33 estava a €8,99/mês sem IVA e marcado "currently unavailable"; o preço por GB dos volumes não está publicado nas páginas lidas.
2. **DNS**: quem tem acesso de edição à zona `myvita.pt` (Cloudflare) cria os registos A/AAAA de `app.myvita.pt` / `staging.myvita.pt` em modo **DNS only**, sem tocar nos registos do website.
3. **Chave SSH** própria (`ssh-keygen -t ed25519`), só a parte pública vai para o cloud-init.
4. **Passphrase LUKS** gerada e guardada num gestor de passwords partilhado pelos dois fundadores.
5. **Bucket de backups off-site** (Hetzner Object Storage noutra localização, ou outro fornecedor S3 na UE) com credenciais limitadas a esse bucket.
6. **Chaves de encriptação dos backups**: cada custódio gera uma chave no seu portátil, guarda o ficheiro no gestor de passwords e põe as chaves públicas (`age-keygen -y …`) em `OFFSITE_AGE_RECIPIENT`. A chave privada nunca vai para o servidor. Sem nenhuma chave privada, os backups off-site são irrecuperáveis.
   **[DECISÃO]** O age ≥ 1.4 gera por omissão chaves pós-quânticas (`age1pq1…`), que a imagem/validador atuais recusam (o preflight explica porquê). Ou se decide e regista gerar chaves clássicas X25519 com `age-keygen -pq=false -o myvita-backup-<nome>.key`, ou se atualiza imagem, validador e recuperação para PQ, com ensaio. Não mudar só a regex.
7. **Destino de alertas** (email ou webhook) e quem responde — ver `alertmanager.yml` (`pending-human-destination`).
8. **Commit aprovado** para o ambiente, já existente no GitHub (o repositório é público: publicar o branch é uma decisão).

## Passos

1. Consola Hetzner → criar **Firewall**: entrada TCP 443 e 80 de qualquer lado; TCP 22 só do teu IP (ou fechado e abrir quando precisas). Tudo o resto negado.
2. Criar **servidor**: Ubuntu 24.04, mínimo 4 vCPU / 8 GB RAM (baseline em `p7-production-host.md`), IPv4+IPv6, a firewall acima, e colar `deploy/host/cloud-init.yaml` em *Cloud config*, depois de substituir `<PASTE_YOUR_SSH_PUBLIC_KEY>` e `<APPROVED_COMMIT_SHA>` (SHA completo). Depois do arranque confirmar `cat /var/log/myvita-bootstrap-commit` = SHA aprovado; se existir `/var/log/myvita-bootstrap-FAILED`, clonar e fixar o commit à mão.
3. Criar **Volume** (ex.: 50 GB) ligado ao servidor, **sem** montagem automática.
4. `ssh myvita-ops@<ip>` e:
   ```sh
   sudo cloud-init status --wait
   ls /dev/disk/by-id/            # encontrar scsi-0HC_Volume_<id>
   sudo /opt/myvita/deploy/host/setup_encrypted_storage.sh /dev/disk/by-id/scsi-0HC_Volume_<id>
   ```
   Se o checkout fixado falhou, clonar, fazer `git checkout --detach <SHA aprovado>`, confirmar com `git rev-parse HEAD` e instalar `myvita-compose`.
5. Gerar `/srv/myvita-data/config/.env.production` **no host** (os segredos nunca passam por chat ou portátil):
   `sudo -u myvita-ops /opt/myvita/deploy/host/generate_env.sh staging.myvita.pt /srv/myvita-data/config/.env.production`
   (`app.myvita.pt` em produção). Preenche segredos aleatórios e hostnames, cria o ficheiro 0600, nunca sobrescreve e não imprime segredos. Os valores do bucket e as chaves públicas age ficam como placeholders até virem do fornecedor e dos custódios; `--no-offsite` só para staging fictício antes de o bucket existir. Guardar `MFA_ENCRYPTION_KEY` no cofre. Hetzner Object Storage: endpoint `https://<fsn1|nbg1|hel1>.your-objectstorage.com`; a documentação só lista SSE-C, por isso usar `OFFSITE_S3_SSE=none` (o age já cifra) ou provar o upload em staging.
6. `sudo /opt/myvita/deploy/host/unlock_and_start.sh`
7. DNS: registo A (e AAAA) de `app.<domínio>` → IP do servidor. Esperar que resolva.
8. TLS: `sudo /opt/myvita/deploy/host/tls/issue_certificate.sh <hostname> <email institucional> --staging` (teste), depois sem `--staging`. Confirmar `sudo certbot renew --dry-run`. O script usa `--agree-tos`: quem o corre aceita os termos do Let's Encrypt em nome da entidade; registar quem e quando.
9. Seguir `p7-deployment-runbook.md` a partir do passo 7: `myvita-compose preflight` (valida o env file e os overlays TLS/registry efetivamente usados), `myvita-compose up -d`, `/health`, `/ready`, `scripts/production_smoke.sh`.
10. **Teste de restauro real a partir do off-site**, num host e volume **novos** (não no servidor de origem), e registar os tempos: com a chave privada age disponível só nesse passo, `scripts/download_offsite_backup.sh --latest <dir>`, depois `scripts/verify_restore.sh <dump> --alembic-image <imagem backend> --documents <arquivo>`. `scripts/test_offsite_recovery.sh` é só o ensaio local com S3 descartável: não prova o destino remoto.
11. Reboot de teste: `sudo reboot` → `unlock_and_start.sh` → confirmar que tudo volta.

## Riscos conhecidos (não resolvidos aqui)

- ~~Backups off-site sem encriptação do lado do cliente~~ — resolvido: cifrados com `age` antes do upload (`docs/p7-backup-and-restore.md#client-side-encryption-age`).
- **Disco raiz não encriptado** (SO e imagens apenas; nenhum dado de paciente deve ir para lá — verificar com `docker info | grep "Docker Root Dir"`).
- **Reboot = indisponibilidade até desbloqueio manual.** Aceitável para um piloto; não para escala.
- `sudo` sem password para `myvita-ops` (acesso só por chave SSH). Rever quando houver mais operadores: um utilizador nominal por operador.
- `ufw limit 22/tcp` aceita qualquer origem ao nível do host; a restrição por IP está só na Cloud Firewall. Não colocar IPs no cloud-init sem os confirmar (um erro bloqueia o SSH).
- A configuração Compose deste overlay não foi renderizada com Docker neste ambiente; validar com `myvita-compose config --quiet` no servidor.
