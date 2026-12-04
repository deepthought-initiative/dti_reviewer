How matching works
==================

Components
----------

- **Frontend**: the React web app, served by nginx.
- **API**: the Flask web server, which handles logins, searches and exports.
  User accounts and saved searches are kept in SQLite.
- **Worker**: a Celery worker, which runs searches in the background.
- **Redis**: passes tasks to the worker and keeps query vectors for one hour.

Search steps
------------

1. **Vectorize.** The abstract becomes a TF-IDF vector: a weight for each
   word, where words rare across all papers weigh more.
2. **Score.** Every refereed paper in the chosen years is compared with the
   query by cosine similarity, from 0 (no shared words) to 1 (same words).
   Papers at 0.92 or above are treated as copies of the query and dropped.
3. **Keep the best papers.** The most similar papers across all years are
   kept, up to **Maximum matched papers**.
4. **Group authors.** Each author of a kept paper is matched to a person:
   by ORCID when the paper lists one, otherwise by name, ignoring case and
   spacing.
5. **Rank.** People are sorted by the average similarity of each person's
   matched papers, and the search options then filter the list.

Limits
------

- Matching by name can merge two people with the same name, or split one
  person who publishes under different spellings. ORCIDs avoid both.
- TF-IDF matches words, not meaning. Papers describing the same idea in
  different words score low.
