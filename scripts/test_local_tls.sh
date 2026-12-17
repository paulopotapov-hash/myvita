#!/usr/bin/env bash
# Disposable production-topology rehearsal, synthetic data and loopback TLS only.
# No public DNS, trusted-store changes, external backups or production secrets.
set -euo pipefail
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"
for tool in docker openssl python3 curl jq; do command -v "$tool" >/dev/null; done
docker info >/dev/null
umask 077
work="$(mktemp -d "${TMPDIR:-/tmp}/myvita-tls.XXXXXX")"
project="myvita-tls-$(openssl rand -hex 4)"
host=myvita-rehearsal.invalid
port=18443
compose() { docker compose --project-name "$project" --env-file "$work/env" -f "$repo_root/docker-compose.prod.yml" -f "$work/overlay.yml" "$@"; }
cleanup() {
    rc=$?
    trap - EXIT INT TERM
    if [ "$rc" != 0 ]; then compose ps >&2 || true; fi
    compose down --volumes --remove-orphans >/dev/null 2>&1 || true
    rm -rf "$work"
    exit "$rc"
}
trap cleanup EXIT INT TERM
# Select a subnet disjoint from existing Docker networks without changing them.
subnet="$(python3 - <<'NETPY'
import ipaddress, json, secrets, subprocess
ids = subprocess.check_output(['docker','network','ls','-q'], text=True).split()
networks = json.loads(subprocess.check_output(['docker','network','inspect',*ids], text=True)) if ids else []
used = [ipaddress.ip_network(c['Subnet']) for n in networks for c in (n.get('IPAM',{}).get('Config') or []) if c.get('Subnet')]
for _ in range(256):
    candidate = ipaddress.ip_network(f'10.203.{secrets.randbelow(256)}.0/24')
    if not any(candidate.overlaps(n) for n in used if n.version == 4):
        print(candidate); break
else:
    raise SystemExit('No unused rehearsal subnet found')
NETPY
)"
proxy_ip="${subnet%0/24}10"
# Generated values never leave this disposable local environment.
python3 - "$work/env" "$host" "$port" <<'PY'
import base64, secrets, sys
from pathlib import Path
path, host, port = sys.argv[1:]
values = dict(POSTGRES_USER='rehearsal_owner', POSTGRES_DB='rehearsal_test',
              APP_DB_ROLE='rehearsal_app', PUBLIC_DOMAIN=host,
              ALLOWED_HOSTS='["'+host+'"]', CORS_ORIGINS='["https://'+host+':'+port+'"]')
for key in ('POSTGRES_PASSWORD','APP_DB_PASSWORD','JWT_SECRET_KEY','PRIVACY_FINGERPRINT_KEY','METRICS_TOKEN','GRAFANA_ADMIN_PASSWORD','STAGING_SEED_PASSWORD'):
    values[key] = secrets.token_hex(32)
values['MFA_ENCRYPTION_KEY'] = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()
Path(path).write_text(''.join(f'{key}={value}\n' for key,value in values.items()))
PY
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -keyout "$work/privkey.pem" -out "$work/fullchain.pem" \
    -subj "/CN=$host" -addext "subjectAltName=DNS:$host" >/dev/null 2>&1
# Compose >=2.24.4 !override prevents inheriting the base public HTTP binding.
cat > "$work/overlay.yml" <<YAML
services:
  proxy:
    ports: !override
      - "127.0.0.1:18443:8443"
      - "127.0.0.1:18080:8080"
    volumes:
      - $repo_root/proxy/nginx.tls.conf.template.example:/etc/nginx/templates/default.conf.template:ro
      - $work/fullchain.pem:/etc/nginx/tls/fullchain.pem:ro
      - $work/privkey.pem:/etc/nginx/tls/privkey.pem:ro
    networks:
      edge:
        ipv4_address: $proxy_ip
  backend:
    command: ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--proxy-headers", "--forwarded-allow-ips", "$proxy_ip"]
    environment:
      TRUSTED_PROXIES: '["$proxy_ip"]'
  backup:
    environment:
      BACKUP_RUN_ON_START: "false"
      OFFSITE_BACKUP_ENABLED: "false"
networks:
  edge:
    ipam:
      config: !override
        - subnet: $subnet
