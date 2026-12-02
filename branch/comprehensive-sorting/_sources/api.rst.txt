HTTP API
========

The web app talks to the backend through the routes below. Every route needs a
logged-in session. Requests changing data under ``/auth`` and
``/api/exports`` also need the CSRF token from ``GET /auth/session``, sent in
the ``X-CSRFToken`` header.

The request bodies and status codes are described in the
:doc:`Python reference <autoapi/index>`, in the ``routes`` modules.

Search
------

.. list-table::
   :header-rows: 1

   * - Route
     - Purpose
   * - ``POST /vectorize``
     - Turn an abstract into a query vector.
   * - ``POST /search``
     - Start a reviewer search from a query vector and the proposal details.
   * - ``GET /status/<id>``
     - Return the progress or the results of a search.
   * - ``GET /api/history``
     - List the current user's past searches.
   * - ``POST /api/exports/<id>``
     - Download reviewers from a finished search as a file.
   * - ``/api/panel-presets``
     - List, save and delete research field presets.

Accounts
--------

.. list-table::
   :header-rows: 1

   * - Route
     - Purpose
   * - ``GET /auth/session``
     - Return the login state and a CSRF token.
   * - ``GET``, ``POST /auth/login``
     - Log in.
   * - ``POST /auth/logout``
     - Log out.
   * - ``POST /auth/password``
     - Change the current user's password.
   * - ``/auth/admin/users``
     - Admin only: list, create, block and delete users.
