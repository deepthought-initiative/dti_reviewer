Contributing
============

Contributions of any size are welcome: bug reports, ideas, documentation and
code.

Reporting a problem
-------------------

Open an issue on `GitHub <https://github.com/deepthought-initiative/dti_reviewer/issues>`_
with the steps to reproduce the problem, the expected result and the actual
result.

Proposing a change
------------------

1. Fork the repository and create a branch for the change.
2. Make the change, and add a test when the change alters behavior.
3. Run the tests and the docs build, as described below.
4. Open a pull request with a short description of the change and the reason
   for the change.

Every pull request runs the tests and builds a preview of the documentation.

Running the tests
-----------------

Backend, with conda:

.. code-block:: bash

   cd dti_reviewer/backend
   conda env create -f environment.yml
   conda activate dti_reviewer
   python -m pytest tests

The backend tests use a small set of sample papers in ``tests/data`` and need
no Redis server or real paper data.

Frontend, with npm:

.. code-block:: bash

   cd dti_reviewer/frontend
   npm ci
   npm run build
   npx vitest --run

Building the documentation
--------------------------

.. code-block:: bash

   pip install -r docs/requirements.txt
   sphinx-build -W -b html docs docs/_build/html

Code style
----------

- Python follows PEP 8.
- Python functions and classes have docstrings in the numpydoc format, which
  appear in the :doc:`Python reference <autoapi/index>`.
