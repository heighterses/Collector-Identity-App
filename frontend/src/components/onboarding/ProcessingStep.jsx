import { useEffect, useRef, useState } from 'react';
import { reflection } from '../../api.js';
import { normaliseImageUrl } from '../../utils/imageUrl.js';
import OnboardingShell from './OnboardingShell.jsx';
import { Button, OscillLoader } from '../ui/index.js';

// The API reports only "processing" or "completed", so the stages are timed.
const STAGES = ['Looking closer…', 'Noticing patterns…', 'Preparing your reflection…'];
const STAGE_AT_MS = [0, 6000, 20000];
const POSITION = ['Previous', 'Current', 'Next'];

const ProcessingStep = ({
  artwork,
  artworkId,
  localImage,
  menuItems,
  onRefresh,
  onDone,
  step = 4,
  total = 4,
  triggerGenerate = false,
  conversationTranscript = null,
}) => {
  const [stage, setStage] = useState(0);
  const [failed, setFailed] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  const mountedRef = useRef(true);
  const triggeredRef = useRef(false);
  const completedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const finishOnce = () => {
    if (completedRef.current || !mountedRef.current) return;
    completedRef.current = true;
    refresh.current?.();
    done.current(artworkId);
  };

  useEffect(() => {
    const timers = STAGE_AT_MS.slice(1).map((ms, i) => setTimeout(() => setStage(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, []);

  // When arriving from the Guided Conversation step (defer_reflection=true),
  // trigger reflection + identity generation directly using the artwork + transcript.
  // Uses mountedRef (rather than a per-effect cancelled flag) so React 18 StrictMode's
  // synthetic mount->cleanup->remount never discards the in-flight response while
  // triggeredRef prevents duplicate POST requests.
  useEffect(() => {
    if (!triggerGenerate || !artworkId || triggeredRef.current) return undefined;
    triggeredRef.current = true;
    reflection.generateForArtwork(artworkId, conversationTranscript)
      .then((result) => {
        if (!mountedRef.current) return;
        if (result?.reflection) {
          finishOnce();
        } else {
          setFailed(true);
        }
      })
      .catch(async () => {
        if (!mountedRef.current || completedRef.current) return;
        // If the connection timed out after the backend already saved the reflection,
        // still advance cleanly instead of showing a false error.
        try {
          const existing = await reflection.getByArtworkId(artworkId);
          if (mountedRef.current && existing?.reflection) {
            finishOnce();
            return;
          }
        } catch {
          // fall through to failed state
        }
        if (mountedRef.current && !completedRef.current) setFailed(true);
      });
    return undefined;
  }, [triggerGenerate, artworkId, conversationTranscript]);

  // Legacy background-polling path (when resuming an already-processing artwork)
  useEffect(() => {
    if (triggerGenerate || artwork) return undefined;
    const interval = setInterval(() => refresh.current?.(), 4000);
    return () => clearInterval(interval);
  }, [triggerGenerate, artwork]);

  const finished = !triggerGenerate && artwork && artwork.status !== 'processing';

  useEffect(() => {
    if (!finished) return undefined;
    let cancelled = false;
    reflection.getByArtworkId(artworkId)
      .then((result) => {
        if (cancelled || !mountedRef.current) return;
        if (result?.reflection) finishOnce();
        else setFailed(true);
      })
      .catch(() => { if (!cancelled && mountedRef.current) finishOnce(); });
    return () => { cancelled = true; };
  }, [finished, artworkId]);

  const image = localImage || normaliseImageUrl(artwork?.image_url);
  const rows = [stage - 1, stage, stage + 1];

  return (
    <OnboardingShell step={step} total={total} onBack={finishOnce} menuItems={menuItems} className="ob-media">
      <div className="ob-frame">
        {image
          ? <img src={image} alt={artwork?.title || 'Your artwork'} />
          : <span className="ob-frame-empty">{artwork?.artwork_type === 'text' ? 'Text artwork' : artwork?.title || 'Your artwork'}</span>}
      </div>
      <div className="ob-processing">
        <div className="ob-processing-head">
          <div>
            <p className="ob-kicker">A moment of attention</p>
            <h1 className="ob-form-title">{failed ? 'The reflection did not arrive.' : 'OSCILL is looking with you.'}</h1>
          </div>
          {!failed && <OscillLoader size="sm" className="ob-loader" label={null} />}
        </div>

        {failed ? (
          <>
            <p className="ob-considering">Your artwork is saved. You can ask for its reflection again from your library.</p>
            <div className="ob-form-actions">
              <Button onClick={finishOnce}>Continue to artwork</Button>
            </div>
          </>
        ) : (
          <>
            <ol className="ob-stages" aria-live="polite">
              {rows.map((i, row) => (
                <li key={row} className={row === 1 ? 'ob-stage ob-stage--current' : 'ob-stage'} aria-hidden={STAGES[i] ? undefined : true}>
                  {STAGES[i] && (
                    <>
                      <span className="ob-stage-mark" aria-hidden="true" />
                      <span className="ob-stage-text">{STAGES[i]}</span>
                      <span className="ob-stage-state">{POSITION[row]}</span>
                    </>
                  )}
                </li>
              ))}
            </ol>
            <div className="ob-promise">
              <p className="ob-considering">
                OSCILL is considering visual qualities, atmosphere, emotion{conversationTranscript ? ', and what you just shared' : artwork?.description ? ', and your note' : ''}.
              </p>
              <p className="ob-proposal">What follows is only a proposal. You will be able to agree, reject, or refine it.</p>
              <Button variant="text" className="ob-quiet" onClick={finishOnce}>
                Continue while this finishes
              </Button>
            </div>
          </>
        )}
      </div>
    </OnboardingShell>
  );
};

export default ProcessingStep;
