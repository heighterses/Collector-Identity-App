// Shared reads for the Home and Artwork screens. All use existing endpoints.
import { useEffect, useState } from 'react';
import { identity, reflection } from '../api.js';

/** Changes whenever the collection or any processing status changes. */
export const artworkKey = (artworks) => artworks.map((a) => `${a.id}:${a.status}`).join(',');

/** All reflections in one request, mapped by artwork id. */
export function useReflections(artworks) {
  const [state, setState] = useState({ list: [], byArtwork: {}, loading: true, failed: false });
  const key = artworkKey(artworks);

  useEffect(() => {
    let cancelled = false;
    reflection.getAll()
      .then((result) => {
        if (cancelled) return;
        const list = (result?.reflections || []).filter(Boolean);
        setState({ list, byArtwork: Object.fromEntries(list.map((r) => [r.artwork_id, r])), loading: false, failed: false });
      })
      .catch(() => { if (!cancelled) setState((s) => ({ ...s, loading: false, failed: true })); });
    return () => { cancelled = true; };
  }, [key]);

  return state;
}

/** Identity summary across the collection (traits, patterns, dynamics). */
export function useProfileData(artworks) {
  const [data, setData] = useState(null);
  const key = artworkKey(artworks);

  useEffect(() => {
    let cancelled = false;
    identity.getProfileData()
      .then((result) => { if (!cancelled) setData(result); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [key]);

  return data;
}

const typeOf = (t) => t.trait_type || t.type;

/** A chip trait the user has kept. */
export const isIncluded = (t) => t.is_confirmed !== false && (t.value === 'true' || t.value === '1.0' || t.value === '1');

export const chipTraits = (traits = []) => traits.filter((t) => typeOf(t) === 'chip');

/** Names of every chip trait the user has kept, across the collection. */
export const includedLabels = (identities = []) => new Set(
  identities.flatMap((i) => chipTraits(i.traits).filter(isIncluded).map((t) => t.label)),
);

/** The one-line identity statement, ignoring the model's "Unknown" filler. */
export const throughLine = (traits = []) => {
  const found = traits.find((t) => typeOf(t) === 'text' && t.label === 'Core Identity');
  const value = found?.value?.trim();
  return value && !['unknown', 'unavailable', 'none'].includes(value.toLowerCase()) ? value : null;
};

/** Model text split into paragraphs. */
export const paragraphs = (text = '') => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** URL-safe slug matching backend trait_state_service.slugify_trait. */
export const slugifyTrait = (label = '') =>
  String(label)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'trait';

export const statusOf = (art, hasReflection, loading) => {
  if (art.status === 'processing') return 'Reflecting…';
  if (loading) return '';
  return hasReflection ? 'Reflected' : 'Awaiting reflection';
};
