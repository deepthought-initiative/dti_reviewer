import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity

from search.embedding_cache import EmbeddingCache
from search.options import MAX_PAPERS
from storage.paper_metadata import read_paper_metadata


def aligned_author_values(values, author_count):
    """
    Clean a per-author list such as affiliations or ORCIDs.

    Parameters
    ----------
    values : sequence of str or None
        One value per author. ``'-'`` marks a missing value.
    author_count : int
        Number of authors on the paper.

    Returns
    -------
    list of str
        The stripped values, with ``''`` for missing ones. If *values*
        is None or its length differs from *author_count*, every value
        is ``''``, because the values cannot be matched to authors.
    """
    # A mismatched array cannot safely identify which author owns each value.
    if values is None or len(values) != author_count:
        return [""] * author_count
    return [value.strip() if value and value.strip() != "-" else "" for value in values]


def blockize(author):
    """
    Return a short name key made of the first initial and last name.

    For example ``'Smith, Jane'`` gives ``'j.smith'`` and ``'Smith'``
    gives ``'blank.smith'``.

    Parameters
    ----------
    author : str
        Name in ``'Last, First'`` form.

    Returns
    -------
    str
    """
    name = author.split(",")
    last = name[0].strip()
    if len(name) > 1 and name[1].strip():
        initial = name[1].lstrip()[0]
    else:
        initial = "blank"
    return f"{initial}.{last}".lower()


