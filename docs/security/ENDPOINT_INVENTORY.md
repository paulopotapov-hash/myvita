# Inventário de endpoints — código candidato

Gerado do OpenAPI local em 17/12/2026, sem pedidos à BD ou produção. Classificação indica a fronteira a verificar; consultar matriz/testes para permissões de cada operação. `/metrics` fica fora do OpenAPI e exige token interno, desativado sem configuração.

|Método|Caminho|Classe|
|---|---|---|
|GET|`/health`|Público (restrições/limites próprios)|
|GET|`/api/v1/config/public`|Público (restrições/limites próprios)|
|GET|`/ready`|Público (restrições/limites próprios)|
|POST|`/api/v1/auth/login`|Público (restrições/limites próprios)|
|POST|`/api/v1/auth/mfa/verify`|Pré-sessão (token/desafio próprio)|
|POST|`/api/v1/auth/logout`|Autenticado|
|GET|`/api/v1/auth/me`|Autenticado|
|POST|`/api/v1/auth/change-password`|Autenticado|
|POST|`/api/v1/auth/mfa/setup`|Autenticado|
|POST|`/api/v1/auth/mfa/enable`|Autenticado|
|POST|`/api/v1/auth/mfa/disable`|Autenticado|
|POST|`/api/v1/auth/mfa/recovery-codes`|Autenticado|
|POST|`/api/v1/auth/password-reset/confirm`|Pré-sessão (token/desafio próprio)|
|POST|`/api/v1/auth/password-reset/request`|Público (restrições/limites próprios)|
|POST|`/api/v1/clinics`|Público condicional; desativado em produção|
|GET|`/api/v1/clinics`|Público (restrições/limites próprios)|
|GET|`/api/v1/clinics/{clinic_id}`|Público (restrições/limites próprios)|
|POST|`/api/v1/patients/register`|Público condicional; desativado em produção|
|GET|`/api/v1/patients`|Autenticado|
|GET|`/api/v1/patients/{patient_id}`|Autenticado|
|PATCH|`/api/v1/patients/{patient_id}`|Autenticado|
|POST|`/api/v1/patients/{patient_id}/care-team`|Administrativo/profissional conforme operação|
|DELETE|`/api/v1/patients/{patient_id}/care-team/{staff_id}`|Administrativo/profissional conforme operação|
|POST|`/api/v1/patients/{patient_id}/deactivate`|Autenticado|
|POST|`/api/v1/staff`|Administrativo/profissional conforme operação|
|GET|`/api/v1/staff`|Administrativo/profissional conforme operação|
|POST|`/api/v1/staff/{staff_id}/deactivate`|Administrativo/profissional conforme operação|
|POST|`/api/v1/staff/{staff_id}/activate`|Administrativo/profissional conforme operação|
|PATCH|`/api/v1/staff/{staff_id}/role`|Administrativo/profissional conforme operação|
|GET|`/api/v1/users`|Administrativo/profissional conforme operação|
|POST|`/api/v1/users/{user_id}/deactivate`|Administrativo/profissional conforme operação|
|POST|`/api/v1/users/{user_id}/reactivate`|Administrativo/profissional conforme operação|
|POST|`/api/v1/users/{user_id}/password-reset`|Administrativo/profissional conforme operação|
|POST|`/api/v1/users/{user_id}/require-password-change`|Administrativo/profissional conforme operação|
|POST|`/api/v1/users/{user_id}/mfa/reset`|Administrativo/profissional conforme operação|
|POST|`/api/v1/appointments`|Autenticado|
|GET|`/api/v1/appointments`|Autenticado|
|GET|`/api/v1/appointments/{appointment_id}`|Autenticado|
|PATCH|`/api/v1/appointments/{appointment_id}`|Autenticado|
|POST|`/api/v1/appointments/{appointment_id}/cancel`|Autenticado|
|POST|`/api/v1/appointment-requests`|Autenticado|
|GET|`/api/v1/appointment-requests`|Autenticado|
|POST|`/api/v1/appointment-requests/{request_id}/accept`|Autenticado|
|POST|`/api/v1/appointment-requests/{request_id}/reject`|Autenticado|
|POST|`/api/v1/appointment-requests/{request_id}/cancel`|Autenticado|
|GET|`/api/v1/patients/{patient_id}/consents`|Autenticado|
|POST|`/api/v1/patients/{patient_id}/consents`|Autenticado|
|GET|`/api/v1/consents/{consent_id}`|Autenticado|
|POST|`/api/v1/consents/{consent_id}/revoke`|Autenticado|
|GET|`/api/v1/patients/{patient_id}/medical-records`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/patients/{patient_id}/medical-records`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/medical-records/{record_id}`|Clínico (sessão + recurso/relação)|
|PATCH|`/api/v1/medical-records/{record_id}`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/medical-records/{record_id}/revisions`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/patients/{patient_id}/medications`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/patients/{patient_id}/medications`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/medications/{medication_id}`|Clínico (sessão + recurso/relação)|
|PATCH|`/api/v1/medications/{medication_id}`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/medications/{medication_id}/deactivate`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/patients/{patient_id}/documents`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/patients/{patient_id}/documents`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/documents/{document_id}/download`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/conversations`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/conversations`|Clínico (sessão + recurso/relação)|
|GET|`/api/v1/conversations/{conversation_id}`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/conversations/{conversation_id}/messages`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/conversations/{conversation_id}/read`|Clínico (sessão + recurso/relação)|
|POST|`/api/v1/invitations/staff`|Administrativo/profissional conforme operação|
|POST|`/api/v1/invitations/patients`|Autenticado|
|POST|`/api/v1/invitations/preview`|Pré-sessão (token/desafio próprio)|
|POST|`/api/v1/invitations/accept`|Pré-sessão (token/desafio próprio)|
|GET|`/api/v1/invitations`|Autenticado|
|POST|`/api/v1/invitations/{invitation_id}/revoke`|Autenticado|
|GET|`/api/v1/notifications/unread-count`|Autenticado|
|POST|`/api/v1/notifications/read-all`|Autenticado|
|GET|`/api/v1/notifications`|Autenticado|
|POST|`/api/v1/notifications/{notification_id}/read`|Autenticado|
