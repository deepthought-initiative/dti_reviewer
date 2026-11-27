from time import monotonic

from celery.signals import worker_init

from celery_app import celery
from search.similarity_engine import SimilarityEnginePapers
from search.options import filter_reviewers, validate_options
from storage.vector_store import load_vector
from storage.search_history import save_search_state
from storage.paper_metadata import YEARS, is_valid_year_range


engine = None


def initialize_similarity_engine():
    """Return the process-wide `SimilarityEnginePapers`, creating it on first use."""
    global engine
    if engine is None:
        engine = SimilarityEnginePapers()
    return engine


@worker_init.connect
def preload_embeddings(**kwargs):
    """Fill the vector cache when a Celery worker starts."""
    initialize_similarity_engine().embedding_cache.preload(YEARS)


@celery.task(bind=True)
def query_experts_task(
    self, vector_id, objective, title, year_start, year_end, options, database=None
):
    """
    Celery task that runs a reviewer search and saves the outcome.

    On success the results are saved to *database* and returned. On any
    error the search is saved as failed and the error is raised again.

    Parameters
    ----------
    vector_id : str
        ID of the query vector from ``/vectorize``.
    objective, title : str
        The proposal's objective and title.
    year_start, year_end : int
        First and last year to search, inclusive.
    options : dict
        Search options, see `validate_options`.
    database : str, optional
        Path of the app database. None skips saving.

    Returns
    -------
    dict
        See `find_reviewers`.
    """
    try:
        results = find_reviewers(
            self, vector_id, objective, title, database, year_start, year_end, options
        )
        save_search_state(database, self.request.id, "SUCCESS", results=results)
        return results
    except Exception:
        save_search_state(
            database, self.request.id, "FAILURE",
            error="Search failed. Please start a new search.",
            progress={"options": options},
        )
        raise


def find_reviewers(
    self, vector_id, objective, title, database, year_start, year_end, options
):
    """
    Run a reviewer search and report progress along the way.

    Scores every year from *year_start* to *year_end*, keeps the
    ``options['max_papers']`` best papers overall, reads their
    metadata, groups their authors into reviewers and applies the
    filters. Progress is saved to *database* and sent to Celery as
    ``PROGRESS`` updates.

    Parameters
    ----------
    self : celery.Task
        The running task, used for its ID and progress updates.
    vector_id, objective, title, database, year_start, year_end, options
        See `query_experts_task`.

    Returns
    -------
    dict
        ``options``, ``year_start``, ``year_end``, ``counts``
        (``papers``, ``author_rows``, ``with_orcid``, ``people``) and
        ``authors``, the filtered reviewers as records from
        `SimilarityEnginePapers.rollup`.

    Raises
    ------
    ValueError
        If the year range or options are invalid, or the query vector
        has expired.
    """
    if not is_valid_year_range(year_start, year_end):
        raise ValueError("Invalid search year range")
    options = validate_options(options)
    similarity_engine = initialize_similarity_engine()
    query_vector = load_vector(vector_id)
    if query_vector is None:
        raise ValueError("Query vector not found or expired")

    proposal_hits = []
    papers_scored = 0

    def report_progress(stage, percent, **details):
        progress = {
            "options": options,
            "stage": stage,
            "percent": percent,
            "papers_scored": papers_scored,
            **details,
        }
        save_search_state(database, self.request.id, "PROGRESS", progress=progress)
        self.update_state(state="PROGRESS", meta=progress)

    report_progress("scoring", 0)
    for year in range(year_start, year_end + 1):
        year_hits, year_paper_count = similarity_engine.score_papers_for_year(
            query_vector, year, options
        )
        proposal_hits.extend(year_hits)
        papers_scored += year_paper_count
        scored_share = (year - year_start + 1) / (year_end - year_start + 1)
        report_progress("scoring", scored_share, year=year)

    proposal_hits = sorted(
        proposal_hits,
        key=lambda hit: hit[2],
        reverse=True,
    )
    top_papers_for_objective = proposal_hits[:options["max_papers"]]
    total_papers = len(top_papers_for_objective)
    papers_read = 0
    last_update = monotonic()
    report_progress("reading", 0, papers_read=0, total_papers=total_papers)

    def report_records_read(count):
        nonlocal papers_read, last_update
        papers_read += count
        now = monotonic()
        if now - last_update >= 0.5 or papers_read == total_papers:
            report_progress(
                "reading",
                papers_read / total_papers,
                papers_read=papers_read,
                total_papers=total_papers,
            )
            last_update = now

    rows = similarity_engine.attach_records(
        top_papers_for_objective,
        objective,
        on_records_read=report_records_read,
    )
    report_progress(
        "grouping", 1, papers_read=papers_read, total_papers=total_papers
    )
    authors = filter_reviewers(similarity_engine.rollup(rows), options)

    return {
        "options": options,
        "year_start": year_start,
        "year_end": year_end,
        "counts": {
            "papers": rows.attrs["papers"],
            "author_rows": rows.attrs["author_rows"],
            "with_orcid": int(rows["orcid"].ne("").sum()),
            "people": len(authors),
        },
        "authors": authors.to_dict(orient="records"),
    }
