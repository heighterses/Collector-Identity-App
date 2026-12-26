import { useState, useEffect, useRef } from 'react';
import { chat, reflection as reflectionApi } from '../api.js';
import { ArtworkImage, Button, Logo } from '../components/ui/index.js';
import { formatDate } from '../utils/dateUtils.js';
import AddArtworkPage from './AddArtworkPage.jsx';

const HISTORY_PAGE_SIZE = 50;

const GENERAL_PROMPTS = [
  'What patterns are emerging?',
  'Help me reflect on my practice',
  'What should I explore next?',
];

const ARTWORK_PROMPTS = [
  'What stands out in this work?',
  'How does this connect to my other works?',
  'Why might I keep returning to this?',
];

const SearchIcon = () => (
  <svg className="chat-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4.35-4.35" />
  </svg>
);

const CloseIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

const TypingDots = () => (
  <span className="chat-dots" aria-label="OSCILL is responding">
    <span /><span /><span />
  </span>
);

const MessageCard = ({ role, text, isTyping }) => (
  <div className={`chat-msg ${role === 'user' ? 'chat-msg--user' : 'chat-msg--oscill'}`}>
    <span className="chat-msg-who">{role === 'user' ? 'You' : 'OSCILL'}</span>
    <div className="chat-msg-body">{isTyping ? <TypingDots /> : text}</div>
  </div>
);

const UploadStep = ({ onArtworkCreated, onCancel }) => (
  <div className="chat-upload-card">
    <button type="button" className="chat-upload-close" onClick={onCancel} aria-label="Close upload">×</button>
    <AddArtworkPage onArtworkCreated={onArtworkCreated} />
  </div>
);

const ReflectionCard = ({ artwork, reflectionData, onReview }) => (
  <div className="chat-reflection-card">
    <div className="chat-reflection-head">
      <p className="pg-kicker">Reflection · {artwork.title || 'Untitled'}</p>
      <Button variant="text" onClick={onReview}>Review artwork →</Button>
    </div>
    <p className="chat-reflection-body">{reflectionData.content}</p>
  </div>
);

