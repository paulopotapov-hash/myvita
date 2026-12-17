# Plano de rollback

Esta intervenção criou apenas documentação local na branch `codex/phase-1-security-audit`; não houve deployment, migração ou configuração externa.

Para reverter a documentação, rever o diff e remover exclusivamente os sete ficheiros criados nesta intervenção, preservando quaisquer alterações posteriores. Não executar reset/clean global. Como o repositório não tem commit inicial, não existe commit-base para revert.

Antes de futuras alterações operacionais, identificar versão atualmente publicada, exportar configurações sanitizadas, garantir backup e testar restauro em ambiente isolado. Definir responsáveis, critérios de rollback e smoke tests com dados fictícios. Nenhum mecanismo de rollback de produção foi validado.
