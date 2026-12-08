import json
import sqlite3

import pandas as pd
import pytest

from search.options import filter_reviewers
from storage.paper_metadata import read_paper_metadata, source_signature


@pytest.mark.parametrize("change, expected", [
    ({"min_papers": 2}, ["A", "C", "D"]),
    ({"orcid": "present"}, ["A", "B", "D"]),
    ({"affiliation_mode": "contains", "affiliation_text": "mit"}, ["A", "B"]),
])
def test_filter_reviewers(change, expected):
    authors = pd.DataFrame({
        "author": ["A", "B", "C", "D"],
        "n_papers": [3, 1, 3, 3],
        "orcid": ["0000", "0001", "", "0002"],
        "affiliation": ["MIT", "MIT ", "Harvard", " "],
    })
    options = {"min_papers": 1, "orcid": "any", "affiliation_mode": "any",
               "affiliation_text": "", **change}
    assert filter_reviewers(authors, options)["author"].tolist() == expected


def test_read_paper_metadata(tmp_path):
    ads, embeddings = tmp_path / "ads", tmp_path / "embeddings"
    for path in (ads / "year=2010/data.parquet",
                 embeddings / "2010/refereed_row_indices.npy",
                 embeddings / "2010/tfidf_embeddings_refereed.npz"):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"data")
    database = tmp_path / "metadata.sqlite"
    with sqlite3.connect(database) as connection:
        connection.executescript(
            "CREATE TABLE papers (year, row_index, payload);"
            "CREATE TABLE sources (year, signature, papers);"
        )
        connection.execute("INSERT INTO sources VALUES (2010, ?, 2)",
                           (source_signature(ads, embeddings, 2010),))
        connection.executemany("INSERT INTO papers VALUES (2010, ?, ?)", [
            (index, json.dumps({"bibcode": f"b{index}"})) for index in range(2)
        ])
    connection.close()

    def read(rows):
        return read_paper_metadata(database, ads, embeddings, 2010, rows)

    assert read([1, 0, 1])["bibcode"].tolist() == ["b1", "b0", "b1"]
    with pytest.raises(ValueError, match="Incomplete"):
        read([5])
    (ads / "year=2010/data.parquet").write_bytes(b"changed data")
    with pytest.raises(ValueError, match="outdated"):
        read([0])
