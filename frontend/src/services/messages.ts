import { api, apiRequest } from '../lib/apiClient'
import type { ConversationCreateRequest, ConversationDetail, ConversationPublic, ConversationStatus, MessagePublic } from '../types/api'

export type OutgoingAttachment =
  | { kind: 'file'; file: File; body: string }
  | { kind: 'voice'; file: File; durationSeconds: number; body: string }
  | { kind: 'document'; documentId: string; body: string }

export interface ConversationPage {
  conversation: ConversationDetail
  /** Total messages in the conversation (X-Total-Count). */
  total: number
}

export interface ConversationFilters {
  status?: ConversationStatus
  /** Staff only: conversations waiting for a doctor's review. */
  needsReview?: boolean
  /** Only conversations with messages the caller has not read. */
  unread?: boolean
  /** The other participant's name (server-side, within the caller's own scope). */
  search?: string
}

/** Participant and clinic checks live entirely in the backend; every call
 * here may 404 for a conversation the user is not part of. */
export const messagesService = {
  list: (page: number, pageSize: number, filters: ConversationFilters = {}, signal?: AbortSignal) => {
    const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
    if (filters.status) query.set('status', filters.status)
    if (filters.needsReview) query.set('needs_review', 'true')
    if (filters.unread) query.set('unread', 'true')
    if (filters.search?.trim()) query.set('search', filters.search.trim())
    return api.getPage<ConversationPublic>(`/api/v1/conversations?${query}`, signal)
  },
  detail: async (conversationId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<ConversationPage> => {
    let total = 0
    const conversation = await apiRequest<ConversationDetail>(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}?page=${page}&page_size=${pageSize}`,
      {
        method: 'GET',
        signal,
        onResponse: (response) => {
          total = Number(response.headers.get('X-Total-Count') ?? 0)
        },
      },
    )
    return { conversation, total }
  },
  create: (payload: ConversationCreateRequest) => api.post<ConversationPublic>('/api/v1/conversations', payload),
  send: (conversationId: string, body: string) =>
    api.post<MessagePublic>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`, { body }),
  /** One file, photo or voice note (or a record document by reference), with an optional caption. */
  sendAttachment: (conversationId: string, attachment: OutgoingAttachment) => {
    const form = new FormData()
    form.append('body', attachment.body)
    if (attachment.kind === 'document') form.append('document_id', attachment.documentId)
    else form.append('file', attachment.file, attachment.file.name)
    if (attachment.kind === 'voice') form.append('duration_seconds', String(attachment.durationSeconds))
    return api.postForm<MessagePublic>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/attachments`, form)
  },
  /** The attachment's bytes; the server checks the caller is in the conversation and audits it. */
  attachment: (conversationId: string, attachmentId: string, signal?: AbortSignal) =>
    api.getBlob(`/api/v1/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachmentId)}`, signal),
  /** Nurses: open/waiting states. Doctors: also close and reopen. */
  setStatus: (conversationId: string, status: ConversationStatus) =>
    api.post<ConversationPublic>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/status`, { status }),
  /** Nurses ask the care team's doctors to review. */
  escalate: (conversationId: string) =>
    api.post<ConversationPublic>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/escalate`),
  markRead: (conversationId: string) =>
    api.post<{ updated_count: number }>(`/api/v1/conversations/${encodeURIComponent(conversationId)}/read`),
}
