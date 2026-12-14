from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression


class IntentModel:

    def __init__(self):
        self.vectorizer = TfidfVectorizer(ngram_range=(1, 2))
        self.model = LogisticRegression(max_iter=300)

        X = [
            "remove this trait",
            "delete calm",
            "not quite me reject this",
            "drop anxious from my profile",
            "this doesn't fit me",
            "add creativity",
            "include more emotion",
            "also add quiet stillness",
            "add solitude as a theme",
            "change this label",
            "edit identity wording",
            "rename calm to stillness",
            "update this trait",
            "make the tone softer and more reflective",
            "it feels more nostalgic than melancholic",
            "refine my identity to capture warmth and memory",
            "this work actually reminds me of home and light",
        ]

        y = [
            "REJECT", "REJECT", "REJECT", "REJECT", "REJECT",
            "ADD", "ADD", "ADD", "ADD",
            "UPDATE", "UPDATE", "UPDATE", "UPDATE",
            "REFINE", "REFINE", "REFINE", "REFINE",
        ]

        X_vec = self.vectorizer.fit_transform(X)
        self.model.fit(X_vec, y)

    def predict(self, text: str, min_confidence: float = 0.42):
        if not text or not text.strip():
            return None
        vec = self.vectorizer.transform([text])
        if vec.nnz == 0:
            return None
        probs = self.model.predict_proba(vec)[0]
        best_idx = int(probs.argmax())
        if float(probs[best_idx]) < min_confidence:
            return None
        return str(self.model.classes_[best_idx])


intent_model = IntentModel()
