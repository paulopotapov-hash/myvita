"""Run the isolated local DEMO API using secrets from .env.demo.local."""

import os
import pathlib


def main() -> None:
    root = pathlib.Path(__file__).resolve().parents[2]
    values = dict(
        line.split("=", 1)
        for line in (root / ".env.demo.local").read_text().splitlines()
        if "=" in line
    )
    password = values["MYVITA_DEMO_DB_PASSWORD"]
    secret = values["MYVITA_DEMO_JWT_SECRET_KEY"]
    env = dict(os.environ)
    env.update({
        "ENVIRONMENT": "development",
        "LOCAL_DEMO_MODE": "true",
        "DATABASE_URL": f"postgresql+psycopg://myvita_demo:{password}@127.0.0.1:5434/myvita_demo",
        "JWT_SECRET_KEY": secret,
        "COOKIE_SECURE": "false",
        "MFA_REQUIRED_FOR_STAFF": "false",
        "CORS_ORIGINS": '["http://localhost:5173"]',
        "ALLOWED_HOSTS": '["localhost","127.0.0.1"]',
        "ALLOW_PUBLIC_CLINIC_ONBOARDING": "false",
        "ALLOW_PUBLIC_PATIENT_REGISTRATION": "false",
        "ALLOW_DIRECT_STAFF_CREATION": "false",
    })
    os.chdir(root / "backend")
    executable = root / ".local-demo/venv/bin/uvicorn"
    os.execve(str(executable), ["uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--no-access-log"], env)


if __name__ == "__main__":
    main()
