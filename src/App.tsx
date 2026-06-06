import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import {
  addEntries,
  deleteEntry,
  getAllEntries,
  saveEntry,
} from './storage'
import type { DiaryEntry } from './storage'
import { sampleEntries } from './sampleEntries'

type DiaryExport = {
  app: 'demo-diary-app'
  version: 1
  exportedAt: string
  entries: DiaryEntry[]
}

type FormState = {
  date: string
  energy: string
  mood: string
  tags: string
  body: string
}

const energyOptions = ['未選択', 'とても低い', '低い', '普通', '高い', 'とても高い']
const moodOptions = ['未選択', 'よい', 'ふつう', 'いまいち', 'つかれた', '楽しい']
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const seedFlagKey = 'demo-diary-app-seeded'

function getTodayText() {
  return new Date().toLocaleDateString('sv-SE')
}

function getWeekday(dateText: string) {
  if (!datePattern.test(dateText)) return ''
  const date = new Date(`${dateText}T00:00:00`)
  return ['日', '月', '火', '水', '木', '金', '土'][date.getDay()]
}

function splitTags(value: string) {
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function tagsToText(tags: string[]) {
  return tags.join(', ')
}

function makeEmptyForm(): FormState {
  return {
    date: getTodayText(),
    energy: '未選択',
    mood: '未選択',
    tags: '',
    body: '',
  }
}

function normalizeImportedEntry(value: unknown): DiaryEntry | null {
  if (!value || typeof value !== 'object') return null

  const source = value as Record<string, unknown>
  if (typeof source.date !== 'string' || !datePattern.test(source.date)) return null
  if (typeof source.body !== 'string') return null

  const now = new Date().toISOString()
  const tags = Array.isArray(source.tags)
    ? source.tags.filter((tag): tag is string => typeof tag === 'string')
    : []

  return {
    id: typeof source.id === 'string' && source.id ? source.id : source.date,
    date: source.date,
    weekday:
      typeof source.weekday === 'string' && source.weekday
        ? source.weekday
        : getWeekday(source.date),
    energy: typeof source.energy === 'string' ? source.energy : '',
    mood: typeof source.mood === 'string' ? source.mood : '',
    tags,
    body: source.body,
    createdAt: typeof source.createdAt === 'string' ? source.createdAt : now,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : now,
  }
}

function App() {
  const [form, setForm] = useState<FormState>(makeEmptyForm)
  const [entries, setEntries] = useState<DiaryEntry[]>([])
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const weekday = getWeekday(form.date)

  async function loadEntries() {
    setEntries(await getAllEntries())
  }

  async function loadEntriesWithInitialSamples() {
    const savedEntries = await getAllEntries()
    const hasSeeded = localStorage.getItem(seedFlagKey) === 'true'

    if (hasSeeded) return savedEntries

    localStorage.setItem(seedFlagKey, 'true')

    if (savedEntries.length > 0) return savedEntries

    await addEntries(sampleEntries)
    return getAllEntries()
  }

  useEffect(() => {
    document.title = '季節日記 デモ版'
    loadEntriesWithInitialSamples()
      .then((savedEntries) => setEntries(savedEntries))
      .catch(() => setMessage('日記の読み込みに失敗しました。'))
      .finally(() => setIsLoading(false))
  }, [])

  function updateForm(field: keyof FormState, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const now = new Date().toISOString()
    const existing = entries.find((entry) => entry.date === form.date)
    const entry: DiaryEntry = {
      id: form.date,
      date: form.date,
      weekday,
      energy: form.energy,
      mood: form.mood,
      tags: splitTags(form.tags),
      body: form.body.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    await saveEntry(entry)
    await loadEntries()
    setMessage('保存しました。')
  }

  function handleEdit(entry: DiaryEntry) {
    setForm({
      date: entry.date,
      energy: entry.energy || '未選択',
      mood: entry.mood || '未選択',
      tags: tagsToText(entry.tags),
      body: entry.body,
    })
    setMessage('入力欄に読み込みました。')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleDelete(entry: DiaryEntry) {
    if (!window.confirm('この日記を削除しますか？')) return

    await deleteEntry(entry.id)
    await loadEntries()
    setMessage('削除しました。')
  }

  async function handleExport() {
    const allEntries = await getAllEntries()
    const exportData: DiaryExport = {
      app: 'demo-diary-app',
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: allEntries,
    }
    const blob = new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `demo-diary-backup-${getTodayText()}.json`
    link.click()
    URL.revokeObjectURL(url)
    setMessage('JSONをエクスポートしました。')
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    let loaded = 0
    let added = 0
    let skipped = 0
    let errors = 0

    try {
      const text = await file.text()
      const data = JSON.parse(text) as { entries?: unknown }
      const rawEntries = Array.isArray(data.entries) ? data.entries : []
      const existingDates = new Set(entries.map((entry) => entry.date))
      const normalizedEntries: DiaryEntry[] = []

      loaded = rawEntries.length

      rawEntries.forEach((raw) => {
        const entry = normalizeImportedEntry(raw)
        if (!entry) {
          errors += 1
          return
        }
        if (existingDates.has(entry.date)) {
          skipped += 1
          return
        }
        existingDates.add(entry.date)
        normalizedEntries.push({ ...entry, id: entry.date })
        added += 1
      })

      await addEntries(normalizedEntries)
      await loadEntries()
    } catch {
      errors += 1
    } finally {
      const result = [
        `読み込み: ${loaded}件`,
        `新規追加: ${added}件`,
        `重複スキップ: ${skipped}件`,
        `エラー: ${errors}件`,
      ].join('\n')

      window.alert(result)
      setMessage(result.replaceAll('\n', ' / '))
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>季節日記 デモ版</h1>
        <p>本物の日記データを使わない、公開・教材用の小さなデモ版です。</p>
        <p className="sample-note">
          このデモ版には、使い方をイメージしやすくするための架空サンプル日記が入っています。
        </p>
      </header>

      <form className="panel entry-form" onSubmit={handleSubmit}>
        <div className="section-title">
          <h2>日記を書く</h2>
          <span>{weekday}曜日</span>
        </div>

        {message && <p className="message">{message}</p>}

        <div className="form-grid">
          <label>
            日付
            <input
              type="date"
              value={form.date}
              onChange={(event) => updateForm('date', event.target.value)}
              required
            />
          </label>

          <label>
            体力・エネルギー
            <select
              value={form.energy}
              onChange={(event) => updateForm('energy', event.target.value)}
            >
              {energyOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label>
            気分
            <select value={form.mood} onChange={(event) => updateForm('mood', event.target.value)}>
              {moodOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label>
            タグ
            <input
              type="text"
              value={form.tags}
              onChange={(event) => updateForm('tags', event.target.value)}
              placeholder="開発, 散歩, カフェ"
            />
          </label>
        </div>

        <label>
          本文
          <textarea
            value={form.body}
            onChange={(event) => updateForm('body', event.target.value)}
            placeholder="今日の出来事や感じたことを書く"
            rows={6}
            required
          />
        </label>

        <div className="button-row">
          <button type="submit">保存する</button>
          <button type="button" className="secondary-button" onClick={() => setForm(makeEmptyForm())}>
            入力を空にする
          </button>
        </div>
      </form>

      <section className="panel backup-panel">
        <div className="section-title">
          <h2>JSONバックアップ</h2>
        </div>
        <p className="note">
          デモ版では本物の日記データを読み込まないでください。公開・教材用には架空データだけを使います。
        </p>
        <div className="button-row">
          <button type="button" onClick={handleExport}>
            JSONエクスポート
          </button>
          <label className="file-button">
            JSON追加インポート
            <input ref={fileInputRef} type="file" accept="application/json,.json" onChange={handleImport} />
          </label>
        </div>
      </section>

      <section className="entries-area">
        <div className="section-title">
          <h2>保存済みの日記</h2>
          <span>{entries.length}件</span>
        </div>

        {isLoading && <p className="empty">読み込み中です。</p>}
        {!isLoading && entries.length === 0 && <p className="empty">まだ日記はありません。</p>}

        <div className="entry-list">
          {entries.map((entry) => (
            <article className="entry-card" key={entry.id}>
              <div className="entry-card-header">
                <div>
                  <h3>{entry.date}</h3>
                  <p>{entry.weekday}曜日</p>
                </div>
                <div className="card-actions">
                  <button type="button" className="secondary-button" onClick={() => handleEdit(entry)}>
                    編集
                  </button>
                  <button type="button" className="danger-button" onClick={() => handleDelete(entry)}>
                    削除
                  </button>
                </div>
              </div>

              <div className="entry-meta">
                <span>気分: {entry.mood || '未選択'}</span>
                <span>体力: {entry.energy || '未選択'}</span>
              </div>

              {entry.tags.length > 0 && (
                <div className="tags">
                  {entry.tags.map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
              )}

              <p className="entry-body">{entry.body}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}

export default App
