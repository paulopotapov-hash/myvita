# Hyperspace — Auditoria do repositório

Data: 2026-11-12 · Branch: `feat/patient-photo` · Diretório: `/Users/paulopotapov/Downloads/myvita-updated`

## Método e limites

- Auditoria feita por leitura direta do código (routers, serviços, modelos, migrações, frontend) e por execução dos testes.
- Uma auditoria paralela por agentes foi lançada e **falhou** (limite de utilização da conta atingido antes de qualquer relatório). Nada deste documento vem dessa execução.
- Estado de referência antes do Hyperspace: backend **775 testes a passar** (com `COOKIE_SECURE=false`, como no CI), frontend **384 testes**, `tsc -b` limpo.
- Uma funcionalidade só é "IMPLEMENTADO E VALIDADO" quando existe código ponta a ponta **e** testes automáticos que a exercitam.

## Stack confirmada

| Camada | Confirmado no repositório |
|---|---|
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Alembic (31 migrações), PostgreSQL 16 |
| Frontend | React 19, TypeScript ~6.0, Vite 8, TanStack Query, React Router 7, Tailwind 4, Zod |
| Desktop | Tauri 2 (`frontend/src-tauri`, ainda não versionado no Git) |
| Testes | Pytest (BD real dedicada), Vitest + Testing Library, Playwright + axe (`frontend/e2e`) |
| CI | `.github/workflows/ci.yml` (formatação, backend, frontend), `publish-production-images.yml` |

## Modelo de autorização (base de toda a arquitetura)

Fonte: `backend/app/core/clinical_access.py`.

| Perfil | Conta | O que o backend permite |
|---|---|---|
| Médico | `staff` / `doctor` | Ações clínicas completas **só para pacientes com atribuição ativa** (`ClinicalCareAssignment`); gere conversas |
| Enfermagem | `staff` / `nurse` | Mesmas ações clínicas que o médico, com atribuição; triagem e escalamento de conversas |
| Fisioterapia | `staff` / `physiotherapist` | **Nenhuma ação clínica** ("deny until configured"); tem agenda própria |
| Receção / administrativo | `staff` / `admin` | Consultas (ver/editar) e identificadores (NIF, NISS, nº utente) **em toda a clínica**; nada clínico |
| Administrador da clínica | `clinic_admin` | Identificadores, equipa, contas e configuração; nada clínico |
| Paciente | `patient` | Os seus dados, só o que foi partilhado/libertado |

O isolamento entre clínicas é feito em cada consulta SQL (`clinic_id` vem sempre da sessão, nunca do cliente). Não existe papel "rececionista" próprio: **`staff_role=admin` é o perfil de receção**.

## Matriz de funcionalidades