YAML
# The nginx worker needs to read this test key. The parent directory stays 0700.
chmod 644 "$work/fullchain.pem" "$work/privkey.pem"
compose config --quiet
compose up --build -d --wait --wait-timeout 180 db backend frontend proxy
seed_password="$(sed -n 's/^STAGING_SEED_PASSWORD=//p' "$work/env")"
compose exec -T -e STAGING_SEED_CONFIRM=yes -e "STAGING_SEED_PASSWORD=$seed_password" backend python -m scripts.seed_staging >/dev/null
mkdir "$work/bin"
real_curl="$(command -v curl)"
# Scope name resolution and certificate trust to this child process only.
cat > "$work/bin/curl" <<WRAPPER
#!/usr/bin/env bash
exec "$real_curl" --noproxy '*' --resolve '$host:$port:127.0.0.1' --cacert '$work/fullchain.pem' "\$@"
WRAPPER
chmod 700 "$work/bin/curl"
PATH="$work/bin:$PATH" SMOKE_BASE_URL="https://$host:$port" \
    SMOKE_EMAIL=patient-a@staging.example SMOKE_PASSWORD="$seed_password" SMOKE_EXPECTED_ROLE=patient \
    bash scripts/production_smoke.sh
# Enrol an existing synthetic admin and test the MFA challenge over TLS.
PATH="$work/bin:$PATH" REHEARSAL_URL="https://$host:$port" REHEARSAL_PASSWORD="$seed_password" REHEARSAL_WORK="$work" python3 - <<'MFAPY'
import base64, hashlib, hmac, json, os, struct, subprocess, time
from pathlib import Path
base = os.environ['REHEARSAL_URL']
password = os.environ['REHEARSAL_PASSWORD']
jar = str(Path(os.environ['REHEARSAL_WORK']) / 'admin-cookies')
csrf = ''
def post(path, payload):
    body = subprocess.check_output(['curl','--fail','--silent','--show-error','-b',jar,'-c',jar,
        '-H','Content-Type: application/json','-H','X-CSRF-Token: '+csrf,
        '--data-binary','@-',base+'/api/v1'+path], input=json.dumps(payload).encode())
    return json.loads(body)
me = post('/auth/login', dict(email='admin-a@staging.example', password=password))
assert me['pending_action'] == 'mfa_setup', 'Expected production admin MFA gate'
for line in Path(jar).read_text().splitlines():
    fields = line.split('\t')
    if len(fields) == 7 and fields[5] == 'myvita_csrf':
        csrf = fields[6]
seed = post('/auth/mfa/setup', {})['secret']
key = base64.b32decode(seed + '=' * (-len(seed) % 8))
mac = hmac.new(key, struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest()
offset = mac[-1] & 15
code = str((struct.unpack('>I', mac[offset:offset+4])[0] & 0x7fffffff) % 1000000).zfill(6)
recovery = post('/auth/mfa/enable', dict(code=code))['recovery_codes'][0]
env = dict(os.environ, SMOKE_BASE_URL=base, SMOKE_EMAIL='admin-a@staging.example',
           SMOKE_PASSWORD=password, SMOKE_EXPECTED_ROLE='clinic_admin', SMOKE_MFA_CODE=recovery)
subprocess.run(['bash','scripts/production_smoke.sh'], env=env, check=True)
print('PASS mandatory admin MFA gate, TOTP enrolment and recovery-code challenge over TLS')
MFAPY
# Force both supported protocol versions (no certificate-verification bypass).
for version in 1.2 1.3; do
    # macOS curl may use SecureTransport without TLS 1.3; OpenSSL can pin both.
    protocol_flag="-tls${version/./_}"
    openssl s_client -connect "127.0.0.1:$port" -servername "$host" \
        -verify_hostname "$host" -CAfile "$work/fullchain.pem" -verify_return_error \
        "$protocol_flag" < /dev/null > "$work/tls-$version.log" 2>&1
    grep -q 'Verify return code: 0 (ok)' "$work/tls-$version.log"
    echo "PASS TLS $version with hostname and certificate verification"
done
redirect="$("$real_curl" --noproxy '*' --resolve "$host:18080:127.0.0.1" -sSI "http://$host:18080/" | tr -d '\r')"
grep -q '^HTTP/1.1 301' <<< "$redirect"
grep -qi "^Location: https://$host/" <<< "$redirect"
echo 'PASS HTTP redirect (production port 443 target; local TLS uses 18443)'
# No-store at the proxy boundary, even for an unauthenticated API denial.
"$real_curl" --noproxy '*' --resolve "$host:$port:127.0.0.1" --cacert "$work/fullchain.pem" \
    -sS -D "$work/headers" -o /dev/null "https://$host:$port/api/v1/auth/me"
grep -qi '^cache-control:.*no-store' "$work/headers"
echo 'PASS API no-store through TLS proxy'
echo 'PASS local production TLS rehearsal; remote staging/CA renewal/operator evidence remain pending'
