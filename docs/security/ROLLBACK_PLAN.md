> Atualização da app clínica, 17/12/2026: o responsável confirmou que ainda não há publicação. O hostname/fornecedor/staging estão por definir. Estado e gates exclusivos da app em [APP_RELEASE_READINESS_20261217.md](APP_RELEASE_READINESS_20261217.md); referências ao website abaixo são históricas e pertencem a outra conversa.

# Rollback — release candidata Fase 1

Não há alterações publicadas ou migrações nesta intervenção. Antes de publicar, guardar commit/build anterior, configuração sanitizada de Pages e versão clínica realmente instalada. Website último deployment de produção observado f42ae92a / 9c0384d; não confundir com HEAD a051050 de documentação. Rollback de Pages reativa versão anterior, mas não reverte automaticamente segredos/recursos externos.

App: mudanças de logging e exportador SIEM e lockfile frontend, sem alterações de schema. Repor imagem/build anterior identificado por digest e testar login/MFA, sessão/CSRF, isolamento e documentos com fixtures. Reverter lockfile reintroduz advisories: só como contingência analisada, com mitigação, nunca declarar seguro por ter revertido.

HSTS candidato max-age=15552000, sem includeSubDomains nem preload: navegadores retêm a política após rollback; conservar HTTPS. Se for necessário retirar HSTS, servir max-age=0 por HTTPS numa release posterior. Não desligar TLS para rollback.

Documentação histórica copiada com criação exclusiva; originais intactos. Nunca reset/clean global em repositórios com alterações de terceiros. Bases de testes novas e isoladas foram mantidas, sem restaurar dados sobre bases existentes.
