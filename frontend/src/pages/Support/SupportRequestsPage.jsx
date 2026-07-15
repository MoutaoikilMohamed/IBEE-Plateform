import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Image,
  Mail,
  MapPin,
  Maximize2,
  Minimize2,
  Phone,
  Plus,
  Printer,
  Search,
  Send,
  Share2,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import {
  useDeleteDiscussion,
  useDiscussionSocket,
  useDiscussionsOverviewSocket,
  useMessageDiscussions,
  useMessages,
  useSendMessage,
} from '../../hooks/useMessages';
import SupportFeedbackDashboard from './components/SupportFeedbackDashboard';
import SupportActionToast from './components/SupportActionToast';

const tabs = [
  { id: 'all', label: 'Tous' },
  { id: 'new', label: 'Nouveaux' },
  { id: 'unread', label: 'Non lus' },
];

const formatTime = (value) => {
  if (!value) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
};

const formatDay = (value) => {
  if (!value) return '';
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return "AUJOURD'HUI";
  if (date.toDateString() === yesterday.toDateString()) return 'HIER';
  return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'long' }).format(date).toUpperCase();
};

const formatDateTime = (value) => {
  if (!value) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
};

const displayName = (discussion) => {
  if (!discussion) return 'User name';
  if (!discussion.user_email) return `Utilisateur #${discussion.discussion_id}`;
  return discussion.user_email.split('@')[0] || discussion.user_email;
};

const isIncomingDiscussion = (discussion) => discussion?.last_message?.sender_type !== 'support';

const discussionAsText = (discussion, messages) => {
  if (!discussion) return '';
  const lines = [
    `Discussion support I-BEE`,
    `Utilisateur : ${displayName(discussion)}`,
    `Email : ${discussion.user_email || '-'}`,
    `Session : #${discussion.discussion_id}`,
    '',
    'Messages :',
  ];

  messages.forEach((message) => {
    const sender = message.sender_type === 'support' ? 'Support' : displayName(discussion);
    const date = formatDateTime(message.created_at);
    const content = message.content || message.attachment_type || 'Message';
    lines.push(`[${date}] ${sender} : ${content}`);
  });

  return lines.join('\n');
};

const Modal = ({ title, body, confirmLabel, tone = 'red', onCancel, onConfirm, isPending }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
    <button
      type="button"
      aria-label="Fermer"
      className="absolute inset-0 bg-gray-900/20 backdrop-blur-sm"
      onClick={onCancel}
    />
    <div className="relative w-full max-w-sm rounded-[26px] bg-white px-9 py-8 text-center shadow-2xl">
      <button
        type="button"
        onClick={onCancel}
        className="absolute right-5 top-5 text-gray-300 transition-colors hover:text-gray-500"
      >
        <X className="h-4 w-4" />
      </button>
      <h3 className="text-xl font-bold text-gray-900">{title}</h3>
      <p className="mx-auto mt-5 max-w-[260px] text-sm leading-5 text-gray-600">{body}</p>
      <div className="mt-7 flex items-center justify-center gap-8">
        <button
          type="button"
          onClick={onCancel}
          className="h-9 min-w-24 rounded-lg bg-gray-400 px-5 text-xs font-semibold text-white transition-colors hover:bg-gray-500"
        >
          Annuler
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isPending}
          className={`h-9 min-w-24 rounded-lg px-5 text-xs font-semibold text-white transition-colors disabled:opacity-60 ${
            tone === 'orange' ? 'bg-amber-500 hover:bg-amber-600' : 'bg-red-500 hover:bg-red-600'
          }`}
        >
          {isPending ? '...' : confirmLabel}
        </button>
      </div>
    </div>
  </div>
);

