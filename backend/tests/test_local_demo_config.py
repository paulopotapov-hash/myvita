import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.main import app


def _settings(**overrides):
    values = {
        "JWT_SECRET_KEY": "local-test-secret-with-sufficient-length-123456",
        "DATABASE_URL": "postgresql+psycopg://demo:demo@127.0.0.1:5434/myvita_demo",
        "LOCAL_DEMO_MODE": True,
        "ENVIRONMENT": "development",
        "COOKIE_SECURE": False,
        "MFA_REQUIRED_FOR_STAFF": False,
        "CORS_ORIGINS": ["http://localhost:5173"],
        "ALLOWED_HOSTS": ["localhost", "127.0.0.1"],
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_demo_refuses_nonlocal_environment(environment):
    with pytest.raises(ValidationError, match="LOCAL_DEMO_MODE"):
        _settings(ENVIRONMENT=environment)


@pytest.mark.parametrize("database_url", [
    "postgresql+psycopg://demo:demo@127.0.0.1:5434/myvita",
    "postgresql+psycopg://demo:demo@db.example.org:5432/myvita_demo",
])
def test_demo_refuses_real_or_remote_database(database_url):
    with pytest.raises(ValidationError, match="LOCAL_DEMO_MODE"):
        _settings(DATABASE_URL=database_url)


def test_demo_refuses_public_origin_and_mfa_enforcement():
    with pytest.raises(ValidationError, match="LOCAL_DEMO_MODE"):
        _settings(CORS_ORIGINS=["https://example.org"])
    with pytest.raises(ValidationError, match="LOCAL_DEMO_MODE"):
        _settings(MFA_REQUIRED_FOR_STAFF=True)


def test_demo_route_is_absent_from_normal_application():
    # FastAPI >= 0.141 keeps included routers as entries without `.path`, so scanning
    # `app.routes` would pass vacuously; a fresh OpenAPI build resolves every route.
    from fastapi.openapi.utils import get_openapi

    paths = get_openapi(title="probe", version="0", routes=app.routes)["paths"]
    assert "/api/v1/auth/login" in paths  # the probe does see included routers
    assert not any(path.startswith("/api/v1/auth/demo") for path in paths)
