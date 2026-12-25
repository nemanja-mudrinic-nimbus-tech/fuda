export type Draft = {
  board: string
  path: string
  base: string
  baseVersion: string
  text: string
  failure?: string
}

// a Media file that is added but not saved yet
export type DraftFile = { board: string; path: string; name: string; blob: Blob }

export type DraftStore = {
  get: (board: string, path: string) => Promise<Draft | undefined>
  put: (draft: Draft) => Promise<void>
  remove: (board: string, path: string) => Promise<void>
  files: (board: string, path: string) => Promise<DraftFile[]>
  putFile: (file: DraftFile) => Promise<void>
  removeFile: (board: string, path: string, name: string) => Promise<void>
}

const storeName = 'drafts'
const fileStoreName = 'files'

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

export function indexedDbDrafts(factory: IDBFactory): DraftStore {
  // The files have a database of their own: a higher version of the drafts one would wait for every
  // tab that still has it open.
  const opener = (name: string, store: string, keyPath: string[]) => {
    let opened: Promise<IDBDatabase> | undefined

    return async <T>(
      mode: IDBTransactionMode,
      action: (store: IDBObjectStore) => IDBRequest<T>,
    ): Promise<T> => {
      if (!opened) {
        const request = factory.open(name, 1)
        request.onupgradeneeded = () => request.result.createObjectStore(store, { keyPath })
        opened = settled(request)
      }

      const db = await opened

      return settled(action(db.transaction(store, mode).objectStore(store)))
    }
  }

  const run = opener('fuda-drafts', storeName, ['board', 'path'])
  const runFiles = opener('fuda-draft-files', fileStoreName, ['board', 'path', 'name'])

  return {
    get: (board, path) => run<Draft | undefined>('readonly', (store) => store.get([board, path])),
    put: async (draft) => {
      await run('readwrite', (store) => store.put(draft))
    },
    remove: async (board, path) => {
      await run('readwrite', (store) => store.delete([board, path]))
    },
    files: async (board, path) => {
      const all = await runFiles<DraftFile[]>('readonly', (store) => store.getAll())

      return all.filter((file) => file.board === board && file.path === path)
    },
    putFile: async (file) => {
      await runFiles('readwrite', (store) => store.put(file))
    },
    removeFile: async (board, path, name) => {
      await runFiles('readwrite', (store) => store.delete([board, path, name]))
    },
  }
}
