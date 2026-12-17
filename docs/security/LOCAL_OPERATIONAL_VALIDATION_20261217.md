# Desbloqueio e ensaios operacionais locais — app clínica

17/12/2026. Código inicial `667076a`, branch `codex/phase-1-security-20261217`. Git limpo antes de alterações. Nenhuma publicação, contratação, configuração do website, envio a terceiros ou acesso a dados clínicos reais.

## Ferramentas desbloqueadas

Docker Desktop já instalado, iniciado nesta sessão; daemon respondeu com versão 29.7.2, Compose 5.5.1. Instalado `age` por Homebrew, incluindo `age-keygen`, ambos v1.4.0. Não se alterou a configuração de arranque automático, nem se apagaram recursos de outros projetos.

## Recuperação cifrada de BD e documentos

`bash scripts/test_offsite_recovery.sh` terminou com exit 0 e nove controlos PASS: postgres_backup, documents_backup, offsite_upload, offsite_download, postgres_restore, documents_restore, referential_integrity, document_download e orphan_detection.

O script criou uma rede/volumes/contentores exclusivos com sufixo aleatório e fixtures via API; usou SeaweedFS S3 local, cifragem age antes do upload, destruição da origem fictícia e recuperação para nova BD/volume. Confirmou recusa de credenciais erradas, objetos ausentes/adulterados, falta de chave e segundo restauro sobre volume já preenchido. Testou pruning somente no bucket fictício. Nenhuma base existente ou bucket remoto foi utilizado.

A verificação isolada confirmou 26 tabelas, 59 FKs, revisão Alembic `5a6b7c8d9e0f`, dois documentos, zero ficheiros em falta/órfãos e verificação de migrações. Ficheiros restaurados com modo 0600, diretório 0700 e owner 999:999. A app recuperada validou login/MFA, lista/download dos documentos com bytes iguais, conversa e notificações; a deteção posterior de missing/orphan também passou. O verificador isolado reportou 6 segundos; **não é RTO operacional**. O script removeu apenas os recursos descartáveis que criou.

Limite: origem e S3 em contentores na mesma máquina/daemon. Prova o mecanismo cifrado de recuperação e a perda da origem simulada, não independência física, recuperação do fornecedor, ACL IAM do destino real, custódia externa de chaves, RPO/RTO aceites ou disaster recovery geográfico. Estes dependem da escolha e disponibilização do alojamento e destino remoto.

## Suites dos scripts e monitorização

- `test_backup_scripts.sh` e `test_documents_backup_scripts.sh`: passaram.
- `test_offsite_backup_scripts.sh`: passou após adaptação do gerador das chaves fictícias à versão instalada. age 1.4 gera PQ por defeito; o validador/imagem atuais aceitam X25519 clássico. O teste escolhe explicitamente esse formato quando a flag existe; versões antigas continuam compatíveis. Não foram desativadas validações nem alteradas chaves/backups reais. Avisos de segurança futura do age permanecem visíveis. Antes de escolher proteção de longo prazo para backups clínicos, avaliar atualização conjunta de imagem/validador/recuperação para PQ; este ensaio não prova essa proteção. Referência verificada: [release oficial age v1.4.0](https://github.com/FiloSottile/age/releases/tag/v1.4.0).
- Promtool v3.5.0: configuração válida, 21 regras reconhecidas e testes de regras de alerta passaram. Não prova entrega a operador ou disponibilidade de um receiver externo.

## Ensaio TLS reproduzível

Novo `scripts/test_local_tls.sh`: usa Compose de produção e template TLS existente, certificados descartáveis por um dia e confiança apenas no processo curl. Mantém ENVIRONMENT=production, cookies Secure, MFA obrigatório e role BD distinta do owner. Cria fixtures com o seed existente. Não altera DNS, hosts ou trust store do sistema. Portas expostas apenas em 127.0.0.1:18080/18443. Escolhe subnet sem sobreposição e adapta o único proxy de confiança no ambiente descartável. Requer Compose com suporte a `!override` (>=2.24.4), Docker, OpenSSL, Python, curl e jq. Não é staging remoto persistente.

Primeira tentativa encontrou sobreposição com rede Docker já existente; o ensaio passou a escolher uma subnet livre, sem modificar a rede existente. Nova tentativa chegou ao smoke e encontrou `/metrics` a devolver a SPA com 200 no template TLS, enquanto o HTTP já recusava com 404. Não havia payload de métricas exposto. Adicionada recusa explícita idêntica no TLS; validação final registada abaixo.

## Decisões fora da execução local

Alojamento remoto ainda sem fornecedor/conta/região disponibilizados. Não criar serviços pagos sem autorização aplicável. Falta responsável clínico/jurídico/DPO identificado para decisões; dossier preenchível em [PHASE_1_DECISION_RECORD_20261217.md](../privacy/PHASE_1_DECISION_RECORD_20261217.md). Não se inventaram bases legais ou prazos, nem se executou eliminação. Fase 1 continua aberta.

Validação final do ensaio TLS: **exit 0**. Smoke passou para paciente e admin fictícios; admin teve gate MFA obrigatório, enrolamento TOTP e login por challenge com recovery code, sem sessão antes do fator. Cookies Secure/HttpOnly, scope/SameSite do challenge, logout/revogação, headers, health/readiness, frontend, ausência de schema JSON e `/metrics` 404 passaram. Handshakes TLS 1.2 e 1.3 verificaram hostname/certificado com OpenSSL; macOS curl/SecureTransport não permitiu forçar TLS 1.3 numa tentativa anterior, pelo que a medição de protocolos usa OpenSSL. Redirect HTTP e API `no-store` através do proxy passaram. Todos os recursos e segredos desse projeto descartável foram removidos ao terminar. Imagens de build e caches podem permanecer locais, sem dados de pacientes.

O certificado é autoassinado, descartável e explicitamente confiado só pelo cliente do ensaio. Não demonstra certificado público, renovação, DNS, encriptação de disco, isolamento físico ou comportamento de cache do fornecedor/browser real. Não foi repetida a suite backend de 519 nem E2E frontend, porque as mudanças executáveis desta continuação se limitam ao proxy TLS e scripts de ensaio; o ensaio real usa as imagens construídas do candidato atual e valida a regra modificada.

## Aceitação de staging com MFA obrigatório (17/12/2026)

`scripts/staging_acceptance.mjs` era incompatível com o candidato:
- os profissionais do seed ficavam em `password_change`, e o script parava com TypeError;
- contas com MFA respondem 202 ao login;
- sem associação à equipa de cuidados, a escrita clínica é recusada.

O script passou a seguir o contrato de `account-lifecycle.md` sem desligar o MFA, e `test_local_tls.sh` corre-o em três modos.

Resultado: **exit 0** em topologia de produção local, só com fixtures e loopback.
- Sem estado MFA: BLOCKED, exit 3.
- Preparação: 64/64, incluindo gates `password_change` e `mfa_setup`, troca forçada, enrolamento TOTP, desafio 202 sem sessão e cookie de desafio Secure/HttpOnly/SameSite=Strict com path limitado, associação clínica pelo admin e recusa sem associação.
- Estado estável: 46/46.

A primeira tentativa terminou com exit 1 (53/60): as escritas clínicas eram recusadas por falta de associação, e a correção foi associar pela API, sem alterar a autorização. Recursos descartáveis removidos; nenhum contentor ou volume do ensaio ficou ativo.

Não prova staging remoto, DNS, certificado público nem o comportamento do browser real.
