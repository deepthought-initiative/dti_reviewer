import logging
from pathlib import Path
from time import monotonic

import numpy as np
from scipy import sparse


logger = logging.getLogger(__name__)


class EmbeddingCache:
    """
    Per-year cache of paper vectors within a memory budget.

    A cached year is read again when its files change size or
    modification time. Years that do not fit in the budget are read
    from disk on every call.

    Parameters
    ----------
    directory : str or pathlib.Path
        Folder holding one subfolder of vectors per year.
    budget_bytes : int
        Most memory the cached vectors may use. Zero turns caching off.

    Raises
    ------
    ValueError
        If *budget_bytes* is negative.
    """
    def __init__(self, directory, budget_bytes):
        if budget_bytes < 0:
            raise ValueError("VECTOR_CACHE_MB must be zero or greater")
        self.directory = Path(directory)
        self.budget_bytes = budget_bytes
        self.cached_bytes = 0
        self.entries = {}

    def load(self, year):
        """
        Return the vectors of *year* and the parquet row of each vector.

        Parameters
        ----------
        year : int
            Year to load.

        Returns
        -------
        vectors : scipy.sparse.csr_matrix
            One TF-IDF row per refereed paper.
        rows : numpy.ndarray
            Parquet row index of each vector row.
        """
        directory = self.directory / str(year)
        paths = [
            directory / "tfidf_embeddings_refereed.npz",
            directory / "refereed_row_indices.npy",
        ]
        stats = [path.stat() for path in paths]
        # shortcut: trusts size and mtime; hash files if these can mask changes.
        signature = [(stat.st_size, stat.st_mtime_ns) for stat in stats]
        cached = self.entries.get(year)
        if cached is not None:
            old_signature, vectors, rows, size = cached
            if signature == old_signature:
                return vectors, rows
            self.cached_bytes -= size
            del self.entries[year]

        vectors = sparse.load_npz(paths[0])
        rows = np.load(paths[1], allow_pickle=False)
        size = sum(array.nbytes for array in (
            vectors.data, vectors.indices, vectors.indptr, rows
        ))
        if self.cached_bytes + size <= self.budget_bytes:
            self.entries[year] = (signature, vectors, rows, size)
            self.cached_bytes += size
        return vectors, rows

    def preload(self, years):
        """
        Load *years* into the cache in order until the budget is full.

        Parameters
        ----------
        years : iterable of int
            Years to load.
        """
        started = monotonic()
        for year in years:
            if self.cached_bytes >= self.budget_bytes:
                break
            self.load(year)
            if year not in self.entries:
                break
        logger.info(
            "Preloaded %d years of vectors: %.1f MiB in %.1fs",
            len(self.entries), self.cached_bytes / 1024**2,
            monotonic() - started,
        )
