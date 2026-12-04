# Hyperspace — Handoff para o Fable

O Hyperspace (fases 1 e 2) **não implementa** os subsistemas abaixo. A interface já os consome por contratos explícitos ou mostra o estado real ("sem gravação automática", "não ligado à consulta") em vez de os simular. Para cada tarefa: objetivo, código existente, contrato, restrições, aceitação e integração.

Regras comuns:

- Alterar o backend só com migração Alembic, testes Pytest numa BD dedicada (`*_test`) e eventos de auditoria na lista fechada (`core/audit.py`).
- Não alterar a regra de acesso de `core/clinical_access.py` sem atualizar `docs/pilot-access-matrix.md` e os testes de matriz.
- Não mexer no shell do Hyperspace (`layouts/HyperspaceLayout.tsx`) nem no MyChart (`layouts/PatientLayout.tsx`, `pages/patient/*`), salvo nos pontos de integração indicados.

## Prioridade

| # | Tarefa | Porquê primeiro |
|---|---|---|
| 1 | Rascunhos de notas com gravação automática e controlo de concorrência | O workspace da consulta perde o texto se a janela fechar |
| 2 | Assinatura, imutabilidade e adendas | Necessário para piloto clínico |
| 3 | Bloqueio de sessão e políticas de inatividade (backend) | Segurança em postos partilhados |
| 4 | Eventos fiáveis MyChart ↔ Hyperspace (outbox, retries, idempotência) | Substitui o polling e garante entrega |
| 5 | Publicação e versionamento documental | Hoje a partilha é por registo, sem versão documental |
| 6 | Endurecimento multi-tenant (RLS) | Defesa em profundidade além dos filtros por consulta |
| 7 | Auditoria avançada e deteção de acessos suspeitos | Base para a área de auditoria do admin |
| 8 | Testes de concorrência e integridade transacional | Transversal a 1, 2, 4 e 5 |

## 1. Rascunhos e gravação automática concorrente

- **Código existente:** `medical_records` (versão, revisões, `expected_version` → 409 em `service._locked_for_edit`); `frontend/src/pages/hyperspace/EncounterWorkspace.tsx` (rascunho só em memória, aviso `beforeunload`).
- **Contrato:**
  - `POST /patients/{id}/medical-record-drafts` → `{id, version}`.
  - `PATCH /medical-record-drafts/{id}` `{title, content, expected_version}` → 200 `{version}` ou 409 `{server_version, server_content}`.
  - `POST /medical-record-drafts/{id}/finalize` `{expected_version, share_with_patient}` → `MedicalRecordPublic`.
  - `DELETE` → 204.
  - Opcional: `appointment_id` no rascunho.
- **Restrições:**
  - Rascunhos visíveis só ao autor.
  - Nunca partilhados com o MyChart.
  - Conteúdo nunca em `localStorage`.
  - Auditoria na finalização, não em cada gravação.
- **Aceitação:**
  - Duas abas com o mesmo rascunho: a segunda gravação recebe 409 e não perde texto.
  - Finalizar cria exatamente um registo.
  - Retry idempotente com `Idempotency-Key`.
- **Pode alterar:** `backend/app/modules/medical_records/*`, novas migrações, `frontend/src/services/medicalRecords.ts`, `hooks/useClinicalData.ts`, `EncounterWorkspace.tsx` (só o compositor).
- **Não deve alterar:** `ChartWorkspace.tsx` fora do painel de notas, nem a regra "interna por omissão".
- **Integração:** substituir `useCreateMedicalRecord` no `EncounterWorkspace` por `useDraft(patientId, appointmentId)`, que expõe `{value, onChange, status: 'saved'|'saving'|'conflict'|'offline'}`. A UI já tem o passo de revisão e o indicador de estado do rascunho.

## 2. Assinaturas, imutabilidade e adendas

