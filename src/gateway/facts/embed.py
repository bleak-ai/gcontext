# /// script
# requires-python = ">=3.11"
# dependencies = ["fastembed>=0.4", "numpy"]
# ///
"""The embeddings of fact-embeddings: a small local model on the CPU, with no Claude call.

With --serve, it stays open for a whole run and answers one request on each line, so the model loads one time.

Input on stdin, JSON: {"cache": "<folder>", "facts": [{"id": "...", "text": "..."}], "queries": ["...", ...]}.
Output on stdout, JSON: {"scores": [[<similarity of each fact to query 1>], ...], "embedded": <facts embedded now>}.
A fact whose text is already in the cache is not embedded again. The cache file is keyed by the text, so a changed fact
gets a new vector. With no queries, it only fills the cache (the build).
"""
import hashlib
import json
import os
import sys
from pathlib import Path

import numpy as np
from fastembed import TextEmbedding

MODEL = "BAAI/bge-small-en-v1.5"


def key(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def answer(request: dict, model: TextEmbedding, cache: dict) -> dict:
    folder = Path(request["cache"])
    folder.mkdir(parents=True, exist_ok=True)
    store = folder / "vectors.npz"
    signature = (str(store), store.stat().st_mtime_ns, store.stat().st_size) if store.exists() else (str(store),)
    if cache.get("signature") != signature:
        cache["vectors"] = dict(np.load(store)) if store.exists() else {}
    vectors = cache["vectors"]

    facts = request["facts"]
    # Sorted by length in batches of 32: a batch pads its texts to its longest one, so similar lengths waste less work.
    # On the Mac this gave 249 facts/s, not 156, with the same vectors (2026-11-15).
    missing = sorted(dict.fromkeys(fact["text"] for fact in facts if key(fact["text"]) not in vectors), key=len)
    for text, vector in zip(missing, model.embed(missing, batch_size=32)):
        vectors[key(text)] = vector
    matrix = np.array([vectors[key(fact["text"])] for fact in facts]) if facts else np.zeros((0, 384))
    if matrix.shape != (len(facts), 384) or not np.isfinite(matrix).all():
        raise ValueError("The fact vector cache is invalid. Preserve it for inspection before retrying.")
    if missing and request.get("save", True):
        temporary = store.with_name(f"vectors.{os.getpid()}.next.npz")
        np.savez(temporary, **vectors)
        temporary.replace(store)
    cache["signature"] = (str(store), store.stat().st_mtime_ns, store.stat().st_size) if store.exists() else (str(store),)
    scores = []
    for query in model.query_embed(request.get("queries", [])):
        # The vectors of this model are normalized, so the dot product is the cosine similarity.
        scores.append([round(float(score), 4) for score in matrix @ query])
    return {"scores": scores, "embedded": len(missing)}


def main() -> None:
    # GCONTEXT_EMBED_THREADS: the number of threads of the model (a bench on a laptop sets 2). With none, fastembed decides.
    threads = os.environ.get("GCONTEXT_EMBED_THREADS")
    model = TextEmbedding(MODEL, threads=int(threads)) if threads else TextEmbedding(MODEL)
    vectors: dict = {}
    if "--serve" in sys.argv:
        # One process for a whole run: one request on each line of stdin, one answer on each line of stdout.
        # The model and the vectors load one time.
        for line in sys.stdin:
            print(json.dumps(answer(json.loads(line), model, vectors)), flush=True)
    else:
        json.dump(answer(json.load(sys.stdin), model, vectors), sys.stdout)


main()
