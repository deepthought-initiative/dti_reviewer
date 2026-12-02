DTI Reviewer
============

DTI Reviewer is an open source tool for finding experts in astronomy and
physics for tasks such as peer review and collaboration. As the research
community grows, finding qualified reviewers becomes harder.

DTI Reviewer searches a local collection of publication records from SciX
(formerly the NASA Astrophysics Data System), with precomputed TF-IDF vectors
for refereed papers published from 2004 through 2024. DTI Reviewer compares
the search text with each paper, then groups the matching papers by author to
suggest reviewers, ranked and ready to export.

.. toctree::
   :maxdepth: 1

   getting_started
   usage
   architecture
   deployment
   api
   contributing
   Python reference <autoapi/index>
