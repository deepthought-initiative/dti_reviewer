import math


MAX_PAPERS = 10000


def validate_options(options):
    if not isinstance(options, dict):
        raise ValueError("Search options must be an object")
    expected = {
        "min_similarity", "max_papers", "min_papers", "orcid",
        "affiliation_mode", "affiliation_text",
    }
    if set(options) != expected:
        raise ValueError("Provide all search options")
    similarity = options["min_similarity"]
    if (type(similarity) not in (int, float) or not math.isfinite(similarity)
            or not 0 <= similarity < 0.92):
        raise ValueError("Minimum similarity must be between 0 and 0.919")
    for field in ("max_papers", "min_papers"):
        value = options[field]
        if type(value) is not int or not 1 <= value <= MAX_PAPERS:
            raise ValueError(f"{field} must be a whole number from 1 to {MAX_PAPERS}")
    if options["min_papers"] > options["max_papers"]:
        raise ValueError("Minimum papers per reviewer cannot exceed the paper limit")
    if options["orcid"] not in ("any", "present", "missing"):
        raise ValueError("Choose a valid ORCID filter")
    if options["affiliation_mode"] not in ("any", "contains", "excludes", "present", "missing"):
        raise ValueError("Choose a valid affiliation filter")
    text = options["affiliation_text"]
    if not isinstance(text, str) or len(text) > 300:
        raise ValueError("Affiliation text must be at most 300 characters")
    if options["affiliation_mode"] in ("contains", "excludes") and not text.strip():
        raise ValueError("Enter affiliation text")
    return {**options, "affiliation_text": text.strip()}


def filter_reviewers(authors, options):
    keep = authors["n_papers"].ge(options["min_papers"])
    if options["orcid"] != "any":
        present = authors["orcid"].ne("")
        keep &= present if options["orcid"] == "present" else ~present
    affiliation = authors["affiliation"].str.strip()
    mode = options["affiliation_mode"]
    if mode in ("present", "missing"):
        present = affiliation.ne("")
        keep &= present if mode == "present" else ~present
    elif mode in ("contains", "excludes"):
        matches = affiliation.str.casefold().str.contains(
            options["affiliation_text"].casefold(), regex=False,
        )
        keep &= matches if mode == "contains" else ~matches
    return authors.loc[keep]
