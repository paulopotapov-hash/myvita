#!/usr/bin/env bash
# Configuration preflight for a production or staging host. Read-only: it starts nothing.
#
# Usage:
#   scripts/production_preflight.sh [--env-file FILE] [-f OVERLAY.yml]...
#
#   --env-file FILE  the env file compose will use (must be 0600). Values are read literally,
#                    never executed. As in compose, variables already set in the shell win.
#   -f OVERLAY.yml   extra compose overlays rendered after docker-compose.prod.yml and
#                    docker-compose.monitoring.yml, exactly as they will be deployed
#                    (on the pilot host use `myvita-compose preflight`, which passes the
#                    TLS overlay and, with MYVITA_USE_REGISTRY=1, the registry overlay).
set -euo pipefail

env_file=''
overlays=()
while [ $# -gt 0 ]; do
    case "$1" in
        --env-file) env_file="${2:?--env-file needs a path}"; shift 2 ;;
        -f) overlays+=("${2:?-f needs a compose file}"); shift 2 ;;
        *) echo "Usage: $0 [--env-file FILE] [-f OVERLAY.yml]..." >&2; exit 2 ;;
    esac
done

if [ -n "$env_file" ]; then
    [ -r "$env_file" ] || { echo "BLOCKED: env file $env_file is not readable" >&2; exit 1; }
    mode="$(stat -c '%a' "$env_file" 2>/dev/null || stat -f '%Lp' "$env_file")"
    [ $((8#$mode & 8#077)) -eq 0 ] || { echo "BLOCKED: env file $env_file must be 0600 (is $mode)" >&2; exit 1; }
    while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        [[ "$line" =~ ^[[:space:]]*(#|$) ]] && continue
        [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || {
            echo "BLOCKED: unparseable line in $env_file (value not shown)" >&2; exit 1; }
        key="${BASH_REMATCH[2]}"
        value="${BASH_REMATCH[3]}"
        if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then value="${BASH_REMATCH[1]}"; fi
        [ -n "${!key+x}" ] || export "$key=$value"
    done < "$env_file"
fi

placeholder() { [ -z "${1:-}" ] || [[ "$1" == *"<INJECT_"* ]]; }

required=(POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB APP_DB_ROLE APP_DB_PASSWORD JWT_SECRET_KEY MFA_ENCRYPTION_KEY PRIVACY_FINGERPRINT_KEY PUBLIC_DOMAIN ALLOWED_HOSTS CORS_ORIGINS METRICS_TOKEN GRAFANA_ADMIN_PASSWORD)
if [ "${OFFSITE_BACKUP_ENABLED:-false}" = "true" ]; then
    required+=(OFFSITE_S3_BUCKET OFFSITE_S3_REGION AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY OFFSITE_AGE_RECIPIENT)
fi
failed=0
for name in "${required[@]}"; do
    if placeholder "${!name:-}"; then
        echo "BLOCKED: $name is missing or still a placeholder" >&2
        failed=1
    fi
done
# Optional values must be either empty or real, never a leftover template placeholder.
for name in OFFSITE_S3_ENDPOINT AWS_SESSION_TOKEN GRAFANA_ADMIN_USER; do
    if [[ "${!name:-}" == *"<INJECT_"* ]]; then
        echo "BLOCKED: $name still holds a template placeholder; set it or leave it empty" >&2
        failed=1
    fi
done
[ "$failed" -eq 0 ] || exit 1

[[ "$PUBLIC_DOMAIN" != "localhost" && "$PUBLIC_DOMAIN" != "127.0.0.1" ]] || {
    echo "BLOCKED: PUBLIC_DOMAIN is local" >&2; exit 1;
}
[[ "$CORS_ORIGINS" == *"https://"* && "$CORS_ORIGINS" != *'"*"'* ]] || {
    echo "BLOCKED: CORS_ORIGINS must contain explicit HTTPS origins" >&2; exit 1;
}
[[ "$ALLOWED_HOSTS" != *'"*"'* ]] || {
    echo "BLOCKED: ALLOWED_HOSTS must not contain a wildcard" >&2; exit 1;
}
[[ "$ALLOWED_HOSTS" == *"\"$PUBLIC_DOMAIN\""* ]] || {
    echo "BLOCKED: ALLOWED_HOSTS must list PUBLIC_DOMAIN ($PUBLIC_DOMAIN)" >&2; exit 1;
}
[[ "$CORS_ORIGINS" == *"\"https://$PUBLIC_DOMAIN\""* ]] || {
    echo "BLOCKED: CORS_ORIGINS must list https://$PUBLIC_DOMAIN" >&2; exit 1;
}
for flag in ALLOW_PUBLIC_CLINIC_ONBOARDING ALLOW_PUBLIC_PATIENT_REGISTRATION; do
    [ "${!flag:-false}" = "false" ] || {
        echo "BLOCKED: $flag must stay false (public registration is not approved)" >&2; exit 1;
    }
done
[ "${#JWT_SECRET_KEY}" -ge 32 ] || {
    echo "BLOCKED: JWT_SECRET_KEY is shorter than 32 characters" >&2; exit 1;
}
[ "$APP_DB_ROLE" != "$POSTGRES_USER" ] || {
    echo "BLOCKED: APP_DB_ROLE must differ from the schema owner POSTGRES_USER" >&2; exit 1;
}
[ "${#APP_DB_PASSWORD}" -ge 16 ] || {
    echo "BLOCKED: APP_DB_PASSWORD is shorter than 16 characters" >&2; exit 1;
}
[ "$MFA_ENCRYPTION_KEY" != "$JWT_SECRET_KEY" ] || {
    echo "BLOCKED: MFA_ENCRYPTION_KEY must differ from JWT_SECRET_KEY" >&2; exit 1;
}
if command -v python3 >/dev/null; then
    MFA_KEY="$MFA_ENCRYPTION_KEY" python3 -c '
import base64, binascii, os, sys
try:
    ok = len(base64.urlsafe_b64decode(os.environ["MFA_KEY"].encode())) == 32
except (binascii.Error, ValueError):
    ok = False
sys.exit(0 if ok else 1)' || {
        echo "BLOCKED: MFA_ENCRYPTION_KEY must be urlsafe base64 of exactly 32 bytes" >&2; exit 1;
    }
fi
[ "${#PRIVACY_FINGERPRINT_KEY}" -ge 32 ] || {
    echo "BLOCKED: PRIVACY_FINGERPRINT_KEY is shorter than 32 characters" >&2; exit 1;
}
[ "$PRIVACY_FINGERPRINT_KEY" != "$JWT_SECRET_KEY" ] && [ "$PRIVACY_FINGERPRINT_KEY" != "$MFA_ENCRYPTION_KEY" ] || {
    echo "BLOCKED: PRIVACY_FINGERPRINT_KEY must differ from JWT_SECRET_KEY and MFA_ENCRYPTION_KEY" >&2; exit 1;
}
if [ "${OFFSITE_BACKUP_ENABLED:-false}" = "true" ]; then
    # Same per-recipient rule as scripts/upload_offsite_backup.sh (classic X25519 recipients).
    for recipient in ${OFFSITE_AGE_RECIPIENT//,/ }; do
        if [[ "$recipient" == age1pq1* ]]; then
            echo "BLOCKED: OFFSITE_AGE_RECIPIENT holds a post-quantum age key (age1pq1...), the default of age >= 1.4." >&2
            echo "         The shipped backup image/validator accept classic X25519 recipients only. This is a key-custody" >&2
            echo "         decision (docs/p7-hetzner-pilot-host.md, step 6): generate classic keys deliberately with" >&2
            echo "         'age-keygen -pq=false' and record it, or upgrade image, validator and recovery together." >&2
            exit 1
        fi
        [[ "$recipient" =~ ^age1[02-9ac-hj-np-z]{58}$ ]] || {
            echo "BLOCKED: OFFSITE_AGE_RECIPIENT contains an invalid age public key" >&2; exit 1;
        }
    done
    [ "${OFFSITE_ALLOW_PLAINTEXT:-false}" != "true" ] || {
        echo "BLOCKED: OFFSITE_ALLOW_PLAINTEXT must not be enabled in production" >&2; exit 1;
    }
    if [[ "${OFFSITE_S3_ENDPOINT:-}" == *your-objectstorage.com* && "${OFFSITE_S3_SSE:-AES256}" != none ]]; then
        echo "WARNING: Hetzner Object Storage documents only SSE-C for its Encryption action; SSE-S3 (OFFSITE_S3_SSE=${OFFSITE_S3_SSE:-AES256})" >&2
        echo "         is not documented. Prove an upload on staging, or set OFFSITE_S3_SSE=none: objects are already age-encrypted." >&2
    fi
fi

files=(-f docker-compose.prod.yml -f docker-compose.monitoring.yml)
for overlay in "${overlays[@]+"${overlays[@]}"}"; do files+=(-f "$overlay"); done
docker compose ${env_file:+--env-file "$env_file"} "${files[@]}" config --quiet
docker run --rm --entrypoint /bin/promtool \
    -v "$PWD/monitoring:/etc/prometheus:ro" prom/prometheus:v3.5.0 \
    check config /etc/prometheus/prometheus.yml >/dev/null
docker run --rm --entrypoint /bin/promtool \
    -v "$PWD/monitoring:/etc/prometheus:ro" prom/prometheus:v3.5.0 \
    test rules /etc/prometheus/alerts.test.yml >/dev/null

echo "Preflight configuration checks passed ($(( ${#files[@]} / 2 )) compose files rendered). External TLS, backups, alerts, owners and privacy gates still require evidence."
