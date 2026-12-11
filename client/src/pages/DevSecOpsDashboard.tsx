import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, Bug, Check, ChevronDown, CircleHelp, FileJson2, Filter, GitBranch, Search, Shield, ShieldCheck, Upload, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
type SecurityIssue = {
  id: string;
  title: string;
  severity: Severity;
  status: string;
  category: string;
  packageName?: string;
  file?: string;
  description?: string;
  url?: string;
  createdAt?: string;
  fixAvailable?: boolean;
  fixedVersion?: string;
};

const STORE_KEY = 'shopora.devsecops.issues.v1';
const severityRank: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
const severityColors: Record<Severity, string> = { critical: '#dc2626', high: '#ea580c', medium: '#ca8a04', low: '#2563eb', info: '#64748b' };
const demoIssues: SecurityIssue[] = [
  { id: 'DEMO-101', title: 'Update vulnerable package in production dependencies', severity: 'high', status: 'open', category: 'Dependency', packageName: 'example-package', description: 'Demo finding: replace this sample with a JSON export from your scanner.', createdAt: '2026-11-20' },
  { id: 'DEMO-102', title: 'Add authentication to an administrative endpoint', severity: 'critical', status: 'open', category: 'Code scanning', file: 'server/src/routes/example.ts', description: 'Demo finding for previewing severity charts and filters.', createdAt: '2026-11-18' },
  { id: 'DEMO-103', title: 'Pin a GitHub Actions dependency to a full commit SHA', severity: 'medium', status: 'in progress', category: 'Supply chain', file: '.github/workflows/ci.yml', createdAt: '2026-11-17' },
  { id: 'DEMO-104', title: 'Improve security event coverage for account changes', severity: 'low', status: 'resolved', category: 'Monitoring', createdAt: '2026-11-11' },
  { id: 'DEMO-105', title: 'Review third-party action permissions', severity: 'medium', status: 'open', category: 'Configuration', file: '.github/workflows/codeql.yml', createdAt: '2026-11-09' },
];

function readStoredIssues(): SecurityIssue[] {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (!saved) return demoIssues;
    const value: unknown = JSON.parse(saved);
    return Array.isArray(value) ? value as SecurityIssue[] : demoIssues;
  } catch { return demoIssues; }
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function severity(value: unknown, fallback: Severity = 'medium'): Severity {
  const normalized = String(value ?? '').toLowerCase();
  if (['critical', 'blocker', 'fatal'].some((part) => normalized.includes(part))) return 'critical';
  if (['high', 'error', 'important'].some((part) => normalized.includes(part))) return 'high';
  if (['medium', 'moderate', 'warning'].some((part) => normalized.includes(part))) return 'medium';
  if (['low', 'minor'].some((part) => normalized.includes(part))) return 'low';
  if (['info', 'note'].some((part) => normalized.includes(part))) return 'info';
  return fallback;
}

