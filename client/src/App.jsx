import React, { useEffect, useState } from 'react';
import { buildClientDraft, getRequestTypeMeta } from './utils/dpdpDrafts.js';

async function api(path, options = {}) {
  const res = await fetch(path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState('board'); // 'board' | 'wizard' | 'policies' | 'account'

  // Auth form state (no email collected)
  const [authMode, setAuthMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  // Dashboard data
  const [requests, setRequests] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [bannerMsg, setBannerMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Client-side wizard state (never sent to backend)
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [customName, setCustomName] = useState('');
  const [customEmail, setCustomEmail] = useState('');
  const [requestType, setRequestType] = useState('CORRECTION_ERASURE_S12');
  const [principalName, setPrincipalName] = useState('');
  const [identifierHint, setIdentifierHint] = useState('');
  const [specificDetails, setSpecificDetails] = useState('');
  const [copiedDraft, setCopiedDraft] = useState(false);

  // Add custom company state
  const [newCompName, setNewCompName] = useState('');
  const [newCompCategory, setNewCompCategory] = useState('Other');
  const [newCompEmail, setNewCompEmail] = useState('');
  const [newCompUrl, setNewCompUrl] = useState('');

  // Policy diff state
  const [activeCompanyId, setActiveCompanyId] = useState('');
  const [policyHistory, setPolicyHistory] = useState(null);

  useEffect(() => {
    api('/api/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  async function loadWorkspace() {
    setErrorMsg('');
    try {
      const [reqRes, compRes] = await Promise.all([
        api('/api/requests'),
        api('/api/policies/companies'),
      ]);
      setRequests(reqRes.requests || []);
      const comps = compRes.companies || [];
      setCompanies(comps);
      if (comps.length > 0) {
        if (!selectedCompanyId) setSelectedCompanyId(comps[0]._id);
        const targetId = activeCompanyId || comps.find((c) => c.slug === 'swiggy')?._id || comps[0]._id;
        setActiveCompanyId(targetId);
        await loadPolicyHistory(targetId);
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function loadPolicyHistory(companyId) {
    if (!companyId) return;
    try {
      const hist = await api(`/api/policies/${companyId}/history`);
      setPolicyHistory(hist);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  useEffect(() => {
    if (user) {
      loadWorkspace();
    }
  }, [user]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setBusy(true);
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setUser(res.user);
      setUsername('');
      setPassword('');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoLogin() {
    setAuthError('');
    setBusy(true);
    try {
      const res = await api('/api/auth/demo', { method: 'POST' });
      setUser(res.user);
      setBannerMsg('Loaded Demo Mode with sample DPDP requests and a Swiggy policy diff.');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await api('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setRequests([]);
    setCompanies([]);
    setPolicyHistory(null);
  }

  const chosenCompany = companies.find((c) => c._id === selectedCompanyId);
  const targetCompanyName = selectedCompanyId === 'custom' ? customName : chosenCompany?.name || '';
  const targetGrievanceEmail =
    selectedCompanyId === 'custom' ? customEmail : chosenCompany?.grievanceEmail || '';

  const draft = buildClientDraft({
    requestType,
    companyName: targetCompanyName,
    grievanceEmail: targetGrievanceEmail,
    principalName,
    identifierHint,
    specificDetails,
  });

  async function handleCopyDraft() {
    await navigator.clipboard.writeText(`Subject: ${draft.subject}\n\n${draft.body}`);
    setCopiedDraft(true);
    setTimeout(() => setCopiedDraft(false), 2000);
  }

  async function handleTrackRequest(markSentNow) {
    setErrorMsg('');
    setBannerMsg('');
    try {
      const payload =
        selectedCompanyId === 'custom'
          ? {
              customCompanyName: customName,
              customGrievanceEmail: customEmail,
              requestType,
              markSentNow,
            }
          : {
              companyId: selectedCompanyId,
              requestType,
              markSentNow,
            };

      const res = await api('/api/requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setRequests((prev) => [res.request, ...prev]);
      setBannerMsg(
        markSentNow
          ? 'Request logged as SENT — 72h ack, 7-working-day resolution, and 90-day DPB timers started.'
          : 'Request logged as DRAFTED (draft text stays local in your browser).'
      );
      setTab('board');
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleStatusChange(reqId, nextStatus) {
    setErrorMsg('');
    try {
      const res = await api(`/api/requests/${reqId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setRequests((prev) => prev.map((r) => (r._id === reqId ? res.request : r)));
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleAddCompany(e) {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await api('/api/policies/companies', {
        method: 'POST',
        body: JSON.stringify({
          name: newCompName,
          category: newCompCategory,
          grievanceEmail: newCompEmail,
          privacyPolicyUrl: newCompUrl,
        }),
      });
      setCompanies((prev) => [...prev, { ...res.company, policyMeta: null }]);
      setNewCompName('');
      setNewCompEmail('');
      setNewCompUrl('');
      setBannerMsg(`Added ${res.company.name} to directory.`);
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleExportAccount() {
    const data = await api('/api/auth/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `privacy-ledger-export-${user.username}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteAccount() {
    await api('/api/auth/account', { method: 'DELETE' });
    setUser(null);
  }

  if (checkingAuth) {
    return <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">Loading...</div>;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <span className="text-xs uppercase tracking-wider text-emerald-400 font-semibold">
              DPDP Act, 2023 • Zero-Email Privacy
            </span>
            <h1 className="text-2xl font-bold mt-1">Privacy Ledger</h1>
            <p className="text-sm text-slate-400 mt-1">
              Generate §11–§13 requests client-side, track statutory deadlines, and monitor privacy policy changes.
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleDemoLogin}
            className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition cursor-pointer"
          >
            {busy ? 'Starting Demo...' : 'Demo Mode'}
          </button>

          <div className="border-t border-slate-800 pt-4">
            <div className="flex gap-2 mb-4 text-sm">
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`px-3 py-1.5 rounded-md cursor-pointer ${
                  authMode === 'login' ? 'bg-slate-800 text-white font-medium' : 'text-slate-400'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`px-3 py-1.5 rounded-md cursor-pointer ${
                  authMode === 'register' ? 'bg-slate-800 text-white font-medium' : 'text-slate-400'
                }`}
              >
                Create Account (No Email)
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. citizen_01"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              {authError && <p className="text-xs text-rose-400">{authError}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium cursor-pointer"
              >
                {authMode === 'login' ? 'Sign In' : 'Register'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="font-bold text-lg tracking-tight">Privacy Ledger</span>
            <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              @{user.username} {user.isDemo ? '• Demo' : ''}
            </span>
          </div>

          <nav className="flex items-center gap-1 text-sm">
            {[
              { id: 'board', label: 'Deadline Board' },
              { id: 'wizard', label: 'Request Wizard' },
              { id: 'policies', label: 'Policy Diffs' },
              { id: 'account', label: 'Export / Delete' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                  tab === item.id ? 'bg-emerald-500 text-slate-950 font-semibold' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="ml-2 px-3 py-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              Logout
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {bannerMsg && (
          <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-700/60 text-emerald-300 text-sm flex justify-between">
            <span>{bannerMsg}</span>
            <button type="button" onClick={() => setBannerMsg('')} className="text-xs underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-700/60 text-rose-300 text-sm">
            {errorMsg}
          </div>
        )}

        {tab === 'board' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold">Statutory Deadline Tracker</h2>
                <p className="text-xs text-slate-400">
                  Tracks 72h acknowledgment, 7-working-day resolution, and 90-day Data Protection Board escalation windows.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('wizard')}
                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                + New DPDP Request
              </button>
            </div>

            {requests.length === 0 ? (
              <div className="p-8 rounded-xl bg-slate-900 border border-slate-800 text-center text-slate-400 text-sm">
                No requests tracked yet. Open the Request Wizard to generate a §11–§13 draft.
              </div>
            ) : (
              <div className="grid gap-4">
                {requests.map((r) => {
                  const compName = r.companyId?.name || r.customCompanyName || 'Custom Company';
                  const flags = r.deadlines?.flags || {};
                  return (
                    <div key={r._id} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-base">{compName}</span>
                          <span className="ml-2 text-xs px-2 py-0.5 rounded bg-slate-800 text-emerald-300">
                            {getRequestTypeMeta(r.requestType).shortLabel}
                          </span>
                          <span className="ml-2 text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {r.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {flags.dpbEscalationReady && (
                            <span className="text-xs px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-700 font-medium">
                              90d DPB Escalation Ready
                            </span>
                          )}
                          {flags.resolutionOverdue && (
                            <span className="text-xs px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700">
                              7-Workday Resolution Overdue
                            </span>
                          )}
                          {flags.ackOverdue && (
                            <span className="text-xs px-2 py-0.5 rounded bg-orange-950 text-orange-300 border border-orange-700">
                              72h Ack Overdue
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-4 gap-2 text-xs text-slate-400 bg-slate-950/70 p-3 rounded-lg">
                        <div>Sent: <span className="text-slate-200">{formatDate(r.sentAt)}</span></div>
                        <div>72h Ack Due: <span className="text-slate-200">{formatDate(r.deadlines?.ackDueAt)}</span></div>
                        <div>7-Day Due: <span className="text-slate-200">{formatDate(r.deadlines?.resolutionDueAt)}</span></div>
                        <div>90d Ceiling: <span className="text-slate-200">{formatDate(r.deadlines?.dpbEscalationAt)}</span></div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {r.status === 'DRAFTED' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(r._id, 'SENT')}
                            className="text-xs px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 cursor-pointer"
                          >
                            Mark Sent (Start Timers)
                          </button>
                        )}
                        {r.status === 'SENT' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(r._id, 'ACKNOWLEDGED')}
                            className="text-xs px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 cursor-pointer"
                          >
                            Log Acknowledgment
                          </button>
                        )}
                        {r.status !== 'RESOLVED' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(r._id, 'RESOLVED')}
                            className="text-xs px-3 py-1.5 rounded-md bg-emerald-900/60 hover:bg-emerald-800/60 text-emerald-200 cursor-pointer"
                          >
                            Mark Resolved
                          </button>
                        )}
                        {r.status !== 'RESOLVED' && r.status !== 'ESCALATED_DPB' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(r._id, 'ESCALATED_DPB')}
                            className="text-xs px-3 py-1.5 rounded-md bg-rose-900/60 hover:bg-rose-800/60 text-rose-200 cursor-pointer"
                          >
                            Mark Escalated to DPB
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === 'wizard' && (
          <section className="grid lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
              <h2 className="text-lg font-semibold">Client-Side Statutory Request Wizard</h2>
              <p className="text-xs text-slate-400">
                Draft text is generated locally in your browser and never transmitted to the server.
              </p>

              <div>
                <label className="block text-xs text-slate-400 mb-1">DPDP Provision</label>
                <select
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                >
                  <option value="ACCESS_S11">Section 11 — Right to Access Data Summary</option>
                  <option value="CORRECTION_ERASURE_S12">Section 12 — Correction & Erasure</option>
                  <option value="GRIEVANCE_S13">Section 13 — Grievance Redressal</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Organization</label>
                <select
                  value={selectedCompanyId}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                >
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.grievanceEmail})
                    </option>
                  ))}
                  <option value="custom">+ Custom Company</option>
                </select>
              </div>

              {selectedCompanyId === 'custom' && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Company Name</label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Grievance / DPO Email</label>
                    <input
                      type="email"
                      value={customEmail}
                      onChange={(e) => setCustomEmail(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Your Name (Local Draft Only)</label>
                  <input
                    type="text"
                    value={principalName}
                    onChange={(e) => setPrincipalName(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Account / Phone Ref (Local Only)</label>
                  <input
                    type="text"
                    value={identifierHint}
                    onChange={(e) => setIdentifierHint(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Specific Notes (Local Draft Only)</label>
                <textarea
                  rows={3}
                  value={specificDetails}
                  onChange={(e) => setSpecificDetails(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <a
                  href={draft.mailtoUrl}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm"
                >
                  Open in Email Client
                </a>
                <button
                  type="button"
                  onClick={handleCopyDraft}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm cursor-pointer"
                >
                  {copiedDraft ? 'Copied!' : 'Copy Draft'}
                </button>
                <button
                  type="button"
                  onClick={() => handleTrackRequest(true)}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium cursor-pointer"
                >
                  Log as Sent & Start Timers
                </button>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="text-xs text-slate-400">Live Preview (Client-Side)</div>
              <div className="text-sm font-semibold text-emerald-300">Subject: {draft.subject}</div>
              <pre className="whitespace-pre-wrap text-xs text-slate-200 bg-slate-950 p-4 rounded-lg border border-slate-800 overflow-auto max-h-[440px]">
                {draft.body}
              </pre>
            </div>
          </section>
        )}

        {tab === 'policies' && (
          <section className="grid lg:grid-cols-3 gap-6">
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                <h2 className="text-base font-semibold">Monitored & Directory Companies</h2>
                <div className="space-y-1.5 max-h-72 overflow-auto">
                  {companies.map((c) => (
                    <button
                      key={c._id}
                      type="button"
                      onClick={() => {
                        setActiveCompanyId(c._id);
                        loadPolicyHistory(c._id);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg text-sm cursor-pointer ${
                        activeCompanyId === c._id ? 'bg-slate-800 text-emerald-300 font-medium' : 'hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{c.name}</span>
                        {c.isCurated && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400">
                            Curated
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400">{c.grievanceEmail}</div>
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleAddCompany} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2.5">
                <h3 className="text-sm font-semibold">Add Company to Directory</h3>
                <input
                  type="text"
                  required
                  placeholder="Company name"
                  value={newCompName}
                  onChange={(e) => setNewCompName(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm"
                />
                <select
                  value={newCompCategory}
                  onChange={(e) => setNewCompCategory(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm"
                >
                  <option value="Fintech">Fintech</option>
                  <option value="E-Commerce">E-Commerce</option>
                  <option value="Food & Quick Commerce">Food & Quick Commerce</option>
                  <option value="Telecom">Telecom</option>
                  <option value="EdTech">EdTech</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  type="email"
                  required
                  placeholder="Grievance / DPO email"
                  value={newCompEmail}
                  onChange={(e) => setNewCompEmail(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm"
                />
                <input
                  type="url"
                  placeholder="Privacy policy URL (optional)"
                  value={newCompUrl}
                  onChange={(e) => setNewCompUrl(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm cursor-pointer"
                >
                  Save Company
                </button>
              </form>
            </div>

            <div className="lg:col-span-2 p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
              {!policyHistory ? (
                <div className="text-sm text-slate-400">Select a company to view policy snapshots and diffs.</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold">{policyHistory.company.name} — Policy History</h2>
                      <p className="text-xs text-slate-400">
                        Snapshots stored: {policyHistory.snapshots.length} • Last check:{' '}
                        {formatDate(policyHistory.company.lastCheckedAt)}
                      </p>
                    </div>
                  </div>

                  {policyHistory.diffs.length === 0 ? (
                    <div className="p-4 rounded-lg bg-slate-950 text-xs text-slate-400">
                      {policyHistory.snapshots.length === 0
                        ? 'No policy snapshots recorded yet.'
                        : 'Only 1 unique policy hash recorded so far (no changes since initial snapshot).'}
                    </div>
                  ) : (
                    policyHistory.diffs.map((d, idx) => (
                      <div key={idx} className="space-y-2">
                        <div className="text-xs text-slate-400">
                          Diff: {formatDate(d.fromDate)} → {formatDate(d.toDate)}
                        </div>
                        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs overflow-auto max-h-96 space-y-0.5">
                          {d.changes.map((part, i) => {
                            const cls = part.added
                              ? 'bg-emerald-950/80 text-emerald-300'
                              : part.removed
                              ? 'bg-rose-950/80 text-rose-300 line-through'
                              : 'text-slate-400';
                            return (
                              <div key={i} className={`px-2 py-0.5 whitespace-pre-wrap ${cls}`}>
                                {part.added ? '+ ' : part.removed ? '- ' : '  '}
                                {part.value}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </section>
        )}

        {tab === 'account' && (
          <section className="max-w-xl p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
            <h2 className="text-lg font-semibold">Data Portability & Account Deletion</h2>
            <p className="text-xs text-slate-400">
              Download all your account and request records as JSON, or permanently delete your account and associated requests.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleExportAccount}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm cursor-pointer"
              >
                Export JSON
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="px-4 py-2 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-700 text-rose-200 text-sm cursor-pointer"
              >
                Delete Account Permanently
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}