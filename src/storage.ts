export type DiaryEntry = {
  id: string
  date: string
  weekday: string
  energy: string
  mood: string
  tags: string[]
  body: string
  createdAt: string
  updatedAt: string
}

const DB_NAME = 'demo-diary-app-db'
const STORE_NAME = 'entries'
const DB_VERSION = 1

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function runStore<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode)
        const store = transaction.objectStore(STORE_NAME)
        const request = action(store)

        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
        transaction.oncomplete = () => db.close()
        transaction.onerror = () => {
          db.close()
          reject(transaction.error)
        }
      }),
  )
}

export async function getAllEntries(): Promise<DiaryEntry[]> {
  const entries = await runStore<DiaryEntry[]>('readonly', (store) => store.getAll())
  return entries.sort((a, b) => b.date.localeCompare(a.date))
}

export async function saveEntry(entry: DiaryEntry): Promise<void> {
  await runStore<IDBValidKey>('readwrite', (store) => store.put(entry))
}

export function deleteEntry(id: string): Promise<undefined> {
  return runStore<undefined>('readwrite', (store) => store.delete(id))
}

export async function addEntries(entries: DiaryEntry[]): Promise<void> {
  const db = await openDatabase()

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)

    entries.forEach((entry) => store.put(entry))

    transaction.oncomplete = () => {
      db.close()
      resolve()
    }
    transaction.onerror = () => {
      db.close()
      reject(transaction.error)
    }
  })
}
