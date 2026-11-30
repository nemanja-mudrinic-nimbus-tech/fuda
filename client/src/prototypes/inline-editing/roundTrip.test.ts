// @vitest-environment jsdom
/// <reference types="node" />
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { formatDiff, lineDiff } from './lineDiff'
import {
  liveAdapter,
  milkdownAdapter,
  sampleEdits,
  sourceAdapter,
  type StyleAdapter,
  tiptapAdapter,
} from './roundTrip'

vi.mock('./mermaid', () => ({ renderMermaidInto: () => Promise.resolve() }))

const fixtureDir = path.join(import.meta.dirname, 'fixtures')
const samples = readdirSync(fixtureDir)
  .filter((name) => name.endsWith('.md'))
  .toSorted()

type Result = {
  style: string
  sample: string
  roundTripIdentical: boolean
  roundTripChangedLines: number
  roundTripDiff: string
  editRemoved: number
  editAdded: number
  editDiff: string
  error?: string
}

const results: Result[] = []

type RealDocResult = {
  style: string
  file: string
  identical: boolean
  identicalExceptFinalNewlines: boolean
  changedLines: number
  ms: number
  error?: string
}

const realDocResults: RealDocResult[] = []
const realDocsDir = process.env.FU90_REAL_DOCS
const realDocs = realDocsDir
  ? readdirSync(realDocsDir, { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.md'))
      .toSorted()
  : []

function measure(
  style: string,
  sample: string,
  source: string,
  roundTripped: string,
  edited: string,
) {
  const roundTrip = lineDiff(source, roundTripped)
  const edit = lineDiff(source, edited)
  const result: Result = {
    style,
    sample,
    roundTripIdentical: roundTripped === source,
    roundTripChangedLines: roundTrip.length,
    roundTripDiff: formatDiff(roundTrip),
    editRemoved: edit.filter((line) => line.kind === '-').length,
    editAdded: edit.filter((line) => line.kind === '+').length,
    editDiff: formatDiff(edit),
  }
  results.push(result)

  return result
}

function suite(adapter: StyleAdapter, mustPass: boolean) {
  describe(adapter.name, () => {
    it.each(samples)('%s', async (sample) => {
      const source = readFileSync(path.join(fixtureDir, sample), 'utf8')
      const docPath = `samples/${sample}`

      try {
        const roundTripped = await adapter.roundTrip(source, docPath)
        const edited = await adapter.edit(source, docPath, sampleEdits[sample])
        const result = measure(adapter.name, sample, source, roundTripped, edited)

        if (mustPass) {
          expect(result.roundTripIdentical, result.roundTripDiff).toBe(true)
          expect([result.editRemoved, result.editAdded]).toEqual([1, 1])
        }
      } catch (error) {
        results.push({
          style: adapter.name,
          sample,
          roundTripIdentical: false,
          roundTripChangedLines: -1,
          roundTripDiff: '',
          editRemoved: -1,
          editAdded: -1,
          editDiff: '',
          error: error instanceof Error ? error.message : String(error),
        })

        if (mustPass) {
          throw error
        }
      }
    })
  })
}

suite(sourceAdapter, true)
suite(liveAdapter, true)
suite(tiptapAdapter, false)
suite(milkdownAdapter, false)

describe.skipIf(!realDocsDir)('real docs', () => {
  it.each([tiptapAdapter, milkdownAdapter, liveAdapter, sourceAdapter])(
    '$name',
    async (adapter) => {
      for (const file of realDocs) {
        const source = readFileSync(path.join(realDocsDir ?? '', file), 'utf8')
        const started = performance.now()

        try {
          const roundTripped = await adapter.roundTrip(source, file)
          realDocResults.push({
            style: adapter.name,
            file,
            identical: roundTripped === source,
            identicalExceptFinalNewlines: roundTripped.trimEnd() === source.trimEnd(),
            changedLines: lineDiff(source, roundTripped).length,
            ms: performance.now() - started,
          })
        } catch (error) {
          realDocResults.push({
            style: adapter.name,
            file,
            identical: false,
            identicalExceptFinalNewlines: false,
            changedLines: -1,
            ms: performance.now() - started,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    },
    120_000,
  )
})

afterAll(() => {
  const target = process.env.FU90_RESULTS

  if (target) {
    writeFileSync(target, JSON.stringify({ samples: results, realDocs: realDocResults }, null, 2))
  }
})
