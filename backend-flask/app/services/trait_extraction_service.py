# app/services/trait_extraction_service.py

import logging
from sklearn.metrics.pairwise import cosine_similarity

logger = logging.getLogger(__name__)

# Art-reflective anchor descriptions preserving existing dimension keys for
# full continuity across saved identity timelines and sliders.
TRAIT_BANK = {
    "calm": "peaceful quiet stillness serenity soft light contemplative balance gentle space",
    "anxious": "restless tension unease fracture shadow turmoil urgency dramatic weight",
    "creative": "imaginative expressive original bold gesture playful texture inventive form",
    "analytical": "structured architectural geometry order precision symmetry restrained composition",
    "emotional": "deep feeling intimacy warmth nostalgia vulnerability tenderness poetic resonance",
}


class TraitExtractionService:

    def __init__(self):
        # Cache anchor embeddings keyed by embedding_service instance id so they
        # are computed once instead of on every reflection.
        self._anchor_cache = {}

    def _get_anchor_embeddings(self, embedding_service):
        cache_key = id(embedding_service)
        cached = self._anchor_cache.get(cache_key)
        if cached is not None:
            return cached

        embs = {}
        for label, text in TRAIT_BANK.items():
            emb = embedding_service.embed(text)
            if emb:
                embs[label] = emb
        if embs:
            self._anchor_cache[cache_key] = embs
        return embs

    @staticmethod
    def _calibrate_to_ten(raw_sim: float) -> float:
        """
        Map typical MiniLM cosine similarities (~0.05..0.60 for prose vs short
        anchor phrases) onto the 0.0-10.0 slider scale used by the UI.
        """
        scaled = ((float(raw_sim) - 0.05) / 0.55) * 10.0
        return round(max(0.0, min(10.0, scaled)), 2)

    def extract_traits(self, reflection_embedding, embedding_service):
        if not reflection_embedding:
            return []

        traits = []
        try:
            anchors = self._get_anchor_embeddings(embedding_service)
            if not anchors:
                return []

            for label, anchor_emb in anchors.items():
                sim = float(cosine_similarity([reflection_embedding], [anchor_emb])[0][0])
                traits.append((label, self._calibrate_to_ten(sim)))

            traits.sort(key=lambda x: x[1], reverse=True)
            TOP_K = 3
            return traits[:TOP_K]

        except Exception as e:
            logger.warning("Trait extraction error: %s", str(e))
            return []


trait_extraction_service = TraitExtractionService()