const MessageContent = ({ message }) => (
  <>
    {message.attachment_type === 'image' && message.attachment_url ? (
      <img src={message.attachment_url} alt={message.content || 'Image'} className="mb-2 max-h-44 rounded-xl object-cover" />
    ) : null}

    {message.attachment_type === 'document' && message.attachment_url ? (
      <a href={message.attachment_url} download={message.content || 'document'} className="block underline">
        {message.content || 'Document joint'}
      </a>
    ) : null}

    {message.attachment_type === 'location' && message.latitude && message.longitude ? (
      <a
        href={`https://www.google.com/maps?q=${message.latitude},${message.longitude}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 underline"
      >
        <MapPin className="h-3.5 w-3.5" /> Voir la localisation
      </a>
    ) : null}

    {message.content && message.attachment_type !== 'document' ? <p>{message.content}</p> : null}
  </>
);

const MessageBubble = ({ message }) => {
  const isSupport = message.sender_type === 'support';

  return (
    <div className={`flex ${isSupport ? 'justify-end' : 'justify-start'}`}>
      <div className="max-w-[76%]">
        <div
          className={`rounded-2xl px-4 py-3 text-xs shadow-sm ${
            isSupport
              ? 'rounded-br-md bg-blue-600 text-white'
              : 'rounded-bl-md border border-gray-100 bg-white text-gray-700'
          }`}
        >
          <MessageContent message={message} />
        </div>
        <p className={`mt-1 text-[10px] text-gray-400 ${isSupport ? 'text-right' : 'text-left'}`}>
          {formatTime(message.created_at)}
        </p>
      </div>
    </div>
  );
};

const DateSeparatedMessages = ({ messages }) => {
  let currentDay = '';

  return messages.map((message) => {
    const day = formatDay(message.created_at);
    const showSeparator = day && day !== currentDay;
    currentDay = day || currentDay;

    return (
      <React.Fragment key={message.id}>
        {showSeparator ? (
          <div className="py-2 text-center text-[11px] font-bold tracking-wider text-gray-400">{day}</div>
        ) : null}
        <MessageBubble message={message} />
      </React.Fragment>
    );
  });
};

const DiscussionRow = ({ discussion, active, closed, onSelect, onDelete }) => {
  const incoming = isIncomingDiscussion(discussion);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${
        active ? 'bg-blue-50 ring-1 ring-blue-100' : 'hover:bg-gray-50'
      } ${closed ? 'opacity-60' : ''}`}
    >
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border bg-white ${
        active ? 'border-blue-200 text-blue-500' : 'border-gray-100 text-gray-300'
      }`}>
        <UserRound className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-xs font-bold text-gray-900">{displayName(discussion)}</span>
          {closed ? (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[9px] font-bold text-gray-500">Clôturée</span>
          ) : incoming ? (
            <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[9px] font-bold text-white">Nouveau</span>
          ) : null}
        </span>
        <span className="mt-1 block truncate text-[11px] text-gray-400">
          {discussion.last_message?.content || 'Piece jointe'}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <Trash2
          role="button"
          tabIndex={0}
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
          className="h-3.5 w-3.5 text-red-300 opacity-70 transition-opacity hover:text-red-500 group-hover:opacity-100"
        />
        <span className="text-[10px] text-gray-400">{formatTime(discussion.last_message?.created_at)}</span>
      </span>
    </button>
  );
};

const ConversationProfile = ({ discussion, onFeedbackClick, onPrint, onShare }) => {
  const name = displayName(discussion);
  const email = discussion?.user_email || 'Exemple@mail.com';

  return (
    <aside className="hidden border-l border-gray-100 bg-white px-5 py-8 xl:block">
      <div className="flex flex-col items-center text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-blue-200 text-gray-300">
          <UserRound className="h-9 w-9" />
        </div>
        <h3 className="mt-5 text-sm font-bold text-gray-900">{name}</h3>
        <span className="mt-1 rounded-full bg-blue-50 px-4 py-1 text-xs font-bold text-blue-600">
          {discussion?.user_role || 'Admin'}
        </span>
        <p className="mt-1 text-xs text-gray-400">Agri40</p>
      </div>

      <div className="mx-auto mt-6 max-w-52 space-y-2 text-xs text-gray-400">
        <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" /> +212 600000000</p>
        <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" /> {email}</p>
        <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5" /> Agadir, Souss-Massa</p>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-6">
        <div className="rounded-md bg-green-50 py-3 text-center text-xs font-semibold text-green-600">19 Active</div>
        <div className="rounded-md bg-red-50 py-3 text-center text-xs font-semibold text-red-500">6 Inactive</div>
      </div>

      <button type="button" className="mt-7 h-10 w-full rounded-lg border border-gray-100 text-xs font-semibold text-gray-700 hover:bg-gray-50">
        Détails
      </button>

      <div className="mt-8 grid grid-cols-2 gap-6">
        <button
          type="button"
          onClick={onPrint}
          disabled={!discussion}
          className="flex h-12 items-center justify-center gap-2 rounded-lg border border-gray-100 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        >
          Imprimer <Printer className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onShare}
          disabled={!discussion}
          className="flex h-12 items-center justify-center gap-2 rounded-lg border border-gray-100 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        >
          Partager <Share2 className="h-4 w-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={onFeedbackClick}
        className="mt-44 h-10 w-full rounded-lg border border-amber-400 text-xs font-semibold text-amber-500 hover:bg-amber-50"
      >
        Avis client
      </button>
    </aside>
  );
};

const AttachmentMenu = ({ onFile, onLocation }) => (
  <div className="absolute bottom-16 left-6 z-20 min-w-[180px] rounded-2xl bg-gray-900/90 p-3 text-white shadow-xl backdrop-blur-sm">
    <button type="button" onClick={onFile} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-gray-700"><Image className="h-4 w-4" /></span>
      Image
    </button>
    <button type="button" onClick={onFile} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-gray-700"><FileText className="h-4 w-4" /></span>
      Document
    </button>
    <button type="button" onClick={onLocation} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-gray-700"><MapPin className="h-4 w-4" /></span>
      Localisation
    </button>
  </div>
);

const SupportRequestsPage = () => {
  const [discussionId, setDiscussionId] = useState(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('all');
  const [draft, setDraft] = useState('');
  const [closedIds, setClosedIds] = useState(() => new Set());
  const [modal, setModal] = useState(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showFeedbackDashboard, setShowFeedbackDashboard] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [toastType, setToastType] = useState(null);
  const endRef = useRef(null);
  const fileInputRef = useRef(null);

  const { data: discussions = [] } = useMessageDiscussions();
  const { data: messages = [], isLoading } = useMessages(discussionId);
  const { mutate: sendMessage, isPending: isSending } = useSendMessage();
  const { mutate: deleteDiscussion, isPending: isDeleting } = useDeleteDiscussion();
  useDiscussionSocket(discussionId);
  useDiscussionsOverviewSocket(true);

  const selectedDiscussion = discussions.find((item) => item.discussion_id === discussionId);
  const isSelectedClosed = discussionId ? closedIds.has(discussionId) : false;

  const filteredDiscussions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return discussions.filter((discussion) => {
      const closed = closedIds.has(discussion.discussion_id);
      const incoming = isIncomingDiscussion(discussion);
      const matchesTab = tab === 'all' || (tab === 'new' && incoming && !closed) || (tab === 'unread' && incoming && !closed);
      const text = `${displayName(discussion)} ${discussion.user_email || ''} ${discussion.last_message?.content || ''}`.toLowerCase();
      return matchesTab && (!normalizedQuery || text.includes(normalizedQuery));
    });
  }, [closedIds, discussions, query, tab]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, discussionId]);

  useEffect(() => {
    if (discussionId && !discussions.some((item) => item.discussion_id === discussionId)) {
      setDiscussionId(null);
    }
  }, [discussionId, discussions]);

  useEffect(() => {
    if (!toastType) return undefined;
    const timer = window.setTimeout(() => setToastType(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastType]);

  const selectNextDiscussion = (deletedId) => {
    const currentIndex = filteredDiscussions.findIndex((item) => item.discussion_id === deletedId);
    const nextDiscussion = filteredDiscussions[currentIndex + 1] || filteredDiscussions[currentIndex - 1];
    setDiscussionId(nextDiscussion?.discussion_id ?? null);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!draft.trim() || !discussionId || isSelectedClosed) return;
    sendMessage({ discussion_id: discussionId, content: draft }, { onSuccess: () => setDraft('') });
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file || !discussionId || isSelectedClosed) return;

    const reader = new FileReader();
    reader.onload = () => {
      sendMessage({
        discussion_id: discussionId,
        content: file.name,
        attachment_type: file.type.startsWith('image/') ? 'image' : 'document',
        attachment_url: reader.result,
      });
      setShowAttachmentMenu(false);
      event.target.value = '';
    };
    reader.readAsDataURL(file);
  };

  const handleShareLocation = () => {
    if (!navigator.geolocation || !discussionId || isSelectedClosed) return;
    navigator.geolocation.getCurrentPosition((position) => {
      sendMessage({
        discussion_id: discussionId,
        content: 'Localisation partagée',
        attachment_type: 'location',
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      setShowAttachmentMenu(false);
    });
  };

  const confirmClose = () => {
    if (!modal?.discussionId) return;
    setClosedIds((current) => new Set([...current, modal.discussionId]));
    setModal(null);
    setToastType('closed');
  };

  const confirmDelete = () => {
    if (!modal?.discussionId) return;
    const deletedId = modal.discussionId;
    deleteDiscussion(deletedId, {
      onSuccess: () => {
        setClosedIds((current) => {
          const next = new Set(current);
          next.delete(deletedId);
          return next;
        });
        selectNextDiscussion(deletedId);
        setModal(null);
        setToastType('deleted');
      },
    });
  };

  const handlePrintDiscussion = () => {
    if (!selectedDiscussion) return;
    const printableMessages = messages.map((message) => {
      const sender = message.sender_type === 'support' ? 'Support' : displayName(selectedDiscussion);
      return `
        <div class="message ${message.sender_type === 'support' ? 'support' : 'user'}">
          <div class="meta">${sender} · ${formatDateTime(message.created_at)}</div>
          <div class="bubble">${message.content || message.attachment_type || 'Message'}</div>
        </div>
      `;
    }).join('');

    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) {
      window.print();
      return;
    }

    printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Discussion support #${selectedDiscussion.discussion_id}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #111827; padding: 32px; }
            h1 { margin: 0 0 8px; font-size: 24px; }
            .subtitle { color: #6b7280; margin-bottom: 28px; }
            .message { margin: 18px 0; max-width: 72%; }
            .message.support { margin-left: auto; text-align: right; }
            .meta { color: #9ca3af; font-size: 12px; margin-bottom: 6px; }
            .bubble { display: inline-block; border: 1px solid #e5e7eb; border-radius: 14px; padding: 12px 14px; background: #fff; }
            .support .bubble { background: #2563eb; color: white; border-color: #2563eb; }
          </style>
        </head>
        <body>
          <h1>Discussion support I-BEE</h1>
          <div class="subtitle">
            ${displayName(selectedDiscussion)} · ${selectedDiscussion.user_email || '-'} · session #${selectedDiscussion.discussion_id}
          </div>
          ${printableMessages || '<p>Aucun message dans cette discussion.</p>'}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  const handleShareDiscussion = async () => {
    if (!selectedDiscussion) return;
    const text = discussionAsText(selectedDiscussion, messages);
    const title = `Discussion support #${selectedDiscussion.discussion_id}`;

    try {
      if (navigator.share) {
        await navigator.share({ title, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      window.alert('Discussion copiée dans le presse-papiers.');
    } catch {
      window.alert("Impossible de partager cette discussion pour le moment.");
    }
  };

  if (showFeedbackDashboard) {
    return <SupportFeedbackDashboard onBack={() => setShowFeedbackDashboard(false)} />;
  }

  return (
    <div className="min-h-full bg-[#fbfaf7] p-4 md:p-6">
      <div className={`relative h-[calc(100vh-48px)] overflow-hidden rounded-[28px] bg-white shadow-sm ${isExpanded ? '' : 'xl:grid xl:grid-cols-[300px_minmax(420px,1fr)_300px]'}`}>
        <SupportActionToast type={toastType} />
        {!isExpanded ? (
          <aside className="flex min-h-0 flex-col border-r border-gray-100 bg-white px-5 py-7">
            <h1 className="text-2xl font-bold text-gray-900">Aide & Support</h1>
            <p className="mt-2 text-sm text-gray-400">Centralisez, gérez et résolvez les demandes d'assistance de vos utilisateurs</p>

            <div className="mt-9 flex items-center gap-7 border-b border-gray-100">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`pb-4 text-xs font-semibold transition-colors ${
                    tab === item.id ? 'border-b-2 border-amber-500 text-amber-500' : 'text-gray-400 hover:text-gray-600'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative mt-5">
              <Search className="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Rechercher un apiculteur..."
                className="h-11 w-full rounded-2xl border border-gray-100 bg-white pl-4 pr-10 text-xs text-gray-700 outline-none transition-colors placeholder:text-gray-300 focus:border-amber-200"
              />
            </div>

            <div className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {filteredDiscussions.length === 0 ? (
                <p className="rounded-2xl bg-gray-50 px-4 py-5 text-center text-xs text-gray-400">Aucune discussion.</p>
              ) : (
                filteredDiscussions.map((discussion) => (
                  <DiscussionRow
                    key={discussion.discussion_id}
                    discussion={discussion}
                    active={discussion.discussion_id === discussionId}
                    closed={closedIds.has(discussion.discussion_id)}
                    onSelect={() => setDiscussionId(discussion.discussion_id)}
                    onDelete={() => setModal({ type: 'delete', discussionId: discussion.discussion_id })}
                  />
                ))
              )}
            </div>
          </aside>
        ) : null}

        <main className="flex min-h-0 flex-col bg-[#fbfbfb]">
          {selectedDiscussion ? (
            <>
              <header className="flex items-center justify-between border-b border-gray-100 bg-[#fbfbfb] px-7 py-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border border-blue-100 bg-white text-gray-300">
                    <UserRound className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-gray-900">{displayName(selectedDiscussion)}</p>
                    <p className="text-xs text-gray-400">{isSelectedClosed ? 'Discussion clôturée' : 'Discussion active'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setModal({ type: 'close', discussionId })}
                    disabled={isSelectedClosed}
                    className="h-9 rounded-lg bg-white px-4 text-xs font-semibold text-gray-700 shadow-sm ring-1 ring-gray-100 transition-colors hover:bg-gray-50 disabled:opacity-50"
                  >
                    Clôture de la discussion
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsExpanded((value) => !value)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-gray-500 shadow-sm ring-1 ring-gray-100 hover:bg-gray-50"
                    title={isExpanded ? 'Vue normale' : 'Agrandir'}
                  >
                    {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  </button>
                </div>
              </header>

              <div className="flex-1 space-y-5 overflow-y-auto px-7 py-8">
                {isLoading ? (
                  <p className="text-center text-sm text-gray-400">Chargement des messages...</p>
                ) : messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-gray-400">Aucun message dans cette discussion.</div>
                ) : (
                  <DateSeparatedMessages messages={messages} />
                )}
                <div ref={endRef} />
              </div>

              <form onSubmit={handleSubmit} className="relative flex items-center gap-4 border-t border-gray-100 bg-white px-7 py-5">
                {showAttachmentMenu ? (
                  <AttachmentMenu onFile={() => fileInputRef.current?.click()} onLocation={handleShareLocation} />
                ) : null}
                <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
                <button
                  type="button"
                  onClick={() => setShowAttachmentMenu((value) => !value)}
                  disabled={isSelectedClosed}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                  title="Ajouter une pièce jointe"
                >
                  {showAttachmentMenu ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
                </button>
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  disabled={isSelectedClosed}
                  placeholder={isSelectedClosed ? 'Discussion clôturée' : 'Message...'}
                  className="h-11 flex-1 rounded-full bg-transparent px-2 text-sm text-gray-700 outline-none placeholder:text-gray-300 disabled:text-gray-300"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || isSending || isSelectedClosed}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-100 text-gray-800 transition-colors hover:bg-gray-50 disabled:opacity-40"
                >
                  <Send className="h-5 w-5 -rotate-45" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8">
              <div className="flex h-[72vh] w-full max-w-2xl items-center justify-center rounded-[32px] border border-gray-100 bg-[#fafafa] text-xs font-semibold text-gray-600 shadow-inner">
                Sélectionnez une discussion
              </div>
            </div>
          )}
        </main>

        {!isExpanded ? (
          <ConversationProfile
            discussion={selectedDiscussion}
            onFeedbackClick={() => setShowFeedbackDashboard(true)}
            onPrint={handlePrintDiscussion}
            onShare={handleShareDiscussion}
          />
        ) : null}
      </div>

      {modal?.type === 'close' ? (
        <Modal
          title="Voulez-vous clôturer cette discussion"
          body="L'apiculteur recevra une notification indiquant que son problème a été résolu."
          confirmLabel="Clôturer"
          tone="orange"
          onCancel={() => setModal(null)}
          onConfirm={confirmClose}
        />
      ) : null}

      {modal?.type === 'delete' ? (
        <Modal
          title="Supprimer la discussion"
          body="Êtes-vous sûr de vouloir supprimer définitivement la discussion avec l'utilisateur ?"
          confirmLabel="Supprimer"
          tone="red"
          onCancel={() => setModal(null)}
          onConfirm={confirmDelete}
          isPending={isDeleting}
        />
      ) : null}
    </div>
  );
};

export default SupportRequestsPage;
