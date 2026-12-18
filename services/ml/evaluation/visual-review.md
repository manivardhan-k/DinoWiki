# Visual relevance review

The export does not include the original render benchmark. These example prompts support synthetic worksheet tests. A new evaluation requires its own view IDs, frozen corpus version and rubric digest.

## Judging an image

Inspect images in shuffled order with model scores hidden. Record the query ID, exact view ID, relevance (`yes`, `no` or `uncertain`), a short reason and reviewer. For a named taxon or asset type, require the specified taxon and role. For anatomy, the feature must be visibly distinguishable from the requested angle. A silhouette with the right style alone is insufficient. Exclude internal drafts in the ordinary search cohort. If auditing distractors, keep their labels separate and preserve the original role.

Queries about original color, skin texture or unsupported taxa have no visually established positive. Score these separately as unsupported. For similarity by example, exclude the query image and its entire model family, including the SUE audit alias. Compare parent and taxon coverage alongside view counts. Report Precision@5 only with all returned views judged and Recall@5 only when every eligible view has been judged. Flag empty positive sets and uncertainty explicitly.

| ID | Text query |
| --- | --- |
| V01 | A mounted skeleton of a three-horned dinosaur |
| V02 | Show me a fleshed-out Triceratops |
| V03 | A mounted Tyrannosaurus rex skeleton |
| V04 | The Smithsonian Hatcher composite |
| V05 | The Field Museum cast of SUE |
| V06 | A life illustration with a visible neck frill |
| V07 | I want a side view where I can trace a tail from hip to tip |
| V08 | In which view can I distinguish the two brow horns? |
| V09 | Looking at the skull straight on |
| V10 | A skeletal rib cage visible from the side |
| V11 | A view down onto a four-legged animal |
| V12 | A reconstruction in which the front and hind legs can be compared |
| V13 | What was the original skin color of T. rex? |
| V14 | A close-up of preserved scale texture |
| V15 | A feathered Velociraptor specimen |

| ID | Existing view | Relevance criterion after excluding its family |
| --- | --- | --- |
| V16 | `example-1--y-positive` | Same taxon, with a visible frill |
| V17 | `example-2--y-negative` | Same taxon, with the body visible in profile |
| V18 | `example-3--x-positive` | Another museum mount with a discernible rib cage |

Report the three public parent models and two taxa as the effective sample. Any repeated-camera result within a family belongs in a separate engineering smoke check. No final human relevance scores have been recorded.
