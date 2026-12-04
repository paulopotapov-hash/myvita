# Hyperspace — Contratos de API

Prefixo comum: `/api/v1`. Sessão por cookie HttpOnly; métodos não seguros exigem `X-CSRF-Token`. `clinic_id` vem sempre da sessão. Listas paginadas devolvem `X-Total-Count`. Erros: 401 (sem sessão), 403 (sem permissão ou ação de conta pendente, com `X-Account-Action-Required`), 404 (fora do âmbito, incluindo outra clínica), 409 (conflito ou versão desatualizada), 422 (validação), 429 (rate limit).

Legenda: **[existente]** reutilizado tal como está · **[alterado nesta fase]** aditivo e testado · **[proposto]** contrato para implementar, ainda inexistente.

## Dashboard profissional

| Uso | Contrato |
|---|---|
| Consultas de hoje / próximos dias (próprias) | **[alterado]** `GET /scheduling/agenda?from=YYYY-MM-DD&to=YYYY-MM-DD[&staff_id]`. Itens: `id, patient_id, scheduled_at, ends_at, status, patient_name, appointment_type, patient_confirmed`. Sem `staff_id`: a agenda do próprio (médico, enfermagem, fisioterapia); com `staff_id`: só receção/admin. 403 fora disso; 422 com intervalo inválido (máx. 31 dias) |
| Conversas por ler | **[existente]** `GET /conversations?page&page_size` (`unread_count` por conversa); só médico/enfermagem |
| Notificações por ler | **[existente]** `GET /notifications/unread-count` |
| Pedidos de consulta pendentes | **[existente]** `GET /appointment-requests?status=pending&page=1&page_size=1` (total em `X-Total-Count`); clínicos veem a equipa de cuidados, receção/admin a clínica |
| Os meus pacientes | **[existente]** `GET /patients?page&page_size` (equipa de cuidados para clínicos) |

Estados: cada painel tem carregamento, erro com "Tentar novamente" e vazio próprios; um painel com erro não bloqueia os outros.

## Agenda, consultas e receção

**[alterado]** `GET /appointments`

| Parâmetro | Tipo | Regra |
|---|---|---|
| `page`, `page_size` | int | 1…, 1–100 |
| `from`, `to` | data local de Lisboa | ambos ou nenhum; `to ≥ from`; até 31 dias |
| `staff_id` | uuid | restringe ao profissional |
| `patient_id` | uuid | restringe ao paciente (ficha clínica) |
| `status` | `scheduled\|confirmed\|completed\|cancelled\|no_show`, repetível | restringe |
| `search` | 1–100 caracteres | substring do nome do paciente, sem distinção de maiúsculas; não fica registado na auditoria |

Resposta (staff): `AppointmentPublic` + `patient_name`, `staff_name`. Âmbito: paciente → as suas; receção/admin → toda a clínica; clínicos → equipa de cuidados. Os filtros aplicam-se depois do âmbito e só o restringem. Testes: `backend/tests/test_appointment_filters_hyperspace.py`.

Mudanças de estado **[existente]**:

- `PATCH /appointments/{id}` com `{status}`: transições `scheduled→confirmed`, `confirmed→completed|no_show`; outras respondem com erro de validação/conflito.
- `POST /appointments/{id}/cancel`.
- Criar e reagendar: `POST /appointments`, `PATCH /appointments/{id}` (`scheduled_at`, `staff_id`, …), com bloqueio de dupla marcação no servidor (409).
- Pedidos do MyChart: `POST /appointment-requests/{id}/accept|propose|reject`.

**[proposto] Check-in (presença)**

`POST /appointments/{id}/check-in` → `200 AppointmentPublic` com `checked_in_at`, `checked_in_by_name`.

- Autorização: receção (`staff_role=admin`), clínicos atribuídos.
- Regras: só no dia da consulta, só em `scheduled`/`confirmed`; idempotente (um segundo check-in devolve o mesmo estado); 409 se cancelada; evento de auditoria `APPOINTMENT_CHECKED_IN`.
- Requer: coluna `checked_in_at` + migração.
- Reversão: `POST /appointments/{id}/check-in/undo` com motivo.

**[proposto] Salas**

- `GET /rooms` e `POST /rooms` (admin): `{id, name, active}` por clínica.
- `PATCH /appointments/{id}` com `room_id`.
- Conflito de sala → 409 com o mesmo *advisory lock* da agenda.
- Ocupação: `GET /rooms/occupancy?from&to`.

## Pesquisa global

Sem endpoint novo. Usa `GET /patients?search=<termo>&page=1&page_size=8` e `GET /appointments?search=<termo>&page_size=8`. Secções filtradas no cliente. Termo com pelo menos 2 caracteres e *debounce* de 250 ms no cliente.

