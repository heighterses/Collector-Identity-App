import { useEffect, useRef, useState } from 'react';
import { chat } from '../../api.js';
import { normaliseImageUrl } from '../../utils/imageUrl.js';
import OnboardingShell from './OnboardingShell.jsx';
import { Button } from '../ui/index.js';

/**
 * Guided Conversation step between Artwork Upload and Artwork Reflection:
 *   Artwork Upload -> Guided Conversation -> Artwork Reflection -> Identity Profile
 *
 * Uses the user's onboarding intentions & persona (via backend /chat/guided-opener
 * and /chat/message) to shape OSCILL's questions without predetermining traits.
 */
const GuidedConversationStep = ({
  artwork,
  artworkId,
  localImage,
  menuItems = [],
  onContinue,
}) => {
  const [messages, setMessages] = useState([]);
  const [starterReplies, setStarterReplies] = useState([]);
  const [input, setInput] = useState('');
  const [loadingOpener, setLoadingOpener] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const feedEndRef = useRef(null);

  useEffect(() => {
    if (!artworkId) return undefined;
    let cancelled = false;
    setLoadingOpener(true);
    chat.getGuidedOpener(artworkId)
      .then((res) => {
        if (cancelled) return;
        const initial = (res?.messages || []).map((m) => ({
          role: m.role,
          content: m.content,
        }));
        if (initial.length) {
          setMessages(initial);
        } else if (res?.opening_message) {
          setMessages([{ role: 'assistant', content: res.opening_message }]);
        }
        setStarterReplies(res?.starter_replies || []);
      })
      .catch(() => {
        if (cancelled) return;
        setMessages([{
          role: 'assistant',
          content: 'Before I offer a reflection, what made you pause on this work — what stands out visually or emotionally when you look at it?',
        }]);
        setStarterReplies([
          'The atmosphere and stillness caught me',
          'The light, color, and contrast stand out',
          'It stirred a feeling I want to explore',
        ]);
      })
      .finally(() => {
        if (!cancelled) setLoadingOpener(false);
      });
    return () => { cancelled = true; };
  }, [artworkId]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const userTurns = messages.filter((m) => m.role === 'user').length;

  const sendReply = async (textOverride) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending) return;

    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    const nextMessages = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextMessages);
    setInput('');
    setStarterReplies([]);
    setError('');
    setSending(true);

    try {
      const res = await chat.sendMessage(trimmed, history, artworkId);
      if (res?.response) {
        setMessages((prev) => [...prev, { role: 'assistant', content: res.response }]);
      }
      if (res?.suggested_prompts?.length) {
        setStarterReplies(res.suggested_prompts.slice(0, 3));
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Thank you for sharing that. Whenever you are ready, I can weave your words into a reflection on this artwork.',
        },
      ]);
      setError('');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendReply();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendReply();
    }
  };

  const finishConversation = () => {
    const transcript = messages
      .map((m) => `${m.role === 'user' ? 'User' : 'OSCILL'}: ${m.content}`)
      .join('\n');
    onContinue(userTurns > 0 ? transcript : null);
  };

  const image = localImage || normaliseImageUrl(artwork?.image_url);

  return (
    <OnboardingShell step={3} total={4} menuItems={menuItems} className="ob-media">
      <div className="ob-frame">
        {image
          ? <img src={image} alt={artwork?.title || 'Your artwork'} />
          : <span className="ob-frame-empty">{artwork?.title || 'Your artwork'}</span>}
      </div>

      <div className="ob-guided">
        <div className="ob-guided-head">
          <p className="ob-kicker">Guided conversation</p>
          <h1 className="ob-form-title">Look closely together.</h1>
          <p className="ob-guided-sub">
            Share a quick thought or two before OSCILL writes your reflection. Your own words shape what comes next.
          </p>
        </div>

        <div className="ob-guided-feed" data-lenis-prevent aria-live="polite">
          {loadingOpener ? (
            <p className="ob-note">Preparing a question…</p>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`chat-msg ${m.role === 'user' ? 'chat-msg--user' : 'chat-msg--oscill'} ob-guided-msg`}
              >
                <span className="chat-msg-who">{m.role === 'user' ? 'You' : 'OSCILL'}</span>
                <div className="chat-msg-body">{m.content}</div>
              </div>
            ))
          )}
          {sending && (
            <div className="chat-msg chat-msg--oscill ob-guided-msg">
              <span className="chat-msg-who">OSCILL</span>
              <div className="chat-msg-body">
                <span className="chat-dots" aria-label="OSCILL is responding"><span /><span /><span /></span>
              </div>
            </div>
          )}
          <div ref={feedEndRef} />
        </div>

        {!sending && starterReplies.length > 0 && (
          <div className="ob-guided-chips">
            {starterReplies.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="os-chip"
                onClick={() => sendReply(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        <form className="ob-guided-composer" onSubmit={handleSubmit}>
          <div className="chat-composer">
            <textarea
              className="chat-input"
              data-lenis-prevent
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Share what stands out to you…"
              disabled={sending || loadingOpener}
              aria-label="Reply to OSCILL"
            />
            <Button type="submit" size="sm" disabled={sending || !input.trim()}>
              Send
            </Button>
          </div>
        </form>

        {error && <p className="ob-error" role="alert">{error}</p>}

        <div className="ob-form-actions ob-guided-actions">
          {userTurns === 0 ? (
            <Button variant="text" className="ob-quiet" onClick={finishConversation} disabled={sending}>
              Go straight to reflection
            </Button>
          ) : (
            <span className="ob-guided-ready">Ready whenever you want to see your reflection.</span>
          )}
          <Button onClick={finishConversation} disabled={sending || loadingOpener}>
            {userTurns > 0 ? 'Generate my reflection →' : 'Generate reflection'}
          </Button>
        </div>
      </div>
    </OnboardingShell>
  );
};

export default GuidedConversationStep;
