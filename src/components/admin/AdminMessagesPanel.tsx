import { useEffect, useState } from 'react';
import {
  Building2,
  Mail,
  MailOpen,
  Phone,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AdminApiError,
  adminRequest,
  type AdminContactMessageRecord,
} from './adminApi';

interface AdminMessagesPanelProps {
  csrfToken: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onSessionExpired: () => void;
  onUnreadCountChange: () => void;
}

export function AdminMessagesPanel({
  csrfToken,
  onNotify,
  onSessionExpired,
  onUnreadCountChange,
}: AdminMessagesPanelProps) {
  const [messages, setMessages] = useState<AdminContactMessageRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'read'>(
    'all'
  );
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadMessages = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        sort: sortOrder,
        q: searchQuery.trim(),
      });
      const data = await adminRequest<{
        messages: AdminContactMessageRecord[];
      }>(`/api/admin/messages?${params.toString()}`);
      setMessages(data.messages);
      if (
        data.messages.length > 0 &&
        (!selectedId || !data.messages.some((m) => m.id === selectedId))
      ) {
        setSelectedId(data.messages[0].id);
      } else if (data.messages.length === 0) {
        setSelectedId(null);
      }
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to load messages.';
      setLoadError(message);
      onNotify('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadMessages();
    }, 150);
    return () => clearTimeout(timer);
  }, [statusFilter, sortOrder, searchQuery]);

  const selectedMessage =
    messages.find((m) => m.id === selectedId) || null;

  const handleToggleRead = async (
    msg: AdminContactMessageRecord,
    targetRead?: boolean
  ) => {
    const nextRead = targetRead !== undefined ? targetRead : !msg.isRead;
    try {
      await adminRequest(`/api/admin/messages/${msg.id}/read`, {
        method: 'PATCH',
        csrfToken,
        body: { isRead: nextRead },
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isRead: nextRead } : m))
      );
      onUnreadCountChange();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to update message status.'
      );
    }
  };

  const handleSelectMessage = (msg: AdminContactMessageRecord) => {
    setSelectedId(msg.id);
    if (!msg.isRead) {
      void handleToggleRead(msg, true);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await adminRequest(`/api/admin/messages/${id}`, {
        method: 'DELETE',
        csrfToken,
      });
      setConfirmDeleteId(null);
      await loadMessages();
      onUnreadCountChange();
      onNotify('success', 'Message deleted.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to delete message.'
      );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
          Contact Inbox
        </h2>
        <p className="text-sm font-light text-[#D7E2EA]/60">
          Read, search, filter, and manage visitor inquiries.
        </p>
      </div>

      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#D7E2EA]/40 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, email, organization, subject..."
            className="w-full rounded-full bg-[#121212] border border-[#D7E2EA]/20 pl-10 pr-4 py-2.5 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'unread', 'read'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-full px-4 py-2 text-xs uppercase tracking-wider border cursor-pointer ${
                statusFilter === status
                  ? 'bg-[#D7E2EA] text-[#0C0C0C] border-[#D7E2EA]'
                  : 'border-[#D7E2EA]/25 text-[#D7E2EA]/75 hover:border-[#D7E2EA]/60'
              }`}
            >
              {status}
            </button>
          ))}

          <select
            aria-label="Sort messages"
            value={sortOrder}
            onChange={(e) =>
              setSortOrder(e.target.value as 'newest' | 'oldest')
            }
            className="rounded-full bg-[#121212] border border-[#D7E2EA]/25 px-4 py-2 text-xs uppercase tracking-wider text-[#D7E2EA]"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="h-72 rounded-[28px] border border-[#D7E2EA]/15 bg-[#121212] animate-pulse" />
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-[28px] border border-red-400/35 bg-red-500/10 p-10 text-center"
        >
          <p className="text-base font-medium uppercase tracking-wide text-red-200 mb-2">
            Could Not Load Messages
          </p>
          <p className="text-sm font-light text-red-200/80 mb-5">{loadError}</p>
          <button
            type="button"
            onClick={loadMessages}
            className="rounded-full border border-red-300/40 px-6 py-2 text-xs uppercase tracking-widest text-red-100 hover:bg-red-500/15 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : messages.length === 0 ? (
        <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-12 text-center">
          <Mail className="w-8 h-8 text-[#D7E2EA]/40 mx-auto mb-3" />
          <p className="text-base font-medium uppercase tracking-wide mb-1">
            No Messages Found
          </p>
          <p className="text-sm font-light text-[#D7E2EA]/60">
            Visitor contact form submissions appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 flex flex-col gap-2.5 max-h-[600px] overflow-y-auto pr-1">
            {messages.map((msg) => {
              const active = msg.id === selectedId;
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => handleSelectMessage(msg)}
                  className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#D7E2EA] bg-[#191B20]'
                      : 'border-[#D7E2EA]/15 bg-[#121212] hover:border-[#D7E2EA]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-medium text-[#D7E2EA] truncate">
                      {msg.fullName}
                    </span>
                    <span className="text-[11px] uppercase tracking-wider text-[#D7E2EA]/50 shrink-0">
                      {msg.isRead ? 'Read' : 'Unread'}
                    </span>
                  </div>
                  <p className="text-xs text-[#D7E2EA]/60 truncate mb-1">
                    {msg.subject || msg.email}
                  </p>
                  <p className="text-xs font-light text-[#D7E2EA]/45 line-clamp-1">
                    {msg.message}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6">
            {selectedMessage ? (
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#D7E2EA]/15">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-1">
                      {new Date(selectedMessage.createdAt).toLocaleString()}
                    </p>
                    <h3 className="text-xl font-bold text-[#D7E2EA]">
                      {selectedMessage.subject || 'Portfolio Inquiry'}
                    </h3>
                    <p className="text-sm text-[#D7E2EA]/80 mt-1">
                      {selectedMessage.fullName} ·{' '}
                      <a
                        href={`mailto:${selectedMessage.email}`}
                        className="underline"
                      >
                        {selectedMessage.email}
                      </a>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleRead(selectedMessage)}
                      className="rounded-full border border-[#D7E2EA]/30 px-3.5 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10 cursor-pointer"
                    >
                      {selectedMessage.isRead ? (
                        <>
                          <Mail className="w-3.5 h-3.5" />
                          <span>Mark Unread</span>
                        </>
                      ) : (
                        <>
                          <MailOpen className="w-3.5 h-3.5" />
                          <span>Mark Read</span>
                        </>
                      )}
                    </button>

                    {confirmDeleteId === selectedMessage.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(selectedMessage.id)}
                          className="rounded-full bg-red-600 text-white px-3.5 py-2 text-xs uppercase tracking-wider cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-full border border-[#D7E2EA]/25 px-3 py-2 text-xs uppercase tracking-wider cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedMessage.id)}
                        aria-label="Delete message"
                        className="rounded-full border border-red-400/30 text-red-300 px-3 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {(selectedMessage.phone || selectedMessage.organization) && (
                  <div className="flex flex-wrap gap-6 text-xs text-[#D7E2EA]/70">
                    {selectedMessage.phone && (
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" />
                        <span>{selectedMessage.phone}</span>
                      </span>
                    )}
                    {selectedMessage.organization && (
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5" />
                        <span>{selectedMessage.organization}</span>
                      </span>
                    )}
                  </div>
                )}

                <div className="rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/10 p-5 text-sm font-light text-[#D7E2EA]/90 leading-relaxed whitespace-pre-wrap">
                  {selectedMessage.message}
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#D7E2EA]/50">
                Select a message to read its full details.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
