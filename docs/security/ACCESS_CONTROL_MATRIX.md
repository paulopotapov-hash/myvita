# Matriz de acesso — Fase 1

Fonte detalhada da app: docs/security-hardening.md, docs/pilot-access-matrix.md e backend/app/core/clinical_access.py. Matriz operacional de produção ainda não confirmada.

|Ator|Operações|Âmbito|
|---|---|---|
|Anónimo|Login, recuperação genérica, convite/pre-sessão conforme token; registos só se flags autorizam|Sem acesso clínico; produção desativa registo público|
|Paciente|Consulta do próprio perfil, dados, documentos, consentimentos e mensagens permitidas|Próprio paciente/tenant; sem administração ou escrita clínica|
|Médico/enfermeiro|Leitura/escrita clínica conforme operação e relação de cuidados ativa|Clínica da sessão e pacientes atribuídos|
|Administrativo/receção|Operações de agenda/pedidos conforme perfil|Clínica da sessão; sem conteúdo clínico/reason indevido|
|Administrador de clínica|Equipa/contas e operações administrativas autorizadas|Só clínica da sessão; não ganha leitura clínica por ser administrador|
|Operador de infraestrutura|Procedimentos externos aprovados|Sem role frontend ou acesso clínico implícito|

API é a fronteira: valida sessão/revogação/role/clinic_id no servidor; IDs/claims do frontend não conferem autoridade. Base PostgreSQL não tem isolamento RLS comprovado neste relatório; autorização é de aplicação e privilégios BD devem ser confirmados no ambiente. Documentos servidos por endpoint autenticado, sem presumir URLs públicas/assinadas. Testes sintéticos cobrem dois tenants e múltiplos pacientes, BOLA/IDOR, funções e relação profissional/paciente. Não se acedeu a pacientes reais.
