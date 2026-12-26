import { useEffect, useState } from 'react';
import { auth } from '../../api.js';
import { scrollToTop } from '../../utils/lenis.js';
import AddArtworkFlow from './AddArtworkFlow.jsx';
import FirstIdentityReveal from './FirstIdentityReveal.jsx';
import { FirstArtworkStep, IntentStep, PersonaStep, WelcomeStep } from './IntroSteps.jsx';
import { readProgress, saveProgress } from './progress.js';

/**
 * First-run flow:
 *   welcome → persona → intent (saved to backend) → first artwork intro (mandatory, no skip)
 *   → Artwork Upload → Guided Conversation → Artwork Reflection → First Identity Reveal.
 * Progress survives a refresh.
 */
const OnboardingFlow = ({ user, artworks, onUserChange, onArtworkCreated, onRefresh, onBack, onFinish, onLogout }) => {
  const [progress] = useState(() => readProgress(user.id));
  const [step, setStep] = useState(() => {
    const saved = progress?.step || 'welcome';
    if (!user.user_role && !['welcome', 'persona'].includes(saved)) return 'welcome';
    // Returning to onboarding after setting role without an artwork: send to intro/artwork
    if (user.user_role && !progress?.step && artworks.length === 0) return 'intro';
    return saved;
  });
  const [artworkId, setArtworkId] = useState(progress?.artworkId || null);
  const [createdArtwork, setCreatedArtwork] = useState(null);
  const [persona, setPersona] = useState(user.user_role || null);
  const [intents, setIntents] = useState(() => (
    Array.isArray(user.onboarding_intents) ? user.onboarding_intents : []
  ));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { saveProgress(user.id, { step, artworkId }); }, [user.id, step, artworkId]);
  useEffect(() => { scrollToTop({ immediate: true }); }, [step]);

  const markComplete = () => {
    if (user.onboarding_completed) return;
    auth.completeOnboarding()
      .then(() => onUserChange({ onboarding_completed: true }))
      .catch(() => {}); // never block the user on this flag
  };

  const finish = (page, targetArtworkId = null) => {
    markComplete();
    onFinish(page, targetArtworkId);
  };

  const savePersona = async () => {
    if (!persona || saving) return;
    setSaving(true);
    setError('');
    try {
      await auth.setRole(persona);
      onUserChange({ user_role: persona });
      setStep('intent');
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const saveIntents = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await auth.setIntents(intents);
      onUserChange({ onboarding_intents: intents });
      setStep('intro');
    } catch (err) {
      setError(err.message || 'Could not save your selections. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // First artwork upload is mandatory before accessing Home — no Skip item.
  const logoutItem = { id: 'logout', label: 'Log out', onSelect: onLogout };
  const menuItems = [logoutItem];

  switch (step) {
    case 'persona':
      return (
        <PersonaStep
          menuItems={menuItems}
          value={persona}
          onChange={setPersona}
          onBack={() => setStep('welcome')}
          onNext={savePersona}
          saving={saving}
          error={error}
        />
      );
    case 'intent':
      return (
        <IntentStep
          menuItems={menuItems}
          values={intents}
          onToggle={(id) => setIntents((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]))}
          onBack={() => setStep('persona')}
          onNext={saveIntents}
          saving={saving}
          error={error}
        />
      );
    case 'intro':
      return (
        <FirstArtworkStep
          menuItems={menuItems}
          onBack={() => setStep('intent')}
          onNext={() => setStep('artwork')}
        />
      );
    case 'artwork':
      return (
        <AddArtworkFlow
          first={artworks.length === 0}
          artworks={artworks}
          resumeId={artworkId}
          menuItems={menuItems}
          onBackFromStart={() => setStep('intro')}
          onCreated={(created) => {
            markComplete();
            setCreatedArtwork(created);
            setArtworkId(created.id);
            return onArtworkCreated(created);
          }}
          onRefresh={onRefresh}
          onDone={(doneId) => {
            if (doneId && (typeof doneId === 'string' || typeof doneId === 'number')) {
              setArtworkId(String(doneId));
            }
            onRefresh?.();
            setStep('reveal');
          }}
        />
      );
    case 'reveal':
      return (
        <FirstIdentityReveal
          user={user}
          artworks={artworks}
          artworkId={artworkId}
          fallbackArtwork={createdArtwork}
          onRefresh={onRefresh}
          onFinish={finish}
          onLogout={onLogout}
        />
      );
    default:
      return <WelcomeStep menuItems={menuItems} onBack={onBack} onNext={() => setStep('persona')} />;
  }
};

export default OnboardingFlow;