export default function ChatPage({
  artworks = [],
  currentUser,
  onArtworkCreated,
  onNavigate,
  initialArtworkId = null,
  initialPrompt = null,
}) {
  const initialId = initialPrompt ? null : (initialArtworkId || artworks[0]?.id || null);
  const [tab, setTab] = useState(initialId ? 'artwork' : 'general');
  const [activeArtworkId, setActiveArtworkId] = useState(initialId);
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isPhone, setIsPhone] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  ));
  const [search, setSearch] = useState('');

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState(initialPrompt || '');
  const [loading, setLoading] = useState(false);
  const [suggestedPrompts, setSuggestedPrompts] = useState([]);
  const [hasIdentity, setHasIdentity] = useState(true);
  const [pendingArtworkId, setPendingArtworkId] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(!initialPrompt);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);
  const [conversations, setConversations] = useState([]);

  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const historyLoadedRef = useRef(false);
  const userSelectedRef = useRef(false);

  const hasOpenUploadStep = messages.some((m) => m.role === 'upload-step');
  const activeArtwork = artworks.find((a) => a.id === activeArtworkId) || null;
  const generalThreads = conversations
    .filter((c) => c.is_identity || c.artwork_id === null)
    .filter((c) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return [c.title, c.preview].join(' ').toLowerCase().includes(q);
    });
  const activeGeneralThread = generalThreads.find(
    (c) => (c.thread_id || c.id) === activeThreadId,
  ) || null;
  const convByArtwork = Object.fromEntries(
    conversations.filter((c) => c.artwork_id).map((c) => [c.artwork_id, c]),
  );

  // Merge archive artworks with chat previews, newest conversation activity first.
  const artworkThreads = [...artworks]
    .sort((a, b) => {
      const ca = convByArtwork[a.id]?.last_message_at || '';
      const cb = convByArtwork[b.id]?.last_message_at || '';
      if (ca && cb) return cb.localeCompare(ca);
      if (ca || cb) return ca ? -1 : 1;
      return new Date(b.created_at) - new Date(a.created_at);
    })
    .filter((art) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const preview = convByArtwork[art.id]?.preview || '';
      return [art.title, art.description, preview].join(' ').toLowerCase().includes(q);
    });

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e) => setIsPhone(e.matches);
    setIsPhone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    const wide = window.matchMedia('(min-width: 901px)');
    const onWide = (e) => {
      if (e.matches) setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (userSelectedRef.current) return;
    if (!activeArtworkId && artworks.length > 0 && tab === 'artwork') {
      setActiveArtworkId(artworks[0].id);
    }
  }, [artworks, activeArtworkId, tab]);

  const loadConversations = async () => {
    try {
      const res = await chat.getConversations();
      setConversations(res?.conversations || []);
    } catch {
      /* keep current list */
    }
  };

  const loadThread = async (artworkId, threadId = null) => {
    setHistoryLoading(true);
    setHasMoreHistory(false);
    try {
      const res = await chat.getHistory(artworkId, {
        limit: HISTORY_PAGE_SIZE,
        threadId,
      });
      const persisted = (res?.messages || []).map((m) => ({
        role: m.role,
        text: m.content,
        created_at: m.created_at,
      }));
      setMessages(persisted);
      setHasMoreHistory(!!res?.has_more);
      if (!artworkId && res?.thread_id) {
        setActiveThreadId(res.thread_id);
      }
    } catch {
      setMessages([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const switchThread = async (artworkId, nextTab = null, threadId = null) => {
    const target = artworkId ?? null;
    if (nextTab) setTab(nextTab);
    else setTab(target ? 'artwork' : 'general');
    setDrawerOpen(false);
    userSelectedRef.current = true;
    if (target) {
      if (target === (activeArtworkId ?? null)) return;
      setActiveArtworkId(target);
      setActiveThreadId(null);
      setSuggestedPrompts([]);
      await loadThread(target, null);
      return;
    }
    const targetThread = threadId ?? null;
    if (activeArtworkId === null && targetThread && targetThread === activeThreadId) return;
    setActiveArtworkId(null);
    setActiveThreadId(targetThread);
    setSuggestedPrompts([]);
    await loadThread(null, targetThread);
  };

  // "+ New" opens a clean blank general conversation ("No conversation" frame);
  // sending the first message automatically creates and saves a new thread.
  const handleNewGeneral = () => {
    setTab('general');
    setDrawerOpen(false);
    userSelectedRef.current = true;
    setActiveArtworkId(null);
    setActiveThreadId(null);
    setMessages([]);
    setSuggestedPrompts([]);
    setHasMoreHistory(false);
    setHistoryLoading(false);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const handleDeleteGeneralThread = async (e, tid) => {
    e.stopPropagation();
    try {
      await chat.deleteThread(tid);
      setConversations((prev) => prev.filter((c) => (c.thread_id || c.id) !== tid));
      if (activeArtworkId === null && activeThreadId === tid) {
        handleNewGeneral();
      }
    } catch {
      /* keep current state */
    }
  };

  useEffect(() => {
    if (historyLoadedRef.current) return;
    historyLoadedRef.current = true;
    chat.getContext().then((d) => setHasIdentity(!!d?.has_identity)).catch(() => {});
    loadConversations();
    if (initialPrompt) {
      setHistoryLoading(false);
      setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      loadThread(initialId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadEarlierMessages = async () => {
    if (loadingMoreHistory || !hasMoreHistory) return;
    const oldest = messages.find((m) => m.created_at);
    if (!oldest) return;
    setLoadingMoreHistory(true);
    try {
      const res = await chat.getHistory(activeArtworkId, {
        limit: HISTORY_PAGE_SIZE,
        before: oldest.created_at,
        threadId: activeArtworkId ? null : activeThreadId,
      });
      const older = (res?.messages || []).map((m) => ({
        role: m.role,
        text: m.content,
        created_at: m.created_at,
      }));
      setMessages((prev) => [...older, ...prev]);
      setHasMoreHistory(!!res?.has_more);
    } catch {
      /* allow retry */
    } finally {
      setLoadingMoreHistory(false);
    }
  };

  useEffect(() => {
    if (messages.length > 0 || loading) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading]);

  const sendMessage = async (text, { display, artworkIdOverride, artworkId: overrideArtworkId } = {}) => {
    const trimmed = (text ?? input).trim();
    if (!trimmed || loading) return;

    const explicitArtworkId = artworkIdOverride !== undefined ? artworkIdOverride : overrideArtworkId;
    const targetArtworkId = explicitArtworkId !== undefined ? explicitArtworkId : activeArtworkId;
    const targetThreadId = targetArtworkId ? null : activeThreadId;
    const userMsg = { role: 'user', text: trimmed, ...(display ? { display } : {}) };
    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!display) setInput('');
    setSuggestedPrompts([]);
    setLoading(true);

    try {
      const res = await chat.sendMessage(trimmed, history, targetArtworkId, targetThreadId);
      setMessages((prev) => [...prev, { role: 'assistant', text: res.response }]);
      if (!targetArtworkId && res.thread_id) {
        setActiveThreadId(res.thread_id);
      }
      if (res.suggested_prompts?.length) setSuggestedPrompts(res.suggested_prompts);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: "I'm having trouble connecting right now. Please try again in a moment." },
      ]);
    } finally {
      setLoading(false);
      loadConversations();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  useEffect(() => {
    if (!pendingArtworkId) return;
    const art = artworks.find((a) => a.id === pendingArtworkId);
    if (!art || art.status === 'processing') return;

    setPendingArtworkId(null);
    setActiveArtworkId(art.id);
    setTab('artwork');

    (async () => {
      try {
        const res = await reflectionApi.getByArtworkId(art.id);
        if (res?.reflection) {
          setMessages((prev) => [...prev, { role: 'reflection', artwork: art, reflection: res.reflection }]);
        } else {
          setMessages((prev) => [
            ...prev,
            { role: 'note', text: `Couldn't generate a reflection for "${art.title}" right now.` },
          ]);
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          { role: 'note', text: `Couldn't generate a reflection for "${art.title}" right now.` },
        ]);
      }
      sendMessage(
        `I just added a new artwork called "${art.title}". What do you notice about it?`,
        { display: 'system', artworkIdOverride: art.id },
      );
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artworks, pendingArtworkId]);

  const handleArtworkUploaded = (newArtwork) => {
    setMessages((prev) => [
      ...prev.filter((m) => m.role !== 'upload-step'),
      { role: 'note', text: `Added "${newArtwork.title}" — generating a reflection…` },
    ]);
    setPendingArtworkId(newArtwork.id);
    onArtworkCreated?.(newArtwork);
  };

  const emptyPrompts = activeArtwork ? ARTWORK_PROMPTS : GENERAL_PROMPTS;

  return (
    <div className="chat">
      {drawerOpen && (
        <div
          className="chat-backdrop"
          data-lenis-prevent
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside className={`chat-side${drawerOpen ? ' chat-side--open' : ''}`} data-lenis-prevent aria-label="Conversations">
        <div className="chat-drawer-head">
          <div className="chat-drawer-brand">
            <Logo onClick={() => { setDrawerOpen(false); onNavigate?.('dashboard'); }} />
            <button
              type="button"
              className="chat-drawer-close"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation"
            >
              <CloseIcon />
            </button>
          </div>
          <nav className="chat-drawer-nav" aria-label="Main">
            {[
              { id: 'dashboard', label: 'Home' },
              { id: 'my-artwork', label: 'Artworks' },
              ...(artworks.length > 0 ? [{ id: 'identity', label: 'Identity' }] : []),
              { id: 'chat', label: 'Chat', active: true },
              { id: 'archives', label: 'Archives' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chat-drawer-link${item.active ? ' chat-drawer-link--active' : ''}`}
                aria-current={item.active ? 'page' : undefined}
                onClick={() => {
                  setDrawerOpen(false);
                  if (!item.active) onNavigate?.(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="chat-side-top">
          <h1 className="chat-side-title">Conversations</h1>
          <div className="chat-side-actions">
            <Button variant="outline" size="sm" onClick={handleNewGeneral}>+ New</Button>
            <button
              type="button"
              className="chat-close"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close conversations"
            >
              ×
            </button>
          </div>
        </div>

        <div className="chat-tabs" role="tablist" aria-label="Conversation type">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'artwork'}
            className={`chat-tab${tab === 'artwork' ? ' chat-tab--active' : ''}`}
            onClick={() => setTab('artwork')}
          >
            Artwork
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'general'}
            className={`chat-tab${tab === 'general' ? ' chat-tab--active' : ''}`}
            onClick={() => {
              setTab('general');
              if (activeArtworkId !== null) {
                const firstGen = generalThreads[0];
                if (firstGen) switchThread(null, 'general', firstGen.thread_id || firstGen.id);
                else handleNewGeneral();
              }
            }}
          >
            General
          </button>
        </div>

        <div className="chat-search-wrap">
          <SearchIcon />
          <input
            type="search"
            className="os-input chat-search"
            placeholder={
              isPhone
                ? (tab === 'artwork' ? 'Search artwork conversations' : 'Search general conversations')
                : (tab === 'artwork' ? 'Search artworks' : 'Search conversations')
            }
            aria-label="Search conversations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {tab === 'artwork' ? (
          <>
            <div className="chat-list-head">
              <span>Artwork conversations</span>
              <span className="chat-list-count">{artworkThreads.length}</span>
            </div>
            <div className="chat-list" data-lenis-prevent>
              {artworkThreads.length === 0 ? (
                <div className="chat-side-empty">
                  <h3>{artworks.length ? 'No matching artworks' : 'No artworks yet'}</h3>
                  <p>{artworks.length ? 'Try a different search word.' : 'Add a work to start an artwork conversation.'}</p>
                  {!artworks.length && (
                    <Button size="sm" onClick={() => onNavigate?.('add-artwork')}>Add artwork</Button>
                  )}
                </div>
              ) : (
                artworkThreads.map((art) => {
                  const conv = convByArtwork[art.id];
                  const isActive = activeArtworkId === art.id;
                  return (
                    <button
                      key={art.id}
                      type="button"
                      className={`chat-row${isActive ? ' chat-row--active' : ''}`}
                      onClick={() => switchThread(art.id, 'artwork')}
                    >
                      <span className="chat-row-thumb"><ArtworkImage artwork={art} /></span>
                      <span className="chat-row-info">
                        <span className="chat-row-title">{art.title || 'Untitled'}</span>
                        <span className="chat-row-sub">
                          {conv?.preview || art.description || 'Start a conversation about this work.'}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <>
            <div className="chat-list-head">
              <span>General conversations</span>
              <span className="chat-list-count">{generalThreads.length}</span>
            </div>
            <div className="chat-list" data-lenis-prevent>
              {generalThreads.length > 0 ? (
                generalThreads.map((conv) => {
                  const tid = conv.thread_id || conv.id;
                  const isActive = activeArtworkId === null && activeThreadId === tid;
                  return (
                    <div
                      key={tid}
                      className={`chat-row chat-row--general${isActive ? ' chat-row--active' : ''}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => switchThread(null, 'general', tid)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          switchThread(null, 'general', tid);
                        }
                      }}
                    >
                      <span className="chat-row-info">
                        <span className="chat-row-title">{conv.title || 'General conversation'}</span>
                        <span className="chat-row-sub">{conv.preview}</span>
                      </span>
                      <button
                        type="button"
                        className="chat-row-del"
                        aria-label={`Delete ${conv.title || 'conversation'}`}
                        title="Delete conversation"
                        onClick={(e) => handleDeleteGeneralThread(e, tid)}
                      >
                        ×
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="chat-side-empty">
                  <h3>{search.trim() ? 'No matching conversations' : 'No general conversations yet'}</h3>
                  <p>
                    {search.trim()
                      ? 'Try a different search word.'
                      : 'Start a conversation that isn’t tied to a particular artwork.'}
                  </p>
                  {!search.trim() && (
                    <Button size="sm" onClick={handleNewGeneral}>Start a conversation</Button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        <p className="chat-side-foot">
          Artwork conversations stay connected to a work. General conversations live here.
        </p>

        <div className="chat-drawer-foot">
          <button
            type="button"
            className="chat-drawer-account"
            onClick={() => { setDrawerOpen(false); onNavigate?.('profile'); }}
          >
            <span className="chat-drawer-account-title">Profile / Account</span>
            <span className="chat-drawer-account-sub">Settings and preferences</span>
          </button>
          <Button
            block
            onClick={() => { setDrawerOpen(false); onNavigate?.('add-artwork'); }}
          >
            <span aria-hidden="true">+ </span>Add artwork
          </Button>
        </div>
      </aside>

      <section className="chat-main" aria-label="Active conversation">
        <div className="chat-mobile-bar">
          <button
            type="button"
            className="chat-mobile-menu"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
          >
            <span /><span />
          </button>
          <button
            type="button"
            className="chat-mobile-switch"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open conversations list"
          >
            <span className="chat-mobile-name">
              {activeArtwork
                ? (activeArtwork.title || 'Untitled')
                : (activeGeneralThread?.title || 'New conversation')}
            </span>
            <span className="chat-mobile-kind">{activeArtwork ? 'Artwork ▾' : 'Conversation ▾'}</span>
          </button>
          <button
            type="button"
            className="chat-mobile-new"
            onClick={handleNewGeneral}
            aria-label="Start general conversation"
            title="General conversation"
          >
            +
          </button>
        </div>

        {activeArtwork && (
          <header className="chat-context">
            <div className="chat-context-left">
              <div className="chat-context-thumb"><ArtworkImage artwork={activeArtwork} /></div>
              <div className="chat-context-meta">
                <p className="pg-kicker">
                  Artwork chat{activeArtwork.artwork_type === 'text' ? ' · Written work' : ''}
                </p>
                <h2 className="chat-context-title">{activeArtwork.title || 'Untitled'}</h2>
                <p className="chat-context-sub">Added {formatDate(activeArtwork.created_at, currentUser?.timezone || 'UTC', currentUser?.language || 'en')}</p>
              </div>
            </div>
            <Button variant="text" onClick={() => onNavigate?.('artwork', activeArtwork.id)}>
              <span className="only-wide">View artwork ↗</span>
              <span className="only-phone" aria-label="View artwork">↗</span>
            </Button>
          </header>
        )}

        <div className="chat-feed" data-lenis-prevent>
          {historyLoading ? (
            <div className="chat-empty"><TypingDots /></div>
          ) : messages.length === 0 && !loading ? (
            <div className="chat-empty">
              <p className="pg-kicker">{activeArtwork ? 'Artwork conversation' : 'General conversation'}</p>
              <h2 className="chat-empty-title">Start a conversation</h2>
              <p className="chat-empty-text">
                {activeArtwork
                  ? `Ask OSCILL about visual qualities, atmosphere, or why “${activeArtwork.title || 'this work'}” stays with you.`
                  : 'Ask OSCILL about your identity, creative practice, collection, or anything else. This conversation won’t be attached to an artwork.'}
              </p>
              <div className="chat-prompts">
                {emptyPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="chat-prompt-tile"
                    onClick={() => sendMessage(prompt)}
                  >
                    <span>{prompt}</span>
                    <span className="only-phone chat-prompt-arrow" aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {hasMoreHistory && (
                <div className="chat-load-more">
                  <Button variant="outline" size="sm" onClick={loadEarlierMessages} disabled={loadingMoreHistory}>
                    {loadingMoreHistory ? 'Loading…' : 'Load earlier messages'}
                  </Button>
                </div>
              )}

              {messages.map((msg, i) => {
                if (msg.role === 'upload-step') {
                  return (
                    <UploadStep
                      key={i}
                      onArtworkCreated={handleArtworkUploaded}
                      onCancel={() => setMessages((prev) => prev.filter((m) => m.role !== 'upload-step'))}
                    />
                  );
                }
                if (msg.role === 'reflection') {
                  return (
                    <ReflectionCard
                      key={i}
                      artwork={msg.artwork}
                      reflectionData={msg.reflection}
                      onReview={() => onNavigate?.('artwork', msg.artwork.id)}
                    />
                  );
                }
                if (msg.role === 'note' || msg.display === 'system') {
                  return <div key={i} className="chat-note">{msg.text}</div>;
                }
                return <MessageCard key={i} role={msg.role} text={msg.text} />;
              })}

              {loading && <MessageCard role="assistant" isTyping />}
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {!loading && suggestedPrompts.length > 0 && (
          <div className="chat-suggestions">
            {suggestedPrompts.map((p, i) => (
              <button key={i} type="button" className="os-chip" onClick={() => sendMessage(p)}>
                {p}
              </button>
            ))}
          </div>
        )}

        <form className="chat-foot" onSubmit={handleSubmit}>
          <div className="chat-composer">
            {!pendingArtworkId && !hasOpenUploadStep && (
              <button
                type="button"
                className="chat-attach"
                onClick={() => setMessages((prev) => [...prev, { role: 'upload-step' }])}
                aria-label="Add an artwork"
                title="Add an artwork"
              >
                +
              </button>
            )}
            <textarea
              ref={inputRef}
              className="chat-input"
              data-lenis-prevent
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                activeArtwork
                  ? 'Ask about this artwork…'
                  : (hasIdentity ? 'Message OSCILL…' : 'Message OSCILL or add an artwork…')
              }
              disabled={loading}
              aria-label="Message OSCILL"
            />
            <Button type="submit" size="sm" disabled={loading || !input.trim()}>
              <span className="only-wide">Send</span>
              <span className="only-phone" aria-label="Send">↑</span>
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
