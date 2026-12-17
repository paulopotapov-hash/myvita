#!/usr/bin/env bash
# Generate the runtime env file ON the host, so secrets never travel through chat, tickets or laptops.
#
#   generate_env.sh <public_domain> <output_file> [--no-offsite]
#
# Example (pilot host, file on the encrypted volume):
#   sudo -u myvita-ops deploy/host/generate_env.sh staging.myvita.pt /srv/myvita-data/config/.env.production
#
# Starts from .env.production.example, fills every value this host can generate itself with fresh
# random material (database owner/runtime passwords, JWT, MFA and fingerprint keys, metrics token,
# Grafana admin) and the hostname settings. It never overwrites an existing file and prints no
# secret. Off-site backup values (bucket, region, endpoint, prefix-scoped credentials, age public
# keys) come from the backup provider and the key custodians and stay as <INJECT_...> placeholders,
# which production_preflight.sh refuses until they are filled.
#
# --no-offsite disables the off-site copy (OFFSITE_BACKUP_ENABLED=false) and blanks its
# placeholders. Only for a synthetic staging host before its bucket exists; never for real data.
#
# Back up MFA_ENCRYPTION_KEY in the approved secret manager: losing it invalidates every MFA
# enrolment (docs/security/account-lifecycle.md).
set -euo pipefail
domain="${1:?Usage: $0 <public_domain> <output_file> [--no-offsite]}"
output="${2:?Usage: $0 <public_domain> <output_file> [--no-offsite]}"
offsite=true
case "${3:-}" in
    '') ;;
    --no-offsite) offsite=false ;;
    *) echo "Unknown option: $3" >&2; exit 2 ;;
esac
[[ "$domain" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || {
    echo "ERROR: '$domain' is not a lowercase DNS hostname." >&2; exit 1; }
[ ! -e "$output" ] || { echo "ERROR: $output already exists; refusing to overwrite secrets." >&2; exit 1; }
template="$(cd "$(dirname "$0")/../.." && pwd)/.env.production.example"
[ -r "$template" ] || { echo "ERROR: template $template not found." >&2; exit 1; }
command -v python3 >/dev/null || { echo "ERROR: python3 is required." >&2; exit 1; }

umask 077
MYVITA_DOMAIN="$domain" MYVITA_OFFSITE="$offsite" python3 - "$template" "$output" <<'PY'
import base64, os, re, secrets, sys

template, output = sys.argv[1:]
domain = os.environ["MYVITA_DOMAIN"]
offsite = os.environ["MYVITA_OFFSITE"] == "true"
token = lambda: secrets.token_urlsafe(48)
generated = {
    "POSTGRES_USER": "myvita_owner",
    "POSTGRES_PASSWORD": token(),
    "POSTGRES_DB": "myvita",
    "APP_DB_ROLE": "myvita_app",
    "APP_DB_PASSWORD": token(),
    "JWT_SECRET_KEY": token(),
    "MFA_ENCRYPTION_KEY": base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
    "PRIVACY_FINGERPRINT_KEY": token(),
    "PUBLIC_DOMAIN": domain,
    "ALLOWED_HOSTS": f'["{domain}"]',
    "CORS_ORIGINS": f'["https://{domain}"]',
    "METRICS_TOKEN": token(),
    "GRAFANA_ADMIN_USER": "myvita-grafana-admin",
    "GRAFANA_ADMIN_PASSWORD": token(),
}
if not offsite:
    generated["OFFSITE_BACKUP_ENABLED"] = "false"
offsite_keys = {"OFFSITE_S3_BUCKET", "OFFSITE_S3_REGION", "OFFSITE_S3_ENDPOINT", "OFFSITE_AGE_RECIPIENT",
                "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"}
lines, remaining = [], []
for line in open(template, encoding="utf-8").read().splitlines():
    match = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$", line)
    if match:
        key, value = match.groups()
        if key in generated:
            value = generated[key]
        elif key == "AWS_SESSION_TOKEN" or (not offsite and key in offsite_keys):
            value = ""  # optional, or unused while off-site is disabled
        elif key == "OFFSITE_S3_ENDPOINT" and "<INJECT_" in value:
            value = ""  # empty means AWS; set it for any other S3 provider
        if "<INJECT_" in value:
            remaining.append(key)
        line = f"{key}={value}"
    lines.append(line)
fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as handle:
    handle.write("\n".join(lines) + "\n")
print(f"Wrote {output} (0600) for {domain}; no secret was printed.")
if not offsite:
    print("Off-site backup DISABLED: synthetic staging only, never acceptable with real data.")
if remaining:
    print("Still to fill from the backup provider / key custodians: " + ", ".join(remaining))
if offsite:
    print("For a non-AWS S3 provider also set OFFSITE_S3_ENDPOINT (e.g. https://hel1.your-objectstorage.com).")
print("Back up MFA_ENCRYPTION_KEY in the approved secret manager now.")
PY
