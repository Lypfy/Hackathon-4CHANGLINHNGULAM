/** @typedef {'RED'|'YELLOW'|'GREEN'} Level */
/** @typedef {{ source: 'sidepanel'|'contextmenu'|'autowatch'|'mobile', text?: string, url?: string, imageBase64?: string }} AnalyzeInput */
/** @typedef {{ code: string, severity: 'critical'|'warning'|'info', message: string, evidence?: string }} Reason */
/** @typedef {'ok'|'error'|'skipped'} CoverageStatus */
/** @typedef {Record<'ai'|'url'|'qr'|'ocr'|'rag'|'blacklist', CoverageStatus>} Coverage */
/**
 * @typedef {object} ScoringAiReport
 * @property {Level} [level]
 * @property {Lowercase<Level>} [risk]
 * @property {number} [confidence]
 * @property {boolean} [isReceipt]
 * @property {string | null} [scenarioId]
 */
/** @typedef {Reason | { type: 'domain'|'phone'|'account', value: string }} BlacklistHit */
/**
 * @typedef {object} ScoreInput
 * @property {{ reasons: Reason[] }[]} [urlReports]
 * @property {{ reasons: Reason[] } | null} [qrReport]
 * @property {ScoringAiReport | null} [aiReport]
 * @property {Array<{id:string,name:string}>} [scenarios]
 * @property {BlacklistHit[]} [blacklistHits]
 * @property {Partial<Coverage>} [coverage]
 * @property {AnalyzeInput["source"]} source
 */
/** @typedef {Pick<AnalysisResult, 'level'|'headline'|'reasons'|'advice'|'scenario'|'speechText'>} ScoreResult */
/**
 * @typedef {object} AnalysisResult
 * @property {string} requestId
 * @property {'live'} mode
 * @property {AnalyzeInput["source"]} source
 * @property {Level} level
 * @property {string} headline
 * @property {Reason[]} reasons
 * @property {string[]} advice
 * @property {{ id: string, name: string } | null} scenario
 * @property {string} speechText
 * @property {Coverage} coverage
 * @property {{ title: string, source: string, url: string }[]} citations
 * @property {{ found: true, type?: string, valid: boolean, bank: string | null, bin: string | null, account: string | null, accountFull: string | null, recipientName?: string | null, amount: number | null, message: string | null, url: string | null, wifi: {ssid:string, password:string, authentication:string} | null, urlAnalysis?: { status: string, level: Level, domain: string | null, ageDays: number | null, reasons: Reason[] } | null } | null} qr
 */
/** @typedef {{url:string, signals:string[], quotes:string[], missing:string[]}} LinkEvidence */
/** @typedef {LinkEvidence & {level:Level|'UNKNOWN', waitMs:0|10000}} LinkDecision */
export {};
