// Reflection and traits for one artwork, with refine and regenerate.
import { useEffect, useState } from 'react';
import { identity, reflection as reflectionApi } from '../api.js';

export default function useArtworkReading(artwork) {
  const id = artwork?.id;
  const status = artwork?.status;
  const [state, setState] = useState({ reflection: null, traits: [], loading: true, error: '' });
  const [action, setAction] = useState(''); // '' | 'generate' | 'refine'

  const loadTraits = async () => {
    const result = await identity.getTemplate(id);
    setState((s) => ({ ...s, traits: result?.traits || [] }));
  };

  useEffect(() => {
    if (!id) return undefined;
    let cancelled = false;
    setState({ reflection: null, traits: [], loading: true, error: '' });
    Promise.all([
      reflectionApi.getByArtworkId(id),
      identity.getTemplate(id).catch(() => null),
    ])
      .then(([found, template]) => {
        if (!cancelled) setState({ reflection: found?.reflection || null, traits: template?.traits || [], loading: false, error: '' });
      })
      .catch((err) => {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: err.message || 'Could not load the reflection' }));
      });
    return () => { cancelled = true; };
    // Re-read when background processing finishes.
  }, [id, status]);

  const run = async (name, task, message) => {
    setAction(name);
    setState((s) => ({ ...s, error: '' }));
    try {
      const result = await task();
      if (!result?.reflection) throw new Error(message);
      setState((s) => ({ ...s, reflection: result.reflection }));
      await loadTraits().catch(() => {});
      return true;
    } catch (err) {
      setState((s) => ({ ...s, error: err.message || message }));
      return false;
    } finally {
      setAction('');
    }
  };

  const updateHeadline = async (headline) => {
    if (!id) throw new Error('Artwork not found');
    const result = await reflectionApi.updateHeadline(id, headline);
    if (!result?.reflection) throw new Error('Could not save headline');
    setState((s) => ({ ...s, reflection: result.reflection }));
    return result.reflection;
  };

  return {
    ...state,
    action,
    refreshTraits: loadTraits,
    generate: () => run('generate', () => reflectionApi.generateForArtwork(id), 'Reflection generation failed'),
    refine: (words) => run('refine', () => reflectionApi.refine(state.reflection.id, words), 'Refinement failed'),
    updateHeadline,
  };
}