function normalizeIssues(input: unknown): SecurityIssue[] {
  if (!input || typeof input !== 'object') throw new Error('JSON must contain an array of issues, an issues/findings array, npm audit data, or SARIF results.');
  const root = input as Record<string, unknown>;
  if (Array.isArray(input) || Array.isArray(root.issues) || Array.isArray(root.findings)) {
    const entries = (Array.isArray(input) ? input : (root.issues ?? root.findings)) as unknown[];
    return entries.flatMap<SecurityIssue>((entry, index) => {
      if (!entry || typeof entry !== 'object') return [];
      const row = entry as Record<string, unknown>;
      const labels = Array.isArray(row.labels) ? row.labels.map((label) => typeof label === 'string' ? label : (label as Record<string, unknown>)?.name).filter(Boolean) as string[] : [];
      const rawSeverity = row.severity ?? row.security_severity ?? labels.find((label) => /critical|high|medium|moderate|low|info/i.test(label));
      return [{
        id: String(row.id ?? row.number ?? row.ruleId ?? `ISSUE-${index + 1}`),
        title: text(row.title) ?? text(row.name) ?? text(row.message) ?? `Security finding ${index + 1}`,
        severity: severity(rawSeverity, 'medium'),
        status: text(row.status) ?? (row.state === 'closed' ? 'resolved' : 'open'),
        category: text(row.category) ?? text(row.tool) ?? (row.ruleId ? 'Code scanning' : labels[0] ?? 'Imported issue'),
        packageName: text(row.packageName) ?? text(row.package) ?? text(row.module_name),
        file: text(row.file) ?? text(row.path) ?? text(row.location),
        description: text(row.description) ?? text(row.body) ?? text(row.message),
        url: text(row.url) ?? text(row.html_url),
        createdAt: text(row.createdAt) ?? text(row.created_at),
        fixAvailable: typeof row.fixAvailable === 'boolean' ? row.fixAvailable : undefined,
        fixedVersion: text(row.fixedVersion),
      }];
    });
  }

  const audit = root.vulnerabilities as Record<string, unknown> | undefined;
  if (audit && typeof audit === 'object') {
    return Object.entries(audit).flatMap(([name, value]) => {
      const group = value as Record<string, unknown>;
      const items = Array.isArray(group?.via) ? group.via : [];
      return items.filter((item) => typeof item === 'object' && item !== null).map((item, index) => {
        const row = item as Record<string, unknown>;
        return { id: `${name}-${index + 1}`, title: text(row.title) ?? `Vulnerable dependency: ${name}`, severity: severity(group.severity), status: 'open', category: 'Dependency', packageName: name, description: text(row.url) ?? text(row.range), url: text(row.url), fixAvailable: Boolean(group.fixAvailable) };
      });
    });
  }

  if (Array.isArray(root.runs)) {
    const results: SecurityIssue[] = [];
    for (const run of root.runs as Record<string, unknown>[]) {
      const rules = ((run.tool as Record<string, unknown>)?.driver as Record<string, unknown>)?.rules as Record<string, unknown>[] | undefined;
      const ruleMap = new Map((rules ?? []).map((rule) => [String(rule.id), rule]));
      for (const result of (Array.isArray(run.results) ? run.results : []) as Record<string, unknown>[]) {
        const rule = ruleMap.get(String(result.ruleId));
        const location = (result.locations as Record<string, unknown>[] | undefined)?.[0];
        const physical = ((location?.physicalLocation as Record<string, unknown>) ?? {});
        const artifact = physical.artifactLocation as Record<string, unknown> | undefined;
        const region = physical.region as Record<string, unknown> | undefined;
        const level = text(result.level) ?? text(rule?.defaultConfiguration && (rule.defaultConfiguration as Record<string, unknown>).level);
        const ruleProperties = rule?.properties as Record<string, unknown> | undefined;
        const cvssScore = Number(ruleProperties?.['security-severity']);
        const cvssSeverity: Severity | undefined = Number.isFinite(cvssScore) ? cvssScore >= 9 ? 'critical' : cvssScore >= 7 ? 'high' : cvssScore >= 4 ? 'medium' : 'low' : undefined;
        results.push({ id: String(result.ruleId ?? `SARIF-${results.length + 1}`), title: text(result.message && (result.message as Record<string, unknown>).text) ?? String(result.ruleId ?? 'Security finding'), severity: severity(level, cvssSeverity ?? 'medium'), status: 'open', category: 'Code scanning', file: text(artifact?.uri) ? `${String(artifact?.uri)}${region?.startLine ? `:${region.startLine}` : ''}` : undefined, description: text(rule?.shortDescription && (rule.shortDescription as Record<string, unknown>).text) });
      }
    }
    return results;
  }
  throw new Error('Could not find issues in this JSON file. Check the supported formats below.');
}

function Kpi({ label, value, icon: Icon, tone }: { label: string; value: number; icon: typeof Shield; tone: string }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-950"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</span><span className={`rounded-lg p-2 ${tone}`}><Icon size={17} /></span></div><div className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">{value}</div></div>;
}

