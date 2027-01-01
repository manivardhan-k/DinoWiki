"""Extract one relevant, attributed result from the local public research index."""
import re
from dataclasses import dataclass

from .answers import question_scope
from .retrieval import STOP, terms, words

# Each group is an alternative spelling of one concept, not permission to drop
# other constraints (e.g. the length of a claw is not a body length).
CONCEPTS = (
    "speed fast fastest run running ran sprint kmh mph quickly",
    "length long metre meter",
    "weight weigh weighed heavy mass tonne",
    "height tall high",
    "diet ate eat food eating fed prey feeding carnivore herbivore",
    "teeth tooth dental",
    "vision eyesight sight see visual eyes",
    "feather feathers plumage feathered",
    "extinction extinct killed impact asteroid die disappeared",
    "color colour colored coloured coloration pigmentation colorful colourful",
    "fossil specimen remains bone skeleton material",
    "discover discovered discovery found unearthed",
    "lived live inhabiting habitat",
    "hatch eggs egg nest nesting reproductive",
    "smell olfactory olfaction",
    "meaning mean means derived translates translation",
    "name named naming",
    "pronounce pronunciation pronounced",
    "hunt hunting hunted",
    "sleep slept sleeping",
    "sauropod sauropoda", "theropod theropoda", "ceratopsian ceratopsia",
    "swim swimming swam",
)
EXPANSIONS = {t: tuple(dict.fromkeys(terms(line))) for line in CONCEPTS for t in terms(line)}
FRAME = set(terms("please tell me about much many fact evidence research say know dinosaur dino "
                  "animal look like really there ever explain also describe could size estimated estimate "
                  "species kind type get give show information find according study learn scientists go went would possible cause caused"))
NAME_END = r"[a-z]{2,}(?:saurus|saur|raptor|mimus|ceratops|don|venator|suchus|nathus|nyx|docus|titan|lus|draco|ator)"
GENERAL = {"dinosaur", "dinosaurs", "dino", "dinos"}
GENERAL_TERMS = set(terms("""dinosaur fossil paleontology palaeontology prehistoric triassic jurassic cretaceous
    sauropod theropod ceratopsian ornithischian ornithopod tyrannosaur pterosaur carnivore herbivore coprolite
    extinction asteroid chicxulub theropoda sauropoda mesozoic amber fossilization fossilisation feather"""))
NOT_NAME = GENERAL | STOP | FRAME | set(EXPANSIONS) | GENERAL_TERMS | {
    "they", "them", "you", "where", "why", "how", "tell", "could", "early", "late", "which", "first",
    "last", "big", "any", "these", "some", "more", "really", "largest", "biggest", "most", "smallest",
}


def identify(query, subject, sources, pages):
    scope = question_scope(query, sources)
    named = scope.named_subjects
    if subject and (subject not in sources.taxa or (named and subject not in named)):
        return None
    if len(named) > 1:
        return None
    if named or subject:
        slug = subject or next(iter(named))
        name = sources.taxa[slug]["scientificName"].split()[0]
        return name, scope.without_subject, True

    lower = query.lower()
    for name in sorted(pages, key=len, reverse=True):
        if re.search(r"\b" + re.escape(name.lower()) + r"\b", lower):
            return name, lower.replace(name.lower(), ""), True
    # Unknown names still need a positive authority check before any excerpt is used.
    for match in re.finditer(r"\b(?=([a-z]{2,38}) ([a-z]{2,38})\b)", lower):
        genus, species = match.groups()
        if (re.fullmatch(NAME_END, genus) and re.search(r"(ensis|orum|icus|eri|ii|ae)$", species)
                or genus == "yi" and species == "qi"):
            full = genus + " " + species
            return full.capitalize(), lower.replace(full, ""), False
    candidates = re.findall(r"\b" + NAME_END + r"\b", lower)
    if not candidates and set(terms(query)) & GENERAL_TERMS:
        return "Dinosaur", lower, True
    candidates += re.findall(r"\b[A-Z][a-z]{3,37}\b", query)
    candidates += re.findall(r"\b(?:did|does|was|is|could|about|of|can|called|named)\s+([a-z]{3,38})\b", lower)
    if not set(words(query)) & GENERAL:
        candidates += words(lower)[:1]
    for token in candidates:
        if token.lower() in NOT_NAME or not 3 <= len(token) <= 38:
            continue
        if set(terms(token)) & (FRAME | set(EXPANSIONS)):
            continue
        return token.capitalize(), re.sub(r"\b" + token.lower() + r"\b", "", lower), False
    if set(words(query)) & GENERAL:
        return "Dinosaur", lower, True
    return None


