import { useEffect, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { documentsService } from '../services/documents'

export function usePatientDocuments(patientId: string, page: number, pageSize: number) {
  return useQuery({
    queryKey: ['patients', patientId, 'documents', page, pageSize],
    queryFn: ({ signal }) => documentsService.listForPatient(patientId, page, pageSize, signal),
    enabled: Boolean(patientId),
  })
}

export function useUploadDocument(patientId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ file, title }: { file: File; title: string }) => documentsService.upload(patientId, file, title),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['patients', patientId, 'documents'] }),
  })
}

export function useDownloadDocument() {
  return useMutation({
    mutationFn: async ({ documentId, fallbackName }: { documentId: string; fallbackName: string }) => {
      const { blob, filename } = await documentsService.download(documentId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename ?? fallbackName
      anchor.rel = 'noopener'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    },
  })
}

/** A document's file as an object URL, to show in the app (image or PDF); revoked on unmount. */
export function useDocumentViewUrl(documentId: string) {
  const query = useQuery({
    queryKey: ['documents', documentId, 'view'],
    queryFn: async ({ signal }) => (await documentsService.view(documentId, signal)).blob,
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
  })
  const url = useMemo(() => (query.data ? URL.createObjectURL(query.data) : null), [query.data])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return { url, isLoading: query.isLoading, isError: query.isError, error: query.error }
}
