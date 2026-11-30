Getting started
===============

DTI Reviewer runs as a set of Docker containers: the web app, the API, a
background worker and Redis.

Requirements
------------

- Docker with Docker Compose.
- The paper data:

  - NASA ADS records as one parquet file per year
    (``year=<year>/data.parquet``).
  - TF-IDF vectors of the refereed papers, one folder per year.
  - The fitted TF-IDF vectorizer (a ``.joblib`` file).

Run
---

1. Clone the repository:

   .. code-block:: bash

      git clone https://github.com/deepthought-initiative/dti_reviewer.git
      cd dti_reviewer/dti_reviewer

2. Point the app at the data and set a secret key:

   .. code-block:: bash

      export SECRET_KEY=<a long random string>
      export ADS_UNIFIED_DIR=/path/to/ads/parquet
      export EMBEDDINGS_DIR=/path/to/embeddings
      export VECTORIZER_PATH=/path/to/tfidf_vectorizer.joblib

3. Start everything:

   .. code-block:: bash

      docker compose up --build

   On the first start, the ``metadata`` service builds a lookup database of
   paper records. The worker starts when the metadata build finishes.

4. Create the first user, as an admin:

   .. code-block:: bash

      docker compose exec backend conda run -n dti_reviewer flask create-user <name> --admin

5. Open http://localhost and log in.
