"""Validated catalog facts exported by the same code that renders the atlas."""

import json
import re
from dataclasses import dataclass

from .corpus import Sources, digest
from .reader_contracts import AgeBlock, AgeRow, CatalogBlock, CatalogFilters, CatalogRow
from .reader_query import RULES, age_operation, catalog_projection, catalog_text, normalize, same_edit, subject_token


class FactsUnavailable(ValueError):
    pass


def load_reader_facts(workspace, target, sources: Sources) -> dict:
    """Read one immutable export and validate it against the current atlas."""
    try:
        facts = json.loads(target.read_bytes())
        version = facts.pop("digest")
        encoded = json.dumps(facts, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        expected = json.loads((workspace / "data/taxa/reader-facts-version.json").read_bytes())
        if (facts["format"] != "reader-facts.v1" or digest(encoded) != version
                or facts["atlas"] != sources.version or expected != {"facts": version, "atlas": sources.version}):
            raise FactsUnavailable("Reader facts version does not match the atlas")

        inputs = facts["inputs"]
        root = workspace.resolve()
        paths = {root.joinpath(name).resolve(): sha for name, sha in inputs.items()}
        if (not sources.hashes.items() <= inputs.items() or
                any(not path.is_relative_to(root) or digest(path.read_bytes()) != sha for path, sha in paths.items())):
            raise FactsUnavailable("Reader facts sources changed")

        rows = {row["slug"]: row for row in facts["records"]}
        if (len(rows) != len(facts["records"]) or set(rows) != set(sources.taxa)
                or {slug for slug, row in rows.items() if row["archived"]} != sources.archived_slugs):
            raise FactsUnavailable("Reader facts membership does not match the atlas")
        for slug, row in rows.items():
            ids = [item["id"] for item in (*row["facts"], *row["sites"])]
            interval = (sources.dossiers.get(slug) or {}).get("temporalRange")
            bounds = [interval["minMa"], interval["maxMa"]] if interval else None
            if (row["scientificName"] != sources.taxa[slug]["scientificName"]
                    or row["interval"] != bounds
                    or len(ids) != len(set(ids)) or any(not source_id.startswith(slug + ":") for source_id in ids)):
                raise FactsUnavailable("Reader fact identity does not match the atlas")
    except (OSError, KeyError, TypeError, AttributeError, json.JSONDecodeError) as exc:
        raise FactsUnavailable("Reader facts export is unavailable or invalid") from exc
    return {**facts, "digest": version, "by_slug": rows}


DIET = (
    (r"mixed diets?|omnivor(?:es?|ous)", "mixed diet"),
    (r"meat (?:eaters?|eating)|carnivor(?:es?|ous)", "meat eater"),
    (r"plant (?:eaters?|eating)|herbivor(?:es?|ous)", "plant eater"),
    (r"predators?|predatory", "predator"),
)
PERIOD = re.compile(r"\b(?:(?:early|middle|late) )?(?:triassic|jurassic|cretaceous)\b")
LIST_START = re.compile(r"^(?:which|what|who|any|list|show|are there|were there|of the|how many)\b")
FRAMING = re.compile(
    r"\b(?:which|what|who|dinosaurs?|dinos?|species|ones|fossils?|remains?|sites?|locations?|there|"
    r"have|has|had|been|that|we|can|you|i|name|some|any|please|list|show|me|the|a|an|are|were|was|"
    r"is|did|do|does|found|discovered|known|find|live|lived|come|comes|came|both|with|in|from|for|during|"
    r"of|period|on|continent|possess(?:ed)?|carry|carries|carried|bear|bore|their|its|to|under|listed|atlas|"
    r"around|near|look up|ever)\b"
)
OPERATORS = re.compile(r"\b(?:never|only|exclusively|always|not|without|except|outside|before|after|neither|nor|either)\b")


@dataclass(frozen=True)
class CatalogQuery:
    operation: str
    filters: CatalogFilters
    subjects: tuple[str, ...]
    unique_subject: bool = False


def within(text, phrase):
    return f" {phrase} " in f" {text} "


def remove(text, phrase):
    return f" {text} ".replace(f" {phrase} ", " ").strip()


def place_name(facts, text):
    if text in facts["places"]:
        return facts["places"][text]
    if len(text) < 5:
        return None
    candidates = {place for term, place in facts["places"].items() if len(term) >= 5 and same_edit(text, term)}
    return next(iter(candidates)) if len(candidates) == 1 else None


def remove_names(text, facts, subjects):
    names = sorted({alias for slug in subjects for alias in facts["by_slug"][slug]["aliases"]},
                   key=lambda alias: (-len(alias), alias))
    rest = text
    for name in names:
        rest = remove(rest, name)
    if len(subjects) == 1 and rest == text and (token := subject_token(text)):
        if any(len(name) >= 5 and " " not in name and same_edit(token, name) for name in names):
            rest = remove(rest, token)
    return " ".join(rest.split())


def catalog_age(text, facts, subjects):
    operation = age_operation(remove_names(catalog_text(text), facts, subjects), len(subjects))
    if operation is None:
        return None
    pool = [r for r in facts["records"] if r["slug"] in subjects or (not subjects and not r["archived"])]
    if not pool or any(r["interval"] is None for r in pool):
        return None
    if operation == "oldest":
        oldest = max(record["interval"][1] for record in pool)
        pool = [record for record in pool if record["interval"][1] == oldest]
    return AgeBlock(operation=operation, rows=[
        AgeRow(slug=r["slug"], min_ma=r["interval"][0], max_ma=r["interval"][1]) for r in pool
    ])


def take_locations(text, facts):
    locations = []
    for term, canonical in sorted(facts["places"].items(), key=lambda entry: (-len(entry[0]), entry[0])):
        if within(text, term):
            locations.append(canonical)
            # Leave boundaries so fragments of two removed terms cannot form
            # a different place name.
            text = f" {text} ".replace(f" {term} ", " + ").strip()
    return text, list(dict.fromkeys(locations))


def has_named_site(sites, labels, kind):
    matching = [site for site in sites if all(label in site["labels"] for label in labels)]
    # A mine or quarry request needs a site with that documented label.
    return len(matching) == 1 and (kind not in {"mine", "quarry"} or within(normalize(matching[0]["place"]), kind))


def contextual_fact(text, record, facts):
    """Bind a visitor's place or time choices to a single named record."""
    sites = record["sites"]
    group = re.fullmatch(RULES["group_diet"], text)
    if group and record["group"] in facts["groups"].get(group[1], []):
        return CatalogFilters(fact="diet")
    if text.startswith(("which ", "what ")):
        residue, labels = take_locations(text, facts)
        if re.fullmatch(RULES["site_request"], residue) and len(labels) <= 1:
            return CatalogFilters(fact="place", locations=labels)
    followup = re.fullmatch(RULES["site_name_followup"], text)
    if followup or (text.startswith("where ") and " turn up" in text):
        residue, labels = take_locations(followup[1] if followup else text, facts)
        if (re.fullmatch(RULES["fossil_place_request"], residue) and len(labels) <= 1
                and (not followup or has_named_site(sites, labels, followup[2]))):
            return CatalogFilters(fact="place", locations=labels)
    if match := re.fullmatch(RULES["site_name_context"], text):
        label = facts["places"].get(match[1], match[1])
        if has_named_site(sites, [label], match[2]):
            return CatalogFilters(fact="place", locations=[label])
    if match := re.fullmatch(RULES["site_context"], text):
        label = match[1] or match[2]
        label = facts["places"].get(label, label)
        if any(label in site["labels"] for site in sites):
            return CatalogFilters(fact="place", locations=[label])
    if match := re.fullmatch(RULES["age_choice"], text):
        # A species age is not a date for an arbitrary occurrence.
        site = match[1]
        if site and (len(sites) != 1 or not any(
            label == site or (len(site) >= 5 and label.startswith(site + " ")) for label in sites[0]["labels"]
        )):
            return None
        if not record["disputedEpoch"] and any(within(normalize(record["period"]), p) for p in match.groups()[1:]):
            return CatalogFilters(fact="age")
    if match := re.fullmatch(RULES["age_dispute"], text):
        note = normalize(record["ageNote"] or "")
        if record["disputedEpoch"] and all(within(note, phase + " " + match[3]) for phase in match.groups()[:2]):
            return CatalogFilters(fact="age")
    return None


def catalog_request(text, facts, subjects) -> CatalogQuery | str | None:
    """Interpret a complete catalog predicate, or return an unresolved place."""
    text = catalog_text(text)
    if len(subjects) > 1:
        return None
    rest = remove_names(text, facts, subjects)
    if not subjects:
        if area := re.fullmatch(RULES["outside_sites"], rest):
            excluded, included = (facts["places"].get(term) for term in area.groups())
            if not included or not excluded or included == excluded:
                return None
            return CatalogQuery("list", CatalogFilters(locations=[included], exclude_locations=[excluded]), subjects)
        selection, projection, single = catalog_projection(rest)
        if projection:
            selected = catalog_request(selection, facts, ())
            if (isinstance(selected, CatalogQuery) and selected.operation == "list"
                    and (not single or not selected.filters.features)):
                return CatalogQuery("list", selected.filters.model_copy(update={"projection": projection}), (), single)
            # A missing selection must not turn into a diet lookup for the
            # entire collection.
            return selected if isinstance(selected, str) else None
    if rest.startswith("how many ") and not re.match(r"^how many (?:dinosaurs|dinos|species)\b", rest):
        return None
    if subjects:
        if filters := contextual_fact(rest, facts["by_slug"][subjects[0]], facts):
            return CatalogQuery("value", filters, subjects)
        if exclusion := re.fullmatch(r"(?:was|were|has|have) (?:(?:its|the) )?(?:fossils? )?(?:found|discovered) in (.+?) but (?:never|not) (?:found in |in )?(.+)", rest):
            first, second = (place_name(facts, x.removeprefix("the ")) for x in exclusion.groups())
            if first and second and first != second:
                return CatalogQuery("value", CatalogFilters(fact="place", locations=[first],
                                                            exclude_locations=[second], exclusion_test=True), subjects)
        direct = re.sub(r"\b(?:usually|normally|typically|generally|a|an|the|it|s)\b", " ", rest)
        direct = " ".join(direct.split())
        shortcuts = {
            "diet": r"what (?:(?:(?:kind|kinds|type|types|sort|sorts) of )?foods? )?(?:(?:did|does|would|do) (?:like to )?(?:eat|feed on|consume)|(?:was|were) (?:eating|feeding on))|what (?:was|is) (?:its |usual |typical |normal )?diet(?: of)?|diet",
            "age": r"when (?:did live|does live|was (?:alive|around))|how long ago (?:did live|was alive)|(?:what|which) (?:time |time period|period|era)(?: did live(?: in| during)?| was from)?|period",
            "group": r"(?:what|which) (?:type|kind|group)(?: of (?:dino|dinosaur))? (?:was|is|did belong to|does belong to)|how (?:was|is) classified|type|group",
        }
        for fact, pattern in shortcuts.items():
            if re.fullmatch(pattern, direct):
                return CatalogQuery("value", CatalogFilters(fact=fact), subjects)
    if OPERATORS.search(rest):
        return None
    residue, locations = take_locations(rest, facts)
    place_only = re.fullmatch(RULES["place_tail"], rest)
    if not locations and place_only and not re.search(r"\b(?:and|or|with|had|have|during)\b", place_only[1]):
        if corrected := place_name(facts, place_only[1]):
            operation = "count" if rest.startswith("how many ") else "list"
            return CatalogQuery(operation, CatalogFilters(locations=[corrected]), subjects)
        return "unresolved_place"

    if subjects and re.match(r"^(?:where(?:abouts)?|(?:which|what) (?:countries|country|sites?|locations?))\b", residue):
        if re.search(r"\b(?:live|lived|find|found|discover|discovered|yield(?:ed)?|recover(?:ed)?|from|fossils?)\b", residue):
            framing = re.sub(r"\b(?:whereabouts|where|exactly|researchers|scientists|people|countries|country|"
                             r"yield(?:ed)?|recover(?:ed)?|discover|it|they)\b", " ", residue)
            if not FRAMING.sub(" ", framing).replace("+", "").strip():
                return CatalogQuery("value", CatalogFilters(fact="place", locations=locations), subjects)

    period = PERIOD.search(residue)
    if period:
        residue = residue[:period.start()] + " " + residue[period.end():]
    diet = None
    groups = []
    for pattern, name in DIET:
        residue, hits = re.subn(rf"\b(?:{pattern})\b", " ", residue)
        if hits:
            diet = name
            break
    for word in sorted(facts["groups"], key=len, reverse=True):
        if within(residue, word):
            residue = remove(residue, word)
            groups = facts["groups"][word]
            break
    if subjects:
        if period or diet or groups or not locations or FRAMING.sub(" ", residue).replace("+", "").strip():
            return None
        return CatalogQuery("value", CatalogFilters(fact="place", locations=locations), subjects)
    feature_list = bool(re.search(r"\b(?:dinosaur|dinosaurs|dino|dinos|species|ones)\b", rest)
                        and re.search(r"\b(?:had|have|with|whose|has|bore|possessed|carried|walk\w*)\b", rest))
    where = bool(locations and (feature_list or groups) and re.search(r"^where\b", rest))
    if where:
        residue = re.sub(RULES["where_feature_prefix"], "", residue)
    location_first = bool(len(locations) == 1 and re.match(r"^(?:from|in) \+ (?:which|what)\b", residue))
    if not LIST_START.search(rest) and not where and not location_first and not (
        locations and not FRAMING.sub(" ", residue).replace("+", "").strip()
    ):
        return None
    if not (period or diet or groups or locations or feature_list):
        return None
    any_place = bool(re.search(r"\bor\b", residue))
    if any_place and (len(locations) < 2 or not re.fullmatch(r"[\s+]*(?:or[\s+]*)+", FRAMING.sub(" ", residue))):
        return None
    operation = "count" if re.match(r"^how many (?:dinosaurs?|dinos?|species)\b", rest) else "list"
    residue = re.sub(r"^\s*how many\b", " ", residue) if operation == "count" else residue
    features = [" ".join(FRAMING.sub(" ", part).replace("+", "").split())
                for part in re.split(r"\b(?:and|or)\b", residue)]
    features = [x for x in features if x]
    if features and (operation == "count" or len(features) > 6 or not re.search(
        r"\b(?:had|have|with|whose|has|bore|possessed|carried|walk\w*)\b", rest
    )):
        return None
    if not (features or locations or period or diet or groups):
        return None
    return CatalogQuery(operation, CatalogFilters(
        locations=locations, location_mode="any" if any_place else "all", period=period[0] if period else None,
        diet=diet, groups=groups, features=features,
    ), subjects)


def catalog_rows(request: CatalogQuery, facts):
    filters = request.filters
    for row in facts["records"]:
        slug = row["slug"]
        if (request.subjects and slug not in request.subjects) or (row["archived"] and slug not in request.subjects):
            continue
        if filters.groups and row["group"] not in filters.groups:
            continue
        if filters.period and not within(normalize(row["period"]), filters.period):
            continue
        found = {fact["topic"]: fact for fact in row["facts"]}
        if filters.diet == "predator" and "predator" not in found:
            continue
        if filters.diet and filters.diet != "predator" and filters.diet not in row["diet"]:
            continue
        sites = row["sites"]
        if filters.exclude_locations and not filters.exclusion_test:
            sites = [site for site in sites if not set(filters.exclude_locations).intersection(site["labels"])]
        topics = []
        if filters.fact and filters.fact != "place":
            topics.append(filters.fact)
            sites = []
        if filters.period:
            topics.append("age")
        if filters.diet:
            topics.append("predator" if filters.diet == "predator" else "diet")
        if filters.groups:
            topics.append("group")
        if filters.projection and filters.projection in found:
            topics.append(filters.projection)
        if any(topic not in found for topic in topics):
            continue
        present = {label for site in sites for label in site["labels"]}
        if filters.locations:
            tests = [name in present for name in filters.locations]
            if not (any(tests) if filters.location_mode == "any" else all(tests)):
                continue
        if filters.locations or filters.exclude_locations:
            wanted = filters.locations + (filters.exclude_locations if filters.exclusion_test else [])
            sites = [site for site in sites if set(site["labels"]).intersection(wanted)]
        yield CatalogRow(slug=slug, fact_ids=[found[t]["id"] for t in dict.fromkeys(topics)],
                         site_ids=[site["id"] for site in sites])


def make_catalog_block(request, rows):
    return CatalogBlock(operation=request.operation, filters=request.filters, rows=rows)