- **Código existente:** `MedicalRecordRevision`; `PATCH` edita no lugar com nova versão.
- **Contrato:**
  - `POST /medical-records/{id}/sign` `{expected_version}` → `{signed_at, signed_by_name, content_hash}`.
  - Depois de assinado, `PATCH` → 409.
  - `POST /medical-records/{id}/addenda` `{content}`.
  - `GET` devolve as adendas por ordem.
- **Restrições:**
  - O hash cobre título, conteúdo, autor e data.
  - *Trigger* de BD impede alterar um registo assinado (como `audit_logs_append_only`).
- **Aceitação:**
  - UPDATE SQL direto num registo assinado falha.
  - A adenda aparece no MyChart só se o registo estiver partilhado.
- **Integração:** botão "Assinar" no passo de revisão do `EncounterWorkspace`; selo de assinado e adendas no painel de notas.

## 3. Bloqueio de sessão e inatividade

- **Código existente:** JWT de 30 min (`ACCESS_TOKEN_EXPIRE_MINUTES`), revogação por epoch (`core/security.py`), `SessionExpiryBoundary` no frontend.
- **Contrato:**
  - `POST /auth/lock` → 204; a sessão passa ao estado bloqueado e qualquer pedido devolve 423 `X-Session-Locked`.
  - `POST /auth/unlock` `{password | mfa_code}`.
  - Inatividade configurável por clínica.
- **Restrições:**
  - Ao bloquear, o frontend limpa a cache clínica (`queryClient.clear()`) e esconde o ecrã.
  - Desbloquear não restaura dados de outro utilizador.
- **Integração:** entrada "Bloquear sessão" no `UserMenu` do Hyperspace e tratamento do 423 no `apiClient` (evento como `SESSION_EXPIRED_EVENT`).

## 4. Eventos MyChart ↔ Hyperspace

- **Código existente:** `modules/notifications/events.py` (`notify(..., dedupe_key=…)` dentro da transação); o frontend faz polling dos contadores.
- **Contrato:**
  - Tabela outbox gravada na mesma transação do evento clínico.
  - Worker com retries exponenciais e idempotência por `dedupe_key`.
  - `GET /events/stream` (SSE) por utilizador, só com identificadores (o cliente volta a pedir o recurso, que é autorizado).
- **Restrições:** nunca enviar conteúdo clínico no evento; respeitar o âmbito e a equipa de cuidados.
- **Aceitação:** um crash entre o commit e a entrega não perde eventos; uma entrega repetida não duplica notificações.
- **Integração:** um hook `useLiveInvalidation()` no `HyperspaceLayout` e no `PatientLayout`, que invalida as chaves TanStack (`['appointments']`, `['conversations']`, `['notifications']`, `['patients', id, …]`).

## 5. Publicação e versionamento documental

- **Código existente:** `documents` (upload/download, integridade), `medical_records` share/unshare.
- **Contrato:**
  - `POST /documents/{id}/versions`.
  - `POST /documents/{id}/publish` `{version, expected_version}`.
  - O MyChart vê só a versão publicada.
- **Integração:** painel "Documentos" da ficha (`ChartPanelContent` → `DocumentsSection`).

## 6. Endurecimento multi-tenant

- **Código existente:** filtros `clinic_id` em cada serviço; `test_db_privileges.py`.
- **Contrato:** Row-Level Security por `clinic_id` com `SET LOCAL app.clinic_id` por pedido, e um papel de BD da aplicação sem `BYPASSRLS`.
- **Aceitação:** uma consulta sem filtro de clínica devolve 0 linhas de outra clínica.
- **Integração:** nenhuma alteração de UI.

## 7. Auditoria avançada

- **Código existente:** `audit_logs` só de acréscimo, SIEM export.
- **Contrato:**
  - `GET /audit-events` (ver `api-contracts.md`).
  - Regras de deteção (acessos fora da equipa de cuidados, volume anómalo de revelações de identificadores).
  - `GET /security-alerts`.
- **Integração:** novas secções "Auditoria" e "Alertas de segurança" na navegação do `clinic_admin` (`lib/navItems.ts`), só quando os endpoints existirem.

## 8. Testes de concorrência

