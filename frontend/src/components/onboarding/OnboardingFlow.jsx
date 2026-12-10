import { useEffect, useState } from 'react';
import { auth } from '../../api.js';
import AddArtworkFlow from './AddArtworkFlow.jsx';
import FirstIdentityReveal from './FirstIdentityReveal.jsx';
import { FirstArtworkStep, IntentStep, PersonaStep, WelcomeStep } from './IntroSteps.jsx';
import { readProgress, saveProgress } from './progress.js';

/**
 * First-run flow: welcome → persona → intent → first artwork (Step X of 4),
 * then the add-artwork flow (Step X of 3), ending with First Identity Reveal.
 * Progress survives a refresh.
 */
const OnboardingFlow = ({ user, artworks, onUserChange, onArtworkCreated, onRefresh, onBack, onFinish, onLogout }) => {
  const [progress] = useState(() => readProgress(user.id));
  const [step, setStep] = useState(() => {
    const saved = progress?.step || 'welcome';
    // Without a saved role nothing after the persona step is reachable.
    return !user.user_role && !['welcome', 'persona'].includes(saved) ? 'welcome' : saved;
  });
  const [artworkId, setArtworkId] = useState(progress?.artworkId || null);
  const [createdArtwork, setCreatedArtwork] = useState(null);
  const [persona, setPersona] = useState(user.user_role || null);
  // No backend for intent yet: kept in memory only (design/QUESTIONS.md).
  const [intents, setIntents] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { saveProgress(user.id, { step, artworkId }); }, [user.id, step, artworkId]);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  const markComplete = () => {
    if (user.onboarding_completed) return;
    auth.completeOnboarding()
      .then(() => onUserChange({ onboarding_completed: true }))
      .catch(() => {}); // never block the user on this flag
  };

  const finish = (page) => { markComplete(); onFinish(page); };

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

  const skipItem = { id: 'skip', label: 'Skip for now', onSelect: () => finish('dashboard') };
  const logoutItem = { id: 'logout', label: 'Log out', onSelect: onLogout };
  const menuItems = user.user_role ? [skipItem, logoutItem] : [logoutItem];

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
          onNext={() => setStep('intro')}
        />
      );
    case 'intro':
      return (
        <FirstArtworkStep
          menuItems={menuItems}
          onBack={() => setStep('intent')}
          onNext={() => { markComplete(); setStep('artwork'); }}
          onSkip={() => finish('dashboard')}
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
