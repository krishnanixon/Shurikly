import type {
  AiEngineerConfig,
  AiEngineerDocument,
  AiFinding,
  AiTestRun,
  AiTestSuite,
  ApiAnalysisRecord
} from '@shared/types/ai-engineer'
import { DEFAULT_AI_ENGINEER_CONFIG as DEFAULT_CONFIG } from '@shared/types/ai-engineer'
import { readJsonFile, writeJsonFile } from '../infra/json-store'

const STORE_FILE = 'ai-engineer.json'

const EMPTY: AiEngineerDocument = {
  version: 1,
  config: DEFAULT_CONFIG,
  analyses: [],
  suites: [],
  runs: [],
  findings: []
}

export class AiEngineerRepository {
  private cache: AiEngineerDocument | null = null

  load(): AiEngineerDocument {
    if (this.cache) return this.cache
    const raw = readJsonFile<Partial<AiEngineerDocument>>(STORE_FILE, EMPTY)
    this.cache = {
      version: 1,
      config: { ...DEFAULT_CONFIG, ...(raw.config ?? {}) },
      analyses: Array.isArray(raw.analyses) ? raw.analyses : [],
      suites: Array.isArray(raw.suites) ? raw.suites : [],
      runs: Array.isArray(raw.runs) ? raw.runs : [],
      findings: Array.isArray(raw.findings) ? raw.findings : []
    }
    return this.cache
  }

  private persist(doc: AiEngineerDocument): void {
    writeJsonFile(STORE_FILE, doc)
    this.cache = doc
  }

  getConfig(): AiEngineerConfig {
    return { ...this.load().config }
  }

  updateConfig(patch: Partial<AiEngineerConfig>): AiEngineerConfig {
    const doc = this.load()
    doc.config = { ...doc.config, ...patch }
    this.persist(doc)
    return doc.config
  }

  saveAnalysis(record: ApiAnalysisRecord): ApiAnalysisRecord {
    const doc = this.load()
    doc.analyses = [record, ...doc.analyses.filter((a) => a.id !== record.id)].slice(0, 50)
    this.persist(doc)
    return record
  }

  getAnalysis(id: string): ApiAnalysisRecord | undefined {
    return this.load().analyses.find((a) => a.id === id)
  }

  listAnalyses(): ApiAnalysisRecord[] {
    return [...this.load().analyses]
  }

  saveSuite(suite: AiTestSuite): AiTestSuite {
    const doc = this.load()
    doc.suites = [suite, ...doc.suites.filter((s) => s.id !== suite.id)].slice(0, 100)
    this.persist(doc)
    return suite
  }

  getSuite(id: string): AiTestSuite | undefined {
    return this.load().suites.find((s) => s.id === id)
  }

  listSuites(): AiTestSuite[] {
    return [...this.load().suites]
  }

  saveRun(run: AiTestRun): AiTestRun {
    const doc = this.load()
    doc.runs = [run, ...doc.runs.filter((r) => r.id !== run.id)].slice(0, 100)
    this.persist(doc)
    return run
  }

  getRun(id: string): AiTestRun | undefined {
    return this.load().runs.find((r) => r.id === id)
  }

  listRuns(): AiTestRun[] {
    return [...this.load().runs]
  }

  addFinding(finding: AiFinding): AiFinding {
    const doc = this.load()
    doc.findings = [finding, ...doc.findings.filter((f) => f.id !== finding.id)].slice(0, 200)
    this.persist(doc)
    return finding
  }

  listFindings(): AiFinding[] {
    return [...this.load().findings]
  }
}

export const aiEngineerRepository = new AiEngineerRepository()
