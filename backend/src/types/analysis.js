/** @typedef {'RED'|'YELLOW'|'GREEN'} Level */
/** @typedef {{ source: 'sidepanel'|'contextmenu'|'autowatch', text?: string, url?: string, imageBase64?: string }} AnalyzeInput */
/** @typedef {{ code: string, severity: 'critical'|'warning'|'info', message: string, evidence?: string }} Reason */
/** @typedef {'ok'|'error'|'skipped'} CoverageStatus */
/**
 * @typedef {object} AnalysisResult
 * @property {string} requestId
 * @property {'mock'} mode
 * @property {Level} level
 * @property {string} headline
 * @property {Reason[]} reasons
 * @property {string[]} advice
 * @property {{ id: string, name: string } | null} scenario
 * @property {string} speechText
 * @property {Record<'ai'|'url'|'qr'|'ocr'|'rag'|'blacklist', CoverageStatus>} coverage
 * @property {{ title: string, source: string, url: string }[]} citations
 * @property {null} qr
 */
export {};
