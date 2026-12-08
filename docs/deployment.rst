Deployment
==========

Settings
--------

Set the environment variables below before ``docker compose up``.

.. list-table::
   :header-rows: 1

   * - Variable
     - Meaning
   * - ``SECRET_KEY``
     - Signs login sessions. Required. Keep the same value across restarts, or
       every user is logged out.
   * - ``ADS_UNIFIED_DIR``, ``EMBEDDINGS_DIR``, ``VECTORIZER_PATH``
     - Paper data, see :doc:`getting_started`.
   * - ``PAPER_METADATA_DIR``
     - Folder for the paper lookup database. Default ``./expert-data``.
   * - ``AUTH_MODE``
     - ``local`` (default) for usernames and passwords, or ``oidc`` for
       login through an external identity provider.
   * - ``OIDC_CLIENT_ID``, ``OIDC_CLIENT_SECRET``, ``OIDC_METADATA_URL``, ``OIDC_REDIRECT_URI``
     - Required when ``AUTH_MODE`` is ``oidc``.
   * - ``APP_BASE_PATH``
     - Serve the app under a sub path such as ``/reviewer``. Default ``/``.
   * - ``SESSION_COOKIE_SECURE``
     - Set to ``true`` when the app is served over HTTPS.
   * - ``VECTOR_CACHE_MB``
     - Memory the worker may use to keep paper vectors loaded. Default 5500.

Users
-----

With local login, admins manage users on the admin page, or from the command
line:

.. code-block:: bash

   docker compose exec backend conda run -n dti_reviewer flask create-user <name>
   docker compose exec backend conda run -n dti_reviewer flask promote-user <user id>

With OIDC login, an account is created on a user's first login.

Updating the paper data
-----------------------

Replace the data files and restart. The ``metadata`` service notices the
change and rebuilds the lookup database before the worker starts.
