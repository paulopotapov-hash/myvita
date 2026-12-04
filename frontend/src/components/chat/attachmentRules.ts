import { DOCUMENT_ALLOWED_TYPES, DOCUMENT_MAX_UPLOAD_BYTES } from '../../services/documents'
import type { DocumentPublic } from '../../types/api'

export type PendingAttachment =
  | { kind: 'file'; file: File; previewUrl: string | null }
  | { kind: 'document'; document: DocumentPublic }

export const ACCEPT = 'application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg'

/** Same rules as the backend (and the documents page): PDF, PNG or JPEG, up to 10 MB. */
export function checkFile(file: File): string | null {
  if (!DOCUMENT_ALLOWED_TYPES.has(file.type)) return 'Formato não suportado. Envia um PDF ou uma fotografia (PNG ou JPEG).'
  if (file.size > DOCUMENT_MAX_UPLOAD_BYTES) return 'O ficheiro excede o tamanho máximo de 10 MB.'
  if (file.size === 0) return 'O ficheiro está vazio.'
  return null
}