| # | Área | Estado | Evidência (código · endpoints · testes) |
|---|---|---|---|
| 1 | Autenticação e sessões | IMPLEMENTADO E VALIDADO | JWT de 30 min em cookie HttpOnly + cookie CSRF e `X-CSRF-Token` em todos os métodos não seguros (`core/security.py`); revogação por *session epoch*; `POST /api/v1/auth/login`, `/logout`, `GET /auth/me`. Logout e login limpam toda a cache TanStack (`hooks/useAuthMutations.ts`). Testes: `test_csrf.py`, `test_auth_integration.py`, `test_auth_hardening.py`, `test_security.py` |
| 2 | MFA e recuperação de conta | IMPLEMENTADO E VALIDADO | `/auth/mfa/setup|enable|disable|verify|recovery-codes`, `/auth/password-reset/request|confirm`, `/users/{id}/password-reset`, `/users/{id}/mfa/reset`. Testes: `test_mfa.py`, `test_mfa_dev_bypass.py`, `test_account_lifecycle.py`, `AccountRecovery.test.tsx` |
| 3 | Pacientes | IMPLEMENTADO E VALIDADO | `GET /api/v1/patients` (pesquisa por nome, paginação, `X-Total-Count`; receção e admin veem a clínica, clínicos só a equipa de cuidados), `GET/PATCH /patients/{id}`, identificadores com revelação auditada, equipa de cuidados. Testes: `test_patient_identifiers.py`, `test_authorization_p4_1.py`, `PatientsPage.test.tsx` |
| 3b | Pedidos de atualização de dados vindos do MyChart | NÃO IMPLEMENTADO | Não há fluxo de pedido/aprovação de dados pessoais; o único fluxo com aprovação é a foto (`patient_photos`) |
| 4 | Consultas e agenda | IMPLEMENTADO E VALIDADO | `appointments` (criar, listar, detalhe, PATCH com transições `scheduled→confirmed→completed/no_show`, cancelar), `scheduling/agenda`, marcações, reagendamentos, pedidos (`appointment-requests`), lista de espera, lembretes. Testes: `test_appointments_integration.py`, `test_scheduling_*.py`, `test_patient_booking.py`, `test_appointment_requests_p2_3.py`, `test_waitlist.py`, `test_reminders_jobs.py` |
| 4b | Check-in / presença | NÃO IMPLEMENTADO | Não existe estado de chegada; `patient_confirmed_at` é a confirmação prévia do paciente, não presença física |
| 5 | Disponibilidade de profissionais | IMPLEMENTADO E VALIDADO | Horários semanais, ausências, `GET /scheduling/slots`, bloqueio de dupla marcação com *advisory lock* por clínica. Testes: `test_scheduling_model.py`, `test_scheduling_changes.py`, `test_migration_scheduling.py` |
| 6 | Salas | NÃO IMPLEMENTADO | Sem modelo, migração ou endpoint |
| 7 | Registos clínicos | IMPLEMENTADO E VALIDADO | `medical_records`: internos por omissão; partilha explícita (`/share`, `/unshare`) com `expected_version`; edição com controlo otimista (409); revisões. Testes: `test_medical_record_visibility_p2_5.py`, `test_medical_record_display_names.py`, `test_clinical_workflows_e2e.py` |
| 7b | Ligação nota ↔ consulta | NÃO IMPLEMENTADO | `MedicalRecord` não tem `appointment_id` |
| 8 | Medicação | IMPLEMENTADO E VALIDADO | Prescrição, declaração do paciente, confirmar/ocultar/mostrar/apagar, datas parciais. Testes: `test_medications_b4.py`, `test_medication_partial_start_date.py`, `MedicationsSection.test.tsx` |
| 9 | Alergias | IMPLEMENTADO E VALIDADO | Categoria `allergy` da história clínica (reação, gravidade). Testes: `test_clinical_history.py`, `test_hidden_entries_visibility.py` |
| 10 | Sinais vitais | NÃO IMPLEMENTADO | Sem modelo nem endpoint |
| 11 | Documentos | IMPLEMENTADO E VALIDADO | Upload, lista e download por paciente com integridade do armazenamento. Testes: `test_documents.py`, `test_document_storage_integrity.py`, `DocumentsSection.test.tsx` |
| 12 | Resultados laboratoriais | IMPLEMENTADO E VALIDADO | Rascunho → libertação, correções encadeadas, paciente só vê libertados. Testes: `test_clinical_results_p2_4.py`, `ClinicalResultsSection.test.tsx` |
| 13 | Mensagens | IMPLEMENTADO E VALIDADO | Conversas paciente ↔ equipa de cuidados (só médico/enfermagem), leitura, estados. Testes: `test_messages.py`, `test_conversation_lifecycle.py`, `test_messaging_documents_access.py` |
| 14 | Notificações | IMPLEMENTADO E VALIDADO | Lista, contador, ler, ler todas; entrega por *polling* (sem push). Testes: `test_notification_events_p2_6.py`, `NotificationsPage.test.tsx` |
| 15 | Tarefas | NÃO IMPLEMENTADO | Não há modelo de tarefas; o Hyperspace usa só sinais pendentes reais (mensagens, notificações, pedidos de consulta) |
| 16 | Consentimentos | IMPLEMENTADO E VALIDADO | Conceder/revogar com histórico. Testes: `test_consents_b5.py` |
| 17 | Administração | IMPLEMENTADO E VALIDADO | Equipa, contas, convites, configuração de agenda. Testes: `test_account_lifecycle.py`, `test_invitations_p3.py`, `AccountsPage.test.tsx`, `SchedulingPages.test.tsx` |
| 17b | Unidades / redes | NÃO IMPLEMENTADO | Uma clínica por conta; sem conceito de unidade |
| 18 | Auditoria | IMPLEMENTADO PARCIALMENTE | `audit_logs` só de acréscimo (*triggers* `audit_logs_append_only`, `audit_logs_no_truncate`), metadados em lista fechada, exportação SIEM. Testes: `test_audit_*.py`, `test_db_privileges.py`. **Falta uma API de leitura** para a futura área de auditoria do admin |
| 19 | MyChart | IMPLEMENTADO E VALIDADO | `/patient/*`: início, consultas (marcar, reagendar, cancelar, confirmar), mensagens, resultados, medicação, documentos, dados clínicos, consentimentos, notificações. Testes: `PatientDashboard.test.tsx`, `BookingPages.test.tsx`, `patientRoutes.test.tsx`, `test_patient_facing_clinical_privacy.py` |
| 20 | Tauri e DEMO | IMPLEMENTADO PARCIALMENTE | Tauri: o build de desenvolvimento carrega o Vite (`localhost:5173`); o de produção exige uma origem HTTPS publicada, que ainda não existe (bloqueado). DEMO: 3 perfis locais com guardas de ambiente, BD e origem (`backend/dev_only`, `test_local_demo_config.py`); sem perfis de enfermagem nem de receção e sem agenda semeada |

## Inconsistências encontradas e corrigidas nesta fase

| Problema | Correção |
|---|---|
| `test_runtime_requirements.py` tratava `dev_only` (módulo DEMO) como dependência de terceiros | Ignora `dev_only` (excluído da imagem de produção) |
| O painel do administrador mostrava o tamanho da primeira página ("Pacientes carregados") como se fosse o total | Usa `X-Total-Count` |
| O painel do staff ligava cada consulta à lista geral, não ao paciente | A agenda devolve `patient_id` e liga diretamente à ficha |
| `GET /appointments` sem filtros obrigava a carregar a 1.ª página e filtrar no cliente (falha com mais de 50 consultas) | Filtros no servidor aplicados depois do âmbito: dia, profissional, paciente, estado e nome |

## Riscos

- O bloqueio de sessão e as políticas de inatividade no backend **não existem** (só a expiração de 30 minutos e a revogação por epoch).
- As notificações dependem de *polling*; não há canal de eventos MyChart ↔ Hyperspace.
- A nota clínica não tem rascunho persistente: um fecho acidental perde o texto não gravado. O Hyperspace avisa antes de fechar, mas o motor de rascunhos fica para o Fable.
