# detect-secrets — candidate-by-candidate triage

17/12/2026. Input: /tmp/myvita-app-secrets.json, 72 tracked files and 150 findings. Locations refer to scanned baseline commit 6a3508a, before the latest guard edits. Reviewed only tracked source/tests/docs/configuration; no candidate values reproduced. No real production secret confirmed in this candidate set. This is classification of scanner findings, not proof of absence of secrets. Full Git history, ignored files, host secret stores and deployed configuration were not audited.

## Counts

- application-constant: 8
- ci-fixture: 9
- configuration-keyword: 1
- development-example: 7
- documentation-keyword: 1
- migration-identifier: 37
- scanner-configuration: 5
- test-fixture: 82

Confirmed real secrets: 0 in the reviewed set; unresolved classifications: 0. No production rotation executed or inferred necessary from a fixture-only finding. Development/example credentials must never be reused in production. Existing gitleaks historical exceptions were classified as configuration content, not independently cleared as historical incidents.

## Findings

|File|Baseline line|Detector|Classification|Sanitized justification|
|---|---:|---|---|---|
|.github/workflows/ci.yml|20|Secret Keyword|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|23|Basic Auth Credentials|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|52|Secret Keyword|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|186|Secret Keyword|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|206|Secret Keyword|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|208|Secret Keyword|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|210|Secret Keyword|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|211|Base64 High Entropy String|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.github/workflows/ci.yml|217|Secret Keyword|ci-fixture|Explicit CI-only credential for disposable local services or test configuration; deployment requires independent real secrets.|
|.gitleaks.toml|6|Hex High Entropy String|scanner-configuration|Commit allowlist identifier or literal regular expression matching example credentials; not an active credential.|
|.gitleaks.toml|9|Base64 High Entropy String|scanner-configuration|Commit allowlist identifier or literal regular expression matching example credentials; not an active credential.|
|.gitleaks.toml|32|Secret Keyword|scanner-configuration|Commit allowlist identifier or literal regular expression matching example credentials; not an active credential.|
|.gitleaks.toml|38|Base64 High Entropy String|scanner-configuration|Commit allowlist identifier or literal regular expression matching example credentials; not an active credential.|
|.gitleaks.toml|38|Secret Keyword|scanner-configuration|Commit allowlist identifier or literal regular expression matching example credentials; not an active credential.|
|README.md|67|Basic Auth Credentials|development-example|Documented/default local development or dedicated test database/example credential; not approved for production. Production settings reject development database defaults.|
|README.md|221|Secret Keyword|development-example|Documented/default local development or dedicated test database/example credential; not approved for production. Production settings reject development database defaults.|
|README.md|222|Secret Keyword|development-example|Documented/default local development or dedicated test database/example credential; not approved for production. Production settings reject development database defaults.|
|backend/.env.example|12|Basic Auth Credentials|development-example|Documented/default local development or dedicated test database/example credential; not approved for production. Production settings reject development database defaults.|
|backend/alembic.ini|66|Basic Auth Credentials|development-example|Documented/default local development or dedicated test database/example credential; not approved for production. Production settings reject development database defaults.|
|backend/app/core/config.py|40|Basic Auth Credentials|development-example|Documented/default local development or dedicated test database/example credential; not approved for production. Production settings reject development database defaults.|
|backend/app/core/mfa.py|49|Base64 High Entropy String|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/app/core/rate_limit.py|41|Secret Keyword|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/app/core/security.py|316|Secret Keyword|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/app/models/audit_log.py|45|Secret Keyword|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/app/models/audit_log.py|46|Secret Keyword|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/app/models/audit_log.py|47|Secret Keyword|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/app/models/audit_log.py|48|Secret Keyword|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/app/models/audit_log.py|49|Secret Keyword|application-constant|Recovery character alphabet, rate-limit string, audit action name or user-facing account-action message; no credential.|
|backend/migrations/versions/4d732e959e2f_initial_schema_users_clinics_patients_.py|15|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/5a6b7c8d9e0f_document_title_and_live_notification_targets.py|29|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/5a6b7c8d9e0f_document_title_and_live_notification_targets.py|30|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/76dad50950ee_add_audit_logs_table.py|14|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/9c3f1e2d4b5a_add_consent_policy_snapshot.py|17|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/9c3f1e2d4b5a_add_consent_policy_snapshot.py|18|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/a7b8c9d0e1f2_add_messaging.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/a7b8c9d0e1f2_add_messaging.py|13|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/ab12cd34ef56_clinical_care_assignments.py|11|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/ab12cd34ef56_clinical_care_assignments.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/b1c2d3e4f5a6_add_documents.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/b1c2d3e4f5a6_add_documents.py|13|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/b5c0a9e71d42_add_consents.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/b6f1c2d3e4a5_add_clinical_contracts.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/b6f1c2d3e4a5_add_clinical_contracts.py|13|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/c2d3e4f5a6b7_centralized_audit.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/c2d3e4f5a6b7_centralized_audit.py|13|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/c7d8e9f0a1b2_clinical_documents.py|11|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/c7d8e9f0a1b2_clinical_documents.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/d1e2f3a4b5c6_clinical_messaging.py|11|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/d1e2f3a4b5c6_clinical_messaging.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/d4e5f6a7b8c9_medication_management.py|10|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/d4e5f6a7b8c9_medication_management.py|11|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/e1f2a3b4c5d6_merge_main_and_messages_backend.py|15|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/e1f2a3b4c5d6_merge_main_and_messages_backend.py|16|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/e1f2a3b4c5d6_merge_main_and_messages_backend.py|16|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/e5f6a7b8c9d0_add_secure_invitations.py|11|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/e5f6a7b8c9d0_add_secure_invitations.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/e8f9a0b1c2d3_add_appointment_requests.py|13|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/e8f9a0b1c2d3_add_appointment_requests.py|14|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/f6a7b8c9d0e1_account_lifecycle_mfa_audit_guard.py|16|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/f6a7b8c9d0e1_account_lifecycle_mfa_audit_guard.py|17|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/f7a8b9c0d1e2_add_invitation_revoked_audit_action.py|11|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/migrations/versions/f7a8b9c0d1e2_add_invitation_revoked_audit_action.py|12|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/tests/account_support.py|21|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/account_support.py|22|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/phase1_world.py|35|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_appointment_requests_p2_3.py|27|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_appointments_integration.py|80|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_infrastructure.py|74|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_infrastructure.py|88|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_infrastructure.py|98|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_logging.py|26|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_logging.py|55|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_logging.py|56|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_logging.py|195|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_logging.py|219|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_metadata_policy.py|94|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_siem_export.py|114|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_siem_export.py|149|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_siem_export.py|150|Base64 High Entropy String|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_audit_siem_export.py|150|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|19|Base64 High Entropy String|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|23|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|52|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|93|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|162|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|216|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|221|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|236|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_hardening.py|243|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_integration.py|18|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_integration.py|40|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_integration.py|55|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_regression_phase3.py|17|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_regression_phase3.py|149|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_regression_phase3.py|156|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_regression_phase3.py|190|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_auth_regression_phase3.py|196|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_authorization_p4_1.py|34|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_clinic_directory_endpoints.py|13|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_clinical_contracts_b6.py|29|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_clinical_security_matrix.py|33|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_clinical_security_matrix.py|250|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_consents_b5.py|29|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_csrf.py|26|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_db_privileges.py|215|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_invitations_p3.py|12|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_invitations_p3.py|83|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_invitations_p3.py|93|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_invitations_p3.py|194|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_messages.py|23|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_messages.py|510|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_messaging_documents_access.py|23|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_mfa.py|344|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_mfa.py|348|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_mfa.py|352|Base64 High Entropy String|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_migration_account_lifecycle.py|19|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/tests/test_migration_graph.py|34|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/tests/test_migration_graph.py|35|Hex High Entropy String|migration-identifier|Revision identifier/schema graph in migration or synthetic migration test; not authentication material.|
|backend/tests/test_patient_onboarding_p2_2.py|18|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_phase1_security.py|310|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_phase1_security.py|312|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_phase1_security.py|1105|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_phase1_security.py|1233|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_phase1_security.py|1233|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_privacy_and_test_safety.py|48|Base64 High Entropy String|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_public_clinic_directory.py|53|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|backend/tests/test_registration_controls.py|25|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|deploy/host/cloud-init.yaml|23|Secret Keyword|configuration-keyword|sudo NOPASSWD policy keyword, not a password value. SSH/host access review remains operationally required.|
|docker-compose.yml|7|Secret Keyword|development-example|Documented/default local development or dedicated test database/example credential; not approved for production. Production settings reject development database defaults.|
|docs/p5-controlled-clinical-pilot.md|36|Secret Keyword|documentation-keyword|Reference to secrets policy/blocked external store; no secret value.|
|frontend/e2e/global-setup.ts|124|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/e2e/mfa.ts|6|Base64 High Entropy String|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/e2e/pilot.spec.ts|4|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/e2e/start-backend.sh|11|Basic Auth Credentials|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/e2e/start-backend.sh|26|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/e2e/support.ts|6|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/e2e/uat.spec.ts|551|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/src/pages/AccountSecurityPage.test.tsx|50|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/src/pages/AccountSecurityPage.test.tsx|51|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/src/pages/auth/AccountRecovery.test.tsx|91|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/src/pages/auth/AccountRecovery.test.tsx|92|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/src/pages/auth/AccountRecovery.test.tsx|99|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/src/pages/auth/InvitationAcceptPage.test.tsx|62|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|frontend/src/pages/auth/LoginPage.test.tsx|76|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|scripts/test_offsite_recovery.sh|39|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|scripts/test_offsite_recovery.sh|42|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|scripts/test_offsite_recovery.sh|214|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|scripts/test_offsite_recovery.sh|261|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|scripts/test_offsite_recovery.sh|374|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
|scripts/test_restore_verification.sh|25|Secret Keyword|test-fixture|Synthetic test identity/key/password, generated disposable recovery credential or assertion over that fixture; no production destination.|