**[proposto]** `GET /search?q=&types=patient,appointment,document`, que agrega num só pedido, com o mesmo âmbito e sem registar o termo.

## Ficha clínica e linha temporal

| Uso | Contrato |
|---|---|
| Cabeçalho | **[existente]** `GET /patients/{id}` (403 sem atribuição); alergias e alertas de `GET /patients/{id}/clinical-history` |
| Consulta selecionada | **[existente]** `GET /appointments/{id}` (auditado; não altera estado) |
| Resumo | **[existente]** história clínica, `GET /patients/{id}/medications`, **[alterado]** `GET /appointments?patient_id={id}` |
| Painéis | **[existente]** `medical-records`, `clinical-history`, `medications`, `results`, `documents`, `consents` por paciente |
| Linha temporal | Composta no cliente a partir dos 6 recursos acima (até 50 por fonte), sem dados novos |

**[proposto]** `GET /patients/{id}/timeline?before=<cursor>&limit=50&kinds=…`, que agrega do lado do servidor, com paginação por cursor e a mesma visibilidade de cada recurso, para pacientes com histórico longo.

## Consulta presencial e notas

- Gravar: **[existente]** `POST /patients/{id}/medical-records` `{title (1–200), content (1–20000), share_with_patient=false}` → `MedicalRecordPublic` (`version=1`). Interna por omissão.
- Editar: `PATCH /medical-records/{id}` com `expected_version` (409 se desatualizada).
- Partilhar: `POST /medical-records/{id}/share|unshare` com `expected_version`.
- Concluir a consulta: **[existente]** `PATCH /appointments/{id}` `{status:"completed"}`, só a partir de `confirmed`, e só quando o clínico o pede explicitamente.

**[proposto] Ligação nota ↔ consulta**

- Campo opcional `appointment_id` em `POST /patients/{id}/medical-records`.
- Validação: a consulta pertence ao mesmo paciente e clínica; 422 caso contrário.
- `GET /appointments/{id}/medical-records`.

Rascunhos com gravação automática, assinatura e adendas ficam para o Fable (ver `fable-handoff.md`).

## Sinais vitais (enfermagem) — [proposto]

- `GET /patients/{id}/vital-signs?from&to&page` e `POST /patients/{id}/vital-signs`.
- Corpo: `{recorded_at, systolic_mmhg?, diastolic_mmhg?, heart_rate_bpm?, respiratory_rate?, temperature_c?, spo2_pct?, weight_kg?, height_cm?, pain_score?, appointment_id?, note?}`.
- Validação: limites fisiológicos (422) e pelo menos um valor.
- Autorização: médico/enfermagem com atribuição; paciente só lê o que for partilhado.
- Registos de acréscimo, com correção marcando *entered in error* e motivo (nunca UPDATE destrutivo).
- Auditoria de criação, leitura e correção.

## Mensagens e tarefas

- **[existente]** `GET /conversations`, `GET /conversations/{id}`, `POST /conversations/{id}/read`, envio e estados no router de mensagens. Não há um segundo sistema de mensagens.
- **[proposto] Tarefas**:
  - `GET /tasks?assigned_to=me&status=open`.
  - `POST /tasks` `{title, patient_id?, appointment_id?, assignee_staff_id?, due_at?, priority}`.
  - `PATCH /tasks/{id}` `{status, expected_version}`.
  - Âmbito: clínica e equipa de cuidados quando há paciente.
  - Até lá, o Hyperspace mostra só pendentes reais (mensagens, notificações, pedidos).

## Administração

- **[existente]** `GET/POST /staff`, `/staff/{id}/activate|deactivate|role`, `GET /users`, `/users/{id}/deactivate|reactivate|password-reset|require-password-change|mfa/reset`, `/invitations/*`, `/scheduling/settings|specialties|appointment-types|professionals|absences`.
- **[proposto] Leitura da auditoria**:
  - `GET /audit-events?from&to&actor&action&resource_type&page`, só `clinic_admin` e só da própria clínica.
  - Metadados já filtrados pela lista fechada; a leitura gera um evento de auditoria.
  - Até existir, o Hyperspace não mostra área de auditoria (sem eventos fictícios).

## Pedidos de atualização de dados pessoais (MyChart → receção) — [proposto]

- `POST /patients/me/data-change-requests` `{phone?, address?}`.
- `GET /data-change-requests?status=pending` (receção/admin).
- `POST /data-change-requests/{id}/approve|reject` `{reason?}`.
- Aprovar aplica a alteração numa transação com auditoria; 409 se o dado mudou entretanto.