- **Aceitação:**
  - Ensaios com `ThreadPoolExecutor` e `Barrier`, como em `test_appointments_integration.py::test_concurrent_overlapping_bookings_allow_only_one`, para rascunhos, assinaturas, outbox e check-in.
  - Correm no CI contra PostgreSQL real.

## Como entregar ao Hyperspace sem duplicar código

1. Backend: novos módulos em `backend/app/modules/<nome>`, routers registados em `app/main.py` com `module_limit`.
2. Frontend: um serviço em `src/services/<nome>.ts` e hooks em `src/hooks/use<Nome>.ts`, com chaves sob os prefixos existentes. Não criar outro cliente HTTP: usar `lib/apiClient.ts`, que já trata do CSRF.
3. A UI liga-se nos pontos indicados acima. Os painéis da ficha acrescentam-se em `lib/chartPanels.ts` e em `ChartPanelContent`.

## Estado da implementação (2026-11-13)

| # | Subsistema | Estado | Onde |
|---|---|---|---|
| 1 | Rascunhos com gravação automática | Feito | `backend/app/modules/medical_records/drafts.py`, `frontend/src/hooks/useNoteDraft.ts`, `EncounterWorkspace.tsx` |
| 2 | Assinatura interna e adendas | Feito | `medical_records/service.py` (`sign_record`, `add_addendum`), triggers na migração `a7c1e9d3f5b2`, `components/RecordSignature.tsx` |
| 3 | Bloqueio de sessão | Feito | `core/security.py` (423), `/auth/lock`, `/auth/unlock`, `/auth/session-policy`, `hooks/useSessionLock.ts`, `LockScreen.tsx` |
| 4 | Eventos fiáveis | Feito | `models/outbox.py`, `modules/events/`, `hooks/useLiveEvents.ts` |
| 5 | Versionamento e publicação documental | **Não iniciado** | ver abaixo |
| 6 | Isolamento multi-tenant | Parcial | testes entre clínicas em todos os endpoints novos; RLS não implementado |
| 7 | Auditoria: API, exportação, alertas | Feito | `modules/audit_events/router.py`, `pages/admin/AuditPage.tsx` |
| 8 | Testes de concorrência | Feito para 1–4 | `tests/test_concurrency_integrity.py` |

Diferenças face aos contratos propostos acima:

- Os rascunhos abrem com `POST /patients/{id}/medical-record-drafts` (201 novo, 200 retomado) e o `finalize` aceita `sign`.
- O bloqueio é por sessão (utilizador + emissão do token), com 423 e `X-Session-Locked`; ao 5.º desbloqueio falhado a sessão é revogada.
- Os eventos são lidos por cursor (`GET /events?after=` e `GET /events/stream` com `Last-Event-ID`); não há worker de entrega: cada consumidor retoma do último id.

### Onde retomar

1. **Subsistema 5 (documentos).** Hoje `documents` é uma tabela só de acréscimo e o upload notifica o paciente. Falta: tabela de versões, estado `internal`/`published` com publicação e revogação explícitas, filtro na listagem do paciente, e os testes de `test_documents.py` que assumem visibilidade imediata. Decidir primeiro a migração dos documentos existentes (proposta: manter visíveis como `legacy_published`, como se fez nas notas).
2. **Subsistema 6 (RLS).** A aplicação usa uma sessão SQLAlchemy por pedido e um pool partilhado; RLS exige `SET LOCAL app.clinic_id` no início de cada transação e um papel sem `BYPASSRLS`. Os jobs (`app/jobs`) e o logger de auditoria usam ligações próprias sem clínica e precisam de política à parte. Começar por `medical_records` e `medical_record_drafts`, com um teste que prove que uma query sem filtro devolve zero linhas de outra clínica.
3. **Pendências menores:** limpeza periódica de `outbox_events` e de `session_locks` de sessões expiradas; notificar o paciente quando uma nota partilhada recebe uma adenda; adendas e assinatura na página de notas do MyChart já aparecem, mas sem teste e2e Playwright.