@dataclass
class Focus:
    field: str | None
    concepts: list[tuple[str, ...]]
    keywords: tuple[str, ...]
    numeric: bool


def focus(text: str):
    normalized = " ".join(words(text))
    tokens = [t for t in dict.fromkeys(terms(text)) if t not in FRAME and t.isalpha() and len(t) <= 32]
    if {"fast", "speed", "quickly", "run", "running"}.intersection(tokens):
        tokens = [t for t in tokens if t not in {"top", "maximum", "move"}]
    field = None
    for kind, pattern in (
        ("Name meaning", r"mean(?:s|ing)?|translat\w*"), ("Pronunciation", r"pronoun\w*"),
        ("Named by", r"who (?:named|described)"), ("Diet", r"eat|ate|food|diet|fed|feeding"),
        ("Period", r"when (?:did|was)|period|era"), ("Found in", r"where|country|location"),
        ("Weight", r"weigh(?:t|ed)?|heavy|mass"), ("Length", r"long|length|big|size"),
        ("Group", r"what (?:type|kind)|group"), ("Classification", r"family|classification|classify"),
    ):
        if re.search(r"\b(?:" + pattern + r")\b", normalized):
            field = kind
            break
    allowed = {
        "Length": "length long body grow reach total big", "Weight": "weight mass weigh weighed heavy body",
        "Name meaning": "name mean meaning means translated translate", "Named by": "named described first",
        "Found in": "found live lived fossil location country discover discovered come",
        "Period": "era lived live period around alive", "Diet": "eat ate diet feed fed feeding food usually",
        "Group": "group belong", "Classification": "family classification classify belong",
        "Pronunciation": "pronounce pronunciation pronounced name you",
    }
    if field and not set(tokens).issubset(set(terms(allowed[field]))):
        field = None
    concepts = list(dict.fromkeys(EXPANSIONS.get(t, (t,)) for t in tokens))
    if not concepts and re.search(r"\b(what|tell|describe|about|information|who)\b", normalized):
        field = "Overview"
    if not field and len(concepts) == 1 and re.match(r"what (?:is|are) ", normalized):
        field = "Definition"
    numeric = bool(re.search(r"\b(?:many|fast|speed|weigh|heavy|length|long|tall|height|mass|weight|big)\b", normalized))
    keywords = tuple(dict.fromkeys([group[0] for group in concepts] + tokens))[:5]
    return Focus(field, concepts, keywords, numeric)


