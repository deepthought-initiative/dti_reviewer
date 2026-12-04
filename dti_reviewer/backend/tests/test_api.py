import json
from io import BytesIO
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer

from app import create_app
from scripts import initialize_paper_metadata
from search import tasks
from storage import vector_store
from storage.search_history import save_search_state


DATA = Path(__file__).parent / "data"
# Same words as the "Exact copy" paper in papers.json, which must be dropped as a duplicate.
QUERY = "Exoplanet atmospheres studied with transmission spectroscopy to detect water vapor."
OPTIONS = {
    "min_similarity": 0.05, "max_papers": 100, "min_papers": 1, "orcid": "any",
    "affiliation_mode": "any", "affiliation_text": "",
}
SEARCH = {
    "abstract": QUERY, "vector_id": "vector", "objective": "objective",
    "title": "title", "year_start": 2010, "year_end": 2011, "options": OPTIONS,
}
AUTHORS = [{
    "author": '=HYPERLINK("x")', "affiliation": "", "orcid": "", "n_papers": 3,
    "top_similarity": 0.75, "average_similarity": 1 / 3, "combined_rank": 2.0,
    "papers": [{"similarity": value} for value in (0.75, 0.25, 0.0)],
}]


class FakeRedis(dict):
    def setex(self, key, seconds, value):
        self[key] = value


@pytest.fixture
def search_data(tmp_path, monkeypatch):
    # Builds the on-disk layout the app reads in production from papers.json.
    # tmp_path and monkeypatch undo all of it after the test.
    papers = json.loads((DATA / "papers.json").read_text())
    vectorizer = TfidfVectorizer(stop_words="english").fit(
        paper["abstract"] for rows in papers.values() for paper in rows
    )
    joblib.dump(vectorizer, tmp_path / "vectorizer.joblib")
    for year, rows in papers.items():
        ads, embeddings = tmp_path / f"ads/year={year}", tmp_path / f"embeddings/{year}"
        ads.mkdir(parents=True)
        embeddings.mkdir(parents=True)
        pd.DataFrame(rows).to_parquet(ads / "data.parquet")
        # Only refereed papers get vectors, so vector rows and parquet rows differ.
        refereed = [index for index, paper in enumerate(rows) if paper.get("refereed", True)]
        sparse.save_npz(embeddings / "tfidf_embeddings_refereed.npz",
                        vectorizer.transform(rows[index]["abstract"] for index in refereed))
        np.save(embeddings / "refereed_row_indices.npy", np.array(refereed))
    monkeypatch.setattr(initialize_paper_metadata, "YEARS", range(2010, 2012))
    initialize_paper_metadata.build_metadata(
        tmp_path / "ads", tmp_path / "embeddings", tmp_path / "metadata.sqlite"
    )
    monkeypatch.setenv("ADS_UNIFIED_DIR", str(tmp_path / "ads"))
    monkeypatch.setenv("EMBEDDINGS_DIR", str(tmp_path / "embeddings"))
    monkeypatch.setenv("VECTORIZER_PATH", str(tmp_path / "vectorizer.joblib"))
    monkeypatch.setenv("PAPER_METADATA_PATH", str(tmp_path / "metadata.sqlite"))
    monkeypatch.setattr(tasks, "engine", None)
    monkeypatch.setattr(vector_store, "redis_client", FakeRedis())


@pytest.fixture
def app(tmp_path):
    return create_app({"DATABASE": str(tmp_path / "reviewer.sqlite"), "AUTH_MODE": "local"})


def add_user(app, username, is_admin=False):
    args = ["create-user", username, "--password", "password"] + ["--admin"] * is_admin
    assert app.test_cli_runner().invoke(args=args).exit_code == 0


def csrf_token(client):
    return client.get("/auth/session").get_json()["csrf_token"]


def login(app, username):
    client = app.test_client()
    response = client.post(
        "/auth/login", data={"username": username, "password": "password"},
        headers={"X-CSRFToken": csrf_token(client)},
    )
    assert response.status_code == 200
    # Login clears the session, so the pre-login token is no longer valid.
    client.environ_base["HTTP_X_CSRFTOKEN"] = csrf_token(client)
    return client


def submit(client, **changes):
    return client.post("/search", json={**SEARCH, **changes})


@pytest.fixture
def owner(app):
    add_user(app, "alice")
    return login(app, "alice")


@pytest.fixture
def admin(app):
    add_user(app, "admin", is_admin=True)
    return login(app, "admin")


@pytest.fixture
def finished_search(owner, search_data):
    vector_id = owner.post("/vectorize", json={"abstract": QUERY}).get_json()["vector_id"]
    response = submit(owner, vector_id=vector_id)
    assert response.status_code == 202
    return response.get_json()["task_id"]


def test_search_end_to_end(owner, finished_search):
    response = owner.get(f"/status/{finished_search}").get_json()
    assert response["state"] == "SUCCESS"
    # Only the two exoplanet papers match: the exact copy is a duplicate and
    # the lensing and supernova papers share no words with the query.
    # Rivera merges by ORCID, Chen by name, and the unnamed author stays separate.
    results = response["results"]
    assert results["counts"] == {"papers": 2, "author_rows": 5, "with_orcid": 2, "people": 3}
    assert {author["author"]: (author["orcid"], author["n_papers"])
            for author in results["authors"]} == {
        "Rivera, Ana": ("0000-0001", 2), "Chen, Li": ("", 2), "Not listed": ("", 1),
    }


@pytest.mark.parametrize("change", [{"abstract": " hi "}, {"title": " "}])
def test_search_rejects_invalid_input(owner, change):
    assert submit(owner, **change).status_code == 400


def test_searches_are_private(app, owner, finished_search):
    add_user(app, "bob")
    other = login(app, "bob")
    assert owner.get(f"/status/{finished_search}").get_json()["state"] == "SUCCESS"
    assert other.get(f"/status/{finished_search}").status_code == 404
    assert other.get("/api/history").get_json()["searches"] == []


def test_wrong_password_is_rejected(app):
    add_user(app, "alice")
    client = app.test_client()
    response = client.post(
        "/auth/login", data={"username": "alice", "password": "wrong"},
        headers={"X-CSRFToken": csrf_token(client)},
    )
    assert response.status_code == 401


def test_admin_routes_need_admin(owner):
    assert owner.get("/auth/admin/users").status_code == 403


def test_blocked_user_is_logged_out(app, admin):
    add_user(app, "bob")
    user = login(app, "bob")
    users = admin.get("/auth/admin/users").get_json()["users"]
    user_id = next(user["id"] for user in users if user["username"] == "bob")
    assert admin.patch(f"/auth/admin/users/{user_id}", json={"is_blocked": True}).status_code == 204
    assert user.get("/api/history").status_code == 401


def test_csv_export(app, owner, finished_search):
    # Replace the real results with an author name that looks like a spreadsheet formula.
    save_search_state(
        app.config["DATABASE"], finished_search, "SUCCESS",
        results={"options": OPTIONS, "authors": AUTHORS},
    )
    response = owner.post(f"/api/exports/{finished_search}", json={
        "format": "csv", "columns": ["author", "top_k_similarity"], "rows": [0], "k": 2,
    })
    expected = pd.DataFrame({
        "author": ["'=HYPERLINK(\"x\")"], "top_2_average_similarity": [0.5],
    })
    pd.testing.assert_frame_equal(
        pd.read_csv(BytesIO(response.data), encoding="utf-8-sig"), expected
    )