class SimilarityEnginePapers:
    """
    Score papers against a query and group their authors into reviewers.

    Paths come from the ``ADS_UNIFIED_DIR``, ``EMBEDDINGS_DIR``,
    ``VECTORIZER_PATH`` and ``PAPER_METADATA_PATH`` environment
    variables. ``VECTOR_CACHE_MB`` sets the vector cache budget; the
    default 0 turns the cache off.
    """
    def __init__(self):
        self.ads_unified_dir = Path(os.environ["ADS_UNIFIED_DIR"])
        self.embeddings_dir = Path(os.environ["EMBEDDINGS_DIR"])
        self.vectorizer_path = Path(os.environ["VECTORIZER_PATH"])
        self.vectorizer = joblib.load(self.vectorizer_path)
        self.embedding_cache = EmbeddingCache(
            self.embeddings_dir,
            int(os.environ.get("VECTOR_CACHE_MB", "0")) * 1024**2,
        )

    def read_matched_paper_records(
        self, year, row_indices, on_records_read=None
    ):
        """
        Read the metadata of the given papers from one year.

        Parameters
        ----------
        year : int
            Year of the papers.
        row_indices : array-like of int
            Parquet row indices of the papers.
        on_records_read : callable, optional
            Called with the number of records read after each batch.

        Returns
        -------
        pandas.DataFrame
            One row per entry of *row_indices*, in the same order, with the
            ``title``, ``bibcode``, ``author``, ``orcid_user`` and ``aff``
            columns.
        """
        return read_paper_metadata(
            os.environ["PAPER_METADATA_PATH"], self.ads_unified_dir,
            self.embeddings_dir, year, row_indices, on_records_read,
        )

    def load_year_embeddings(self, year):
        """Return the vectors and row indices of *year*, see `EmbeddingCache.load`."""
        return self.embedding_cache.load(year)

    def vectorize(self, text):
        """Turn *text* into a one-row TF-IDF query vector."""
        return self.vectorizer.transform([text])

    def score_papers_for_year(self, query_vector, year, options):
        """
        Find the papers from *year* most similar to the query.

        Takes the `MAX_PAPERS` best matches by cosine similarity, then
        drops papers at 0.92 or above, which are treated as copies of the
        query, and papers below ``options['min_similarity']``.

        Parameters
        ----------
        query_vector : scipy.sparse.csr_matrix
            One-row query vector from `vectorize`.
        year : int
            Year to score.
        options : dict
            Validated search options, see `validate_options`.

        Returns
        -------
        hits : list of tuple
            ``(year, row_index, similarity)`` for each kept paper, best
            match first.
        paper_count : int
            Number of papers scored in this year.
        """
        proposal_hits = []
        embeddings, original_row_indices = self.load_year_embeddings(year)

        sims = cosine_similarity(query_vector, embeddings).ravel()

        top_idx = np.argsort(sims)[-MAX_PAPERS:][::-1]

        for idx in top_idx:
            similarity = float(sims[idx])

            if similarity >= 0.92 or similarity < options["min_similarity"]:
                continue

            original_row_index = int(original_row_indices[idx])
            proposal_hits.append((year, original_row_index, similarity))

        return proposal_hits, len(original_row_indices)

    def attach_records(self, hits, objective, on_records_read=None):
        """
        Add paper metadata to *hits* and expand them to one row per author.

        Each author gets a ``reviewer_key`` that groups the same person
        across papers: ``orcid:<id>`` when the paper lists an ORCID,
        otherwise ``name:<name>`` with case and spacing normalized. Authors
        with neither get a unique ``entry:`` key, and their name is shown
        as ``'Not listed'``. Papers with no authors are skipped.
        ``paper_rank`` is the paper's rank by similarity among all hits,
        1 being the best.

        Parameters
        ----------
        hits : list of tuple
            ``(year, row_index, similarity)`` for each paper.
        objective : str
            Stored on every row.
        on_records_read : callable, optional
            Progress callback, see `read_matched_paper_records`.

        Returns
        -------
        pandas.DataFrame
            One row per author per paper. ``attrs['papers']`` holds the
            number of papers and ``attrs['author_rows']`` the number of
            rows.
        """
        merged_hits = []
        hits = pd.DataFrame(hits, columns=["year", "row_index", "similarity"])
        hits["paper_rank"] = hits["similarity"].rank(ascending=False)
        records = pd.DataFrame()
        if len(hits):
            records = pd.concat(
                self.read_matched_paper_records(
                    year, group["row_index"].to_numpy(), on_records_read
                ).set_index(group.index)
                for year, group in hits.groupby("year")
            ).loc[hits.index]

        for (_, df_row), year, row_index, similarity, paper_rank in zip(
            records.iterrows(), hits["year"], hits["row_index"], hits["similarity"],
            hits["paper_rank"],
        ):
            authors = df_row["author"]
            if authors is None or len(authors) == 0:
                continue

            merged_hits.append(
                {
                    "objective": objective,
                    "title": df_row["title"],
                    "bibcode": df_row["bibcode"],
                    "author": df_row["author"],
                    "affiliation": aligned_author_values(df_row["aff"], len(authors)),
                    "orcid": aligned_author_values(df_row["orcid_user"], len(authors)),
                    "year": year,
                    "similarity": similarity,
                    "paper_rank": paper_rank,
                    "paper_key": (year, row_index),
                }
            )

        read_in = pd.DataFrame(
            merged_hits,
            columns=[
                "objective",
                "title",
                "bibcode",
                "author",
                "affiliation",
                "orcid",
                "year",
                "similarity",
                "paper_rank",
                "paper_key",
            ],
        )
        read_in["author"] = read_in["author"].apply(list)

        cols = ["author", "orcid", "affiliation"]
        read_in = read_in.explode(cols, ignore_index=True)
        read_in["title"] = read_in["title"].str[0]
        read_in["author"] = read_in["author"].fillna("").str.strip()
        names = read_in["author"].str.replace(r"\s+", " ", regex=True).str.casefold()
        # shortcut: names can merge people; use author IDs when available.
        read_in["reviewer_key"] = ("name:" + names).where(
            read_in["orcid"].eq(""), "orcid:" + read_in["orcid"],
        )
        unnamed = read_in["author"].eq("") & read_in["orcid"].eq("")
        read_in.loc[unnamed, "reviewer_key"] = "entry:" + read_in.index[unnamed].astype(str)
        read_in["author"] = read_in["author"].replace("", "Not listed")
        read_in["block"] = read_in["author"].apply(blockize)
        read_in.attrs = {
            "papers": len(merged_hits),
            "author_rows": len(read_in),
        }
        return read_in

    def rollup(self, rows):
        """
        Combine author rows into one row per reviewer and rank them.

        Parameters
        ----------
        rows : pandas.DataFrame
            Output of `attach_records`.

        Returns
        -------
        pandas.DataFrame
            One row per reviewer, sorted by ``average_similarity``, highest
            first. ``n_papers`` counts distinct papers, ``position_score``
            sums ``1 / paper_rank`` over them, and ``combined_rank`` adds
            the ranks by average similarity and by position score.
            ``papers`` lists the reviewer's papers, best match first. The
            name, ORCID and affiliation come from the reviewer's first row.
        """
        people = []

        unique_papers = rows.drop_duplicates(["reviewer_key", "paper_key"])
        for _, group in unique_papers.groupby("reviewer_key", sort=False):
            papers = [
                {
                    "title": row.title,
                    "bibcode": row.bibcode,
                    "year": row.year,
                    "similarity": row.similarity,
                }
                for row in group.itertuples()
            ]
            papers = sorted(
                papers,
                key=lambda paper: paper["similarity"],
                reverse=True,
            )
            people.append(
                {
                    "author": group["author"].iloc[0],
                    "orcid": group["orcid"].iloc[0],
                    "affiliation": group["affiliation"].iloc[0],
                    "block": group["block"].iloc[0],
                    "n_papers": len(group),
                    "top_similarity": group["similarity"].max(),
                    "average_similarity": group["similarity"].mean(),
                    "position_score": (1 / group["paper_rank"]).sum(),
                    "papers": papers,
                }
            )

        ranked = (
            pd.DataFrame(
                people,
                columns=[
                    "author",
                    "orcid",
                    "affiliation",
                    "block",
                    "n_papers",
                    "top_similarity",
                    "average_similarity",
                    "position_score",
                    "papers",
                ],
            )
            .sort_values("average_similarity", ascending=False)
            .reset_index(drop=True)
        )
        ranked["similarity_rank"] = ranked["average_similarity"].rank(
            ascending=False
        )
        ranked["position_rank"] = ranked["position_score"].rank(
            ascending=False
        )
        ranked["combined_rank"] = (
            ranked["similarity_rank"] + ranked["position_rank"]
        )
        return ranked
