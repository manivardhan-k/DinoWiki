# How “Did horns prove combat?” travels through the atlas

The browser keeps its immediate species-name results. When a reader asks for evidence, BM25 ranks local records by matching words. The encoder maps the question and each indexed record into the same vector space. A higher cosine similarity means that two texts point in a similar direction in that space. It has no scientific confidence interpretation.

Reciprocal rank fusion gives a record a contribution of `1 / (60 + rank)` for each list it appears in and adds those contributions. On this question, MiniLM alone placed the reviewed horn-use claim first. The fused list put it second. This shows why a retrieval comparison needs actual ranks for each method. [Original rank-fusion paper](https://cormack.uwaterloo.ca/cormacksigir09-rrf.pdf)

The answer step asks a separate question about support. In the initial MiniLM run the passage was retrieved, but the evidence gate abstained. For successful requests it quotes the source, retains its competing interpretation and links its canonical claim anchor. The evidence validator checks each quote and ID. A human still needs to judge whether the cited text addresses the reader’s question.
