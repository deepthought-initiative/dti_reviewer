import json
import sqlite3
from pathlib import Path

import pandas as pd


METADATA_COLUMNS = ["title", "bibcode", "author", "orcid_user", "aff"]
FIRST_YEAR = 2004
LAST_YEAR = 2024
YEARS = range(FIRST_YEAR, LAST_YEAR + 1)


def is_valid_year_range(year_start, year_end):
    """
    Check that both years are whole numbers, in range and in order.

    Booleans are rejected even though Python treats them as integers.

    Returns
    -------
    bool
        True if ``FIRST_YEAR <= year_start <= year_end <= LAST_YEAR``.
    """
    # type() rather than isinstance(): bool is an int subclass.
    return (
        type(year_start) is int
        and type(year_end) is int
        and FIRST_YEAR <= year_start <= year_end <= LAST_YEAR
    )


def source_signature(ads_dir, embeddings_dir, year):
    """
    Describe one year's source files so that changes can be detected.

    Parameters
    ----------
    ads_dir, embeddings_dir : str or pathlib.Path
        Folders holding the parquet files and the vectors.
    year : int
        Year to describe.

    Returns
    -------
    str
        JSON holding `METADATA_COLUMNS` and the size and modification
        time of each source file.
    """
    paths = [
        Path(ads_dir) / f"year={year}/data.parquet",
        Path(embeddings_dir) / str(year) / "refereed_row_indices.npy",
        Path(embeddings_dir) / str(year) / "tfidf_embeddings_refereed.npz",
    ]
    # shortcut: trusts size and mtime; hash files if these can mask changes.
    stats = [path.stat() for path in paths]
    return json.dumps([
        METADATA_COLUMNS,
        [(stat.st_size, stat.st_mtime_ns) for stat in stats],
    ])


def read_paper_metadata(
    database, ads_dir, embeddings_dir, year, row_indices, on_records_read=None
):
    """
    Read paper records from the metadata database.

    Parameters
    ----------
    database : str or pathlib.Path
        Path of the database built by ``initialize_paper_metadata``.
        It is opened read-only.
    ads_dir, embeddings_dir : str or pathlib.Path
        Source folders, used to check that the database is current.
    year : int
        Year of the papers.
    row_indices : iterable of int
        Parquet row indices to read. Repeats are allowed.
    on_records_read : callable, optional
        Called with the number of records read after each batch of up
        to 500.

    Returns
    -------
    pandas.DataFrame
        One row per entry of *row_indices*, in the same order, with the
        `METADATA_COLUMNS`.

    Raises
    ------
    ValueError
        If the database was built from other source files or is
        missing a requested row. Rebuild it with
        ``initialize_paper_metadata``.
    """
    requested = [int(index) for index in row_indices]
    unique_rows = sorted(set(requested))
    records = {}
    connection = sqlite3.connect(
        Path(database).resolve().as_uri() + "?mode=ro", uri=True
    )
    try:
        source = connection.execute(
            "SELECT signature FROM sources WHERE year = ?", (year,)
        ).fetchone()
        signature = source_signature(ads_dir, embeddings_dir, year)
        if source is None or source[0] != signature:
            raise ValueError(
                f"Paper metadata is outdated for {year}; rebuild the lookup"
            )
        for start in range(0, len(unique_rows), 500):
            batch = unique_rows[start:start + 500]
            placeholders = ",".join("?" for _ in batch)
            rows = connection.execute(
                "SELECT row_index, payload FROM papers WHERE year = ? "
                f"AND row_index IN ({placeholders})", [year, *batch],
            ).fetchall()
            if len(rows) != len(batch):
                raise ValueError(
                    f"Incomplete paper metadata for {year}; rebuild the lookup"
                )
            records.update(
                (index, json.loads(payload)) for index, payload in rows
            )
            if on_records_read is not None:
                on_records_read(len(rows))
    finally:
        connection.close()
    return pd.DataFrame(
        [records[index] for index in requested], columns=METADATA_COLUMNS
    )
