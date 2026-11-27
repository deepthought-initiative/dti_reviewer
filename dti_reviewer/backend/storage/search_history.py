import json
import sqlite3


def save_search_state(database, search_id, state, *, progress=None, results=None, error=None):
    """
    Save the state of a search to the app database.

    Overwrites the ``state``, ``progress``, ``results`` and ``error``
    columns, so any of them not passed is cleared.

    Parameters
    ----------
    database : str or None
        Path of the app database. None does nothing.
    search_id : str
        ID of the search.
    state : {'PENDING', 'PROGRESS', 'SUCCESS', 'FAILURE'}
        New state.
    progress, results : dict, optional
        Saved as JSON.
    error : str, optional
        Message shown to the user.
    """
    if database is None:
        return
    connection = sqlite3.connect(database, timeout=5)
    try:
        with connection:
            connection.execute(
                "UPDATE searches SET state = ?, progress = ?, results = ?, error = ? WHERE id = ?",
                (state, json.dumps(progress) if progress is not None else None,
                 json.dumps(results) if results is not None else None, error, search_id),
            )
    finally:
        connection.close()
