> Atualização operacional local (17/12/2026): Docker e age/age-keygen desbloqueados; recuperação cifrada BD/documentos via S3 local e ensaio TLS de produção passaram. Detalhes e limites em [LOCAL_OPERATIONAL_VALIDATION_20261217.md](LOCAL_OPERATIONAL_VALIDATION_20261217.md). Não substitui staging/offsite remoto ou decisões clínicas/jurídicas.

# Backup e restauro local com dados fictícios

17/12/2026. Foi executado o script real scripts/backup_db.sh sobre myvita_phase1_20261217_test, base exclusiva criada nesta sessão com fixtures, via socket PostgreSQL local. O arquivo custom pg_dump e checksum foram criados numa pasta temporária com permissões privadas. A nova base myvita_phase1_restore_20261217_test foi criada com createdb, que falharia se já existisse; nenhuma base existente foi substituída.

pg_restore --exit-on-error --no-owner --no-privileges concluiu para a nova base. Comparação posterior por SQLAlchemy: 26 tabelas com contagens iguais, 113 constraints com definições iguais, 103 índices com definições iguais e 4 entradas de triggers com nomes/eventos iguais. Não foram impressos conteúdos, identificadores ou dados clínicos. As duas bases contêm exclusivamente dados fictícios desta tarefa.

Primeira tentativa de comparação falhou porque Path.resolve desreferenciou o Python da venv e executou fora dela, sem sqlalchemy. Backup e restauro já tinham concluído. A comparação foi repetida pelo executável da venv sem desreferenciar, sem repetir ou substituir a base restaurada, e passou.

Limites: mesmo cluster local PostgreSQL16.15; não prova reconstrução de host, encriptação/offsite, ACL/ownership, ficheiros clínicos, RPO/RTO ou recuperação de produção. --no-owner/--no-privileges foi usado apenas no destino fictício. O drill Docker/age e do fornecedor real continua pendente. Bases e arquivos mantidos para inspeção, sem apagar dados ou configurar retenção jurídica.
