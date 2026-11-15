/** Lokasi audio di R2. Tidak pernah memakai nama file dari pengguna (docs/PLAN.md bagian 12). */

export function chunkPrefix(ownerId: string, recordingId: string): string {
  return `rekaman/${encodeURIComponent(ownerId)}/${recordingId}/`;
}

export function chunkKey(ownerId: string, recordingId: string, seq: number): string {
  return `${chunkPrefix(ownerId, recordingId)}${seq}`;
}

/** Rekap suara berada di awalan yang sama, jadi ikut terhapus bersama rekamannya. */
export function recapKey(ownerId: string, recordingId: string): string {
  return `${chunkPrefix(ownerId, recordingId)}rekap.wav`;
}

export function recapPartKey(ownerId: string, recordingId: string, part: number): string {
  return `${chunkPrefix(ownerId, recordingId)}rekap-bagian-${part}`;
}