export default function DevSecOpsDashboard() {
  const [issues, setIssues] = useState<SecurityIssue[]>(readStoredIssues);
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => issues.filter((issue) => {
    const matchesQuery = `${issue.title} ${issue.category} ${issue.file ?? ''} ${issue.packageName ?? ''} ${issue.description ?? ''}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (severityFilter === 'all' || issue.severity === severityFilter) && (statusFilter === 'all' || issue.status.toLowerCase() === statusFilter);
  }).sort((a, b) => severityRank[a.severity] - severityRank[b.severity]), [issues, query, severityFilter, statusFilter]);
  const criticalHigh = issues.filter((item) => item.severity === 'critical' || item.severity === 'high').length;
  const openCount = issues.filter((item) => !['resolved', 'closed', 'fixed'].includes(item.status.toLowerCase())).length;
  const resolvedCount = issues.length - openCount;
  const severityData = (['critical', 'high', 'medium', 'low', 'info'] as Severity[]).map((key) => ({ name: key, value: issues.filter((issue) => issue.severity === key).length, color: severityColors[key] }));
  const categoryData = [...new Set(issues.map((issue) => issue.category))].map((category) => ({ name: category, count: issues.filter((issue) => issue.category === category).length })).sort((a, b) => b.count - a.count).slice(0, 6);

  function save(next: SecurityIssue[]) {
    setIssues(next);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { setError('Browser storage is full. Export your findings before importing more.'); }
  }

  async function importFile(file?: File) {
    if (!file) return;
    setError(''); setNotice('');
    try {
      if (!file.name.toLowerCase().endsWith('.json')) throw new Error('Choose a .json file.');
      const parsed: unknown = JSON.parse(await file.text());
      const next = normalizeIssues(parsed);
      save(next);
      setNotice(`Imported ${next.length} finding${next.length === 1 ? '' : 's'} from ${file.name}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not read this JSON file.'); }
    if (inputRef.current) inputRef.current.value = '';
  }

  function download(name: string, value: unknown) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); URL.revokeObjectURL(url);
  }

  return <main className="min-h-screen bg-slate-50 text-slate-950 dark:bg-slate-950 dark:text-white">
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"><div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 lg:px-8"><a href="/" className="flex items-center gap-3 font-semibold"><span className="rounded-lg bg-lime-400 p-2 text-slate-950"><ShieldCheck size={20} /></span><span>Shopora <span className="text-slate-400">/</span> DevSecOps</span></a><a href="https://github.com/zied42/shopora" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"><GitBranch size={16} /> Repository</a></div></header>
    <div className="mx-auto max-w-7xl px-5 py-9 lg:px-8">
      <section className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end"><div><div className="mb-3 inline-flex items-center gap-2 rounded-full bg-lime-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-lime-900 dark:bg-lime-950 dark:text-lime-300"><Shield size={13} /> Security overview</div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Findings dashboard</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-400">Bring scanner results and GitHub issues together. Explore severity, triage work, and export a clean JSON snapshot.</p></div><div className="flex flex-wrap gap-2"><input ref={inputRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => void importFile(event.target.files?.[0])} /><button onClick={() => inputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-lime-400 dark:text-slate-950 dark:hover:bg-lime-300"><Upload size={16} /> Import JSON</button><button onClick={() => download('shopora-security-findings.json', filtered)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"><ArrowDownToLine size={16} /> Export view</button></div></section>
      {error && <div role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"><AlertTriangle size={17} className="mt-0.5 shrink-0" />{error}<button className="ml-auto" aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}
      {notice && <div role="status" className="mt-5 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-200"><Check size={17} />{notice}<button className="ml-auto" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16} /></button></div>}
      <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Kpi label="Total findings" value={issues.length} icon={Bug} tone="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" /><Kpi label="Critical & high" value={criticalHigh} icon={AlertTriangle} tone="bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" /><Kpi label="Open" value={openCount} icon={Filter} tone="bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" /><Kpi label="Resolved" value={resolvedCount} icon={ShieldCheck} tone="bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" /></section>
      <section className="mt-5 grid gap-5 lg:grid-cols-5"><div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-950 lg:col-span-2"><div className="flex items-center justify-between"><div><h2 className="font-semibold">By severity</h2><p className="mt-1 text-xs text-slate-500">Finding distribution</p></div><CircleHelp size={17} className="text-slate-400" /></div><div className="mt-3 h-56">{issues.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={severityData.filter((d) => d.value)} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={3}>{severityData.filter((d) => d.value).map((entry) => <Cell key={entry.name} fill={entry.color} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer> : <div className="flex h-full items-center justify-center text-sm text-slate-400">Import findings to see the breakdown</div>}</div><div className="flex flex-wrap justify-center gap-x-4 gap-y-2">{severityData.map((item) => <span key={item.name} className="inline-flex items-center gap-1.5 text-xs capitalize text-slate-500"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />{item.name} <b className="text-slate-800 dark:text-slate-200">{item.value}</b></span>)}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-950 lg:col-span-3"><div><h2 className="font-semibold">By category</h2><p className="mt-1 text-xs text-slate-500">Where findings are coming from</p></div><div className="mt-4 h-64">{categoryData.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={categoryData} margin={{ left: -16, right: 8, top: 8, bottom: 12 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-12} textAnchor="end" height={48} /><YAxis allowDecimals={false} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="count" name="Findings" fill="#84cc16" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="flex h-full items-center justify-center text-sm text-slate-400">No categories to chart</div>}</div></div></section>
      <section className="mt-7 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"><div className="flex flex-col gap-4 border-b border-slate-200 p-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold">Issue triage</h2><p className="mt-1 text-xs text-slate-500">Showing {filtered.length} of {issues.length} findings · saved in this browser</p></div><div className="flex flex-wrap gap-2"><label className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search findings" className="w-48 rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-lime-500 dark:border-slate-700 dark:bg-slate-900" /></label><label className="relative"><select value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value)} className="appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-sm dark:border-slate-700 dark:bg-slate-900"><option value="all">All severity</option>{severityData.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" /></label><label className="relative"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-sm dark:border-slate-700 dark:bg-slate-900"><option value="all">All status</option><option value="open">Open</option><option value="in progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select><ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" /></label></div></div>
        {filtered.length ? <div className="divide-y divide-slate-100 dark:divide-slate-800">{filtered.map((issue, index) => <article key={`${issue.id}-${index}`} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white" style={{ backgroundColor: severityColors[issue.severity] }}>{issue.severity}</span><span className="text-xs font-medium text-slate-400">{issue.id}</span><span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{issue.category}</span>{issue.fixAvailable !== undefined && <span className={`rounded-md px-2 py-1 text-[10px] font-medium ${issue.fixAvailable ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>{issue.fixAvailable ? `Fix available${issue.fixedVersion ? `: ${issue.fixedVersion}` : ''}` : 'No fix known'}</span>}</div><h3 className="mt-2 font-medium text-slate-900 dark:text-white">{issue.url ? <a href={issue.url} target="_blank" rel="noreferrer" className="hover:underline">{issue.title}</a> : issue.title}</h3>{issue.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{issue.description}</p>}<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">{issue.packageName && <span>Package: {issue.packageName}</span>}{issue.file && <span className="break-all">{issue.file}</span>}{issue.createdAt && <span>{new Date(issue.createdAt).toLocaleDateString()}</span>}</div></div><label className="shrink-0"><span className="sr-only">Update status for {issue.title}</span><select aria-label={`Update status for ${issue.title}`} value={issue.status.toLowerCase()} onChange={(event) => { const issueIndex = issues.indexOf(issue); save(issues.map((item, i) => i === issueIndex ? { ...item, status: event.target.value } : item)); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium capitalize dark:border-slate-700 dark:bg-slate-900"><option value="open">Open</option><option value="in progress">In progress</option><option value="resolved">Resolved</option></select></label></article>)}</div> : <div className="p-12 text-center"><FileJson2 className="mx-auto text-slate-300" size={30} /><p className="mt-3 font-medium">No findings match these filters</p><p className="mt-1 text-sm text-slate-500">Try another search or import a JSON file.</p></div>}
      </section>
      <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-950"><h2 className="flex items-center gap-2 font-semibold"><FileJson2 size={17} /> Import formats</h2><p className="mt-1 text-sm text-slate-500">Import a JSON array of findings, a GitHub Issues API export, npm audit JSON, or SARIF 2.x. Import replaces the current browser view.</p><pre className="mt-4 overflow-x-auto rounded-lg bg-slate-950 p-4 text-xs leading-5 text-lime-200">{`[\n  {\n    "id": "SEC-001",\n    "title": "Example security finding",\n    "severity": "high",\n    "status": "open",\n    "category": "Dependency",\n    "packageName": "example-package",\n    "description": "Update to a patched version",\n    "url": "https://github.com/owner/repo/issues/1"\n  }\n]`}</pre><div className="mt-4 flex flex-wrap gap-2"><button onClick={() => download('security-issues-template.json', [{ id: 'SEC-001', title: 'Example security finding', severity: 'high', status: 'open', category: 'Dependency', packageName: 'example-package', description: 'Describe the risk and remediation.', url: 'https://github.com/owner/repo/issues/1' }])} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"><ArrowDownToLine size={14} /> Download JSON template</button><button onClick={() => { save(demoIssues); setNotice('Sample findings restored.'); setError(''); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-900"><Bug size={14} /> Restore demo data</button></div><p className="mt-3 text-xs text-slate-400">Imports stay in your browser’s local storage. Nothing is uploaded to the server.</p></section>
    </div>
  </main>;
}
