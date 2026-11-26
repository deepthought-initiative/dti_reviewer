import os

from celery_app import celery

# app.py builds an app at import time; keep that import off disk and in local auth.
os.environ.update(SECRET_KEY="test", DATABASE=":memory:", AUTH_MODE="local")
# Run Celery tasks inside the test process, so no broker or Redis is needed.
celery.conf.update(
    task_always_eager=True, broker_url="memory://", result_backend="cache+memory://"
)