def retrieve(db, name, topic, query):
    if topic.field:
        direct = db.execute("""SELECT * FROM passages WHERE subject=? AND kind=?
                               ORDER BY rowid LIMIT 1""", (name, topic.field)).fetchone()
        if direct:
            return direct
        if topic.field == "Period":
            interval = db.execute("SELECT * FROM passages WHERE subject=? AND kind='First fossil interval' LIMIT 1",
                                  (name,)).fetchone()
            if interval:
                return interval
    if not topic.concepts or len(topic.concepts) > 8:
        return None
    # Only alphabetic tokens from the normalized query can enter the FTS syntax.
    match = " AND ".join("(" + " OR ".join('"' + word + '"' for word in group) + ")" for group in topic.concepts)
    rows = db.execute("""SELECT * FROM passages WHERE subject=? AND passages MATCH ?
                         AND kind IN ('Study','Excerpt','Overview') ORDER BY rank LIMIT 24""", (name, match))
    candidates = []
    for row in rows:
        body = row["body"]
        if topic.numeric and not re.search(r"\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b", body, re.I):
            continue
        if re.search(r"\b(?:fast|speed)\b", query, re.I) and not re.search(r"km/h|mph|m/s|kilomet[er]|miles per", body, re.I):
            continue
        if topic.field == "Definition" and name == "Dinosaur":
            if not any(word in row["source"].lower().split(" · ")[-1] for word in topic.concepts[0]):
                continue
            if not re.search(r"\b(?:is|are|was|were)\b", body[:140]):
                continue
        if topic.field in ("Length", "Weight"):
            unit = "m|ft|metres?|meters?|feet" if topic.field == "Length" else "kg|t|tonnes?|tons?|kilograms?"
            if not re.search(r"\d\s*(?:" + unit + r")\b", body) or re.search(
                    r"\b(?:skull|spine|neural|teeth|jaws?|vertebr\w*|femur|bone|claws?|tooth|humerus|neck|tail)\b", body, re.I):
                continue
            if name.lower() not in body.lower() and not re.search(r"\b(?:body|total|animal|individual)\b", body, re.I):
                continue
        if name != "Dinosaur" and re.search(r"^(?:In |Among )?(?:modern|living|other|extant) (?:animals|birds|species)", body, re.I):
            continue
        if re.search(r"\b(?:extinct|extinction|die|killed)\b", query, re.I) and re.search(
                r"\bwhen\b", query, re.I) and not re.search(r"\d+\s*(?:million|Ma)", body):
            continue
        if re.search(r"\bhow many\b", query, re.I) and re.search(r"\bteeth\b", query, re.I) and not re.search(
                r"\b\d+\s+(?:[a-z]+ ){0,3}(?:teeth|tooth)\b", body, re.I):
            continue
        if re.search(r"\b(?:run|sprint|fast|speed)\b", query, re.I) and not re.search(r"\bwalk", query, re.I):
            if re.search(r"\b(?:walking|walked)\b", body, re.I) and not re.search(r"\b(?:run|sprint|top speed)", body, re.I):
                continue
        if re.search(r"killed (?:the )?dinosaurs|why .*extinct|what caused .*extinction", query, re.I):
            if not re.search(r"asteroid|bolide|chicxulub|meteorite|volcanic", body, re.I):
                continue
        candidates.append(row)
    if not candidates:
        return None

    if topic.numeric:
        # For the same quantity, favor a synthesis over a single historical proposal.
        reviews = [row for row in candidates if re.search(r"\b(?:review|meta-analysis)\b", row["body"], re.I)]
        candidates = reviews or candidates
    if topic.field == "Definition":
        definitions = [row for row in candidates if re.search(r"\b(?:is|are)\b", row["body"][:120])
                       and any(term in row["body"][:35].lower() for term in topic.concepts[0])]
        candidates = definitions or candidates
    # Rank only passages that already matched every topic. MiniLM is optional
    # here too, so an unavailable local encoder doesn't prevent lexical lookup.
    try:
        from .embeddings import get_encoder
        encoder = get_encoder("minilm")
        semantic_query = name + " " + " ".join(group[0] for group in topic.concepts)
        scores = encoder.encode([r["body"] for r in candidates]) @ encoder.encode([semantic_query], query=True)[0]
    except (OSError, RuntimeError, ValueError, ImportError):
        scores = [0] * len(candidates)
    def rank(i):
        row = candidates[i]
        text = row["body"].lower()
        evidence = 0.1 if row["kind"] == "Study" else 0
        if "bulk of the evidence" in text:
            evidence += 0.1
        if row["source"].startswith("Wikipedia · ") and row["source"].split(" · ")[1].lower() in text[:35]:
            evidence += 0.08
        if "extinct" in text and re.search(r"impact|asteroid", text):
            evidence += 0.12
        if name == "Dinosaur" and "dinosaur" in text:
            evidence += 0.1
        return float(scores[i]) + evidence + 0.05 * (name.lower() in text)
    return candidates[max(range(len(candidates)), key=rank)]
