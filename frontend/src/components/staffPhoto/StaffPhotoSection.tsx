import { useRef, useState } from 'react'
import { useMyStaffPhoto, useRemoveStaffPhoto, useUploadStaffPhoto } from '../../hooks/useStaffPhoto'
import { toUserMessage } from '../../lib/errorMessages'
import { staffPhotoImageUrl } from '../../services/staffPhotos'
import { Avatar } from '../Avatar'
import { Button } from '../Button'
import { ConfirmDialog } from '../ConfirmDialog'
import { ErrorState } from '../ErrorState'
import { FormMessage } from '../FormMessage'
import { LoadingSpinner } from '../LoadingSpinner'
import { Modal } from '../Modal'
import { PhotoCropper } from '../patientPhoto/PhotoCropper'

const ACCEPTED = ['image/jpeg', 'image/png']
const MAX_BYTES = 5 * 1024 * 1024

/**
 * "Foto de perfil" for doctors, nurses, reception and clinic admins: take one with the
 * camera or pick one from the gallery, crop it square and it is used at once (no approval,
 * unlike a patient's photo). Colleagues and patients of the same clinic see it.
 */
export function StaffPhotoSection({ name }: { name: string }) {
  const photo = useMyStaffPhoto()
  const upload = useUploadStaffPhoto()
  const remove = useRemoveStaffPhoto()
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const data = photo.data

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // the same file can be chosen again
    if (!file) return
    setMessage(null)
    if (!ACCEPTED.includes(file.type)) return setMessage({ kind: 'error', text: 'Escolha uma fotografia em JPEG ou PNG.' })
    if (file.size > MAX_BYTES) return setMessage({ kind: 'error', text: 'A foto não pode ter mais de 5 MB.' })
    const reader = new FileReader()
    reader.onload = () => setSource(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => setMessage({ kind: 'error', text: 'Não foi possível ler esta imagem.' })
    reader.readAsDataURL(file)
  }

  function send(blob: Blob) {
    upload.mutate(blob, {
      onSuccess: () => {
        setSource(null)
        setMessage({ kind: 'success', text: 'Foto de perfil atualizada.' })
      },
      onError: (error) => {
        setSource(null)
        setMessage({ kind: 'error', text: toUserMessage(error) })
      },
    })
  }

  return (
    <section aria-labelledby="staff-profile-photo" className="flex flex-col gap-4">
      <h2 id="staff-profile-photo" className="text-xl font-bold tracking-tight text-slate-900">Foto de perfil</h2>
      {photo.isLoading && <LoadingSpinner label="A carregar a foto…" />}
      {photo.isError && <ErrorState message={toUserMessage(photo.error)} onRetry={() => photo.refetch()} />}
      {message && <FormMessage kind={message.kind}>{message.text}</FormMessage>}
      {data && (
        <>
          <div className="flex flex-wrap items-center gap-5">
            <Avatar name={name} size="xl" photoUrl={data.photo ? staffPhotoImageUrl(data.photo.id) : null} />
            <div className="min-w-0 text-sm text-slate-600">
              <p>{data.photo ? 'A sua foto aparece no avatar, para a equipa e para os pacientes da clínica.' : 'Sem foto: a equipa e os pacientes veem as suas iniciais.'}</p>
              <p className="mt-1 text-xs text-slate-500">JPEG ou PNG, até 5 MB, a cores e com o rosto bem visível.</p>
            </div>
          </div>
          <input ref={cameraRef} type="file" accept="image/jpeg,image/png" capture="user" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={choose} data-testid="staff-photo-camera-input" />
          <input ref={galleryRef} type="file" accept="image/jpeg,image/png" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={choose} data-testid="staff-photo-gallery-input" />
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => cameraRef.current?.click()}>Tirar foto</Button>
            <Button variant="secondary" onClick={() => galleryRef.current?.click()}>Escolher da galeria</Button>
            {data.photo && <Button variant="secondary" onClick={() => setRemoving(data.photo!.id)}>Remover foto</Button>}
          </div>
        </>
      )}

      {source && (
        <Modal titleId="staff-photo-crop-title" onClose={() => { if (!upload.isPending) setSource(null) }}>
          <h2 id="staff-photo-crop-title" className="mb-4 text-lg font-semibold text-slate-900">Recortar a foto</h2>
          <PhotoCropper source={source} isPending={upload.isPending} onCancel={() => setSource(null)} onCrop={send} submitLabel="Usar esta foto" />
        </Modal>
      )}

      {removing && (
        <ConfirmDialog
          title="Remover a foto?"
          description="A foto é apagada de imediato e de forma definitiva. Passam a ver-se as suas iniciais."
          confirmLabel="Remover"
          isPending={remove.isPending}
          onCancel={() => setRemoving(null)}
          onConfirm={() =>
            remove.mutate(removing, {
              onSuccess: () => { setRemoving(null); setMessage({ kind: 'success', text: 'Foto removida.' }) },
              onError: (error) => { setRemoving(null); setMessage({ kind: 'error', text: toUserMessage(error) }) },
            })
          }
        />
      )}
    </section>
  )
}
