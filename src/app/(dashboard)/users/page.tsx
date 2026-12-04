'use client';

import { useEffect, useState, useRef } from 'react';
import {
  UsersRound, Plus, Upload, Search, Trash2, ToggleLeft, ToggleRight,
  Loader2, X, Phone, User, Globe, Download, Send, Layers, Sparkles, CheckSquare,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getTodayIST } from '@/lib/date';

type GroupRef = { id: string; name: string; memberCount?: number };

type QuizUser = {
  id: string;
  name: string;
  phone: string;
  status: 'active' | 'inactive' | 'blocked';
  language: string;
  joined_date: string;
  last_active: string | null;
  sentToday?: boolean;
  groups?: GroupRef[];
};

export default function UsersPage() {
  const [users, setUsers]               = useState<QuizUser[]>([]);
  const [allGroups, setAllGroups]       = useState<GroupRef[]>([]);
  const [unsentCount, setUnsentCount]   = useState(0);
  const [sentCount, setSentCount]       = useState(0);
  const [today, setToday]               = useState(() => getTodayIST());
  const [loading, setLoading]           = useState(true);
  const [search, setSearch]             = useState('');
  const [groupFilter, setGroupFilter]   = useState('');
  const [showAdd, setShowAdd]           = useState(false);
  const [showBulk, setShowBulk]         = useState(false);
  const [csvText, setCsvText]           = useState('');
  const [bulkGroupId, setBulkGroupId]   = useState('');
  const [importing, setImporting]       = useState(false);
  const [sendingId, setSendingId]       = useState<string | null>(null);
  const [sendingBulk, setSendingBulk]   = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Selection & Group creation / editing
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showGroupCreate, setShowGroupCreate] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Edit single user's groups
  const [editUserGroupsFor, setEditUserGroupsFor] = useState<QuizUser | null>(null);
  const [userGroupDraft, setUserGroupDraft]       = useState<string[]>([]);
  const [savingUserGroups, setSavingUserGroups]   = useState(false);

  // Add user form
  const [form, setForm] = useState({ name: '', phone: '', language: 'hi', groupIds: [] as string[] });
  const [adding, setAdding] = useState(false);

  async function fetchUsers() {
    setLoading(true);
    const res  = await fetch('/api/users');
    const data = await res.json();
    setUsers(data.data || []);
    setAllGroups(data.allGroups || []);
    setUnsentCount(data.unsentActiveCount ?? 0);
    setSentCount(data.sentTodayCount ?? 0);
    if (data.today) setToday(data.today);
    setLoading(false);
  }

  useEffect(() => {
    const t = setTimeout(() => { void fetchUsers(); }, 0);
    return () => clearTimeout(t);
  }, []);

  const filtered = users.filter(u => {
    const matchSearch =
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.phone.includes(search);
    const matchGroup = !groupFilter || (u.groups || []).some(g => g.id === groupFilter);
    return matchSearch && matchGroup;
  });

  async function handleAdd() {
    if (!form.name.trim() || !form.phone.trim()) return toast.error('Name and phone required');
    const phone = form.phone.replace(/\D/g, '');
    if (phone.length < 10) return toast.error('Enter valid phone number');
    setAdding(true);
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: form.name.trim(),
        phone: phone.startsWith('91') ? phone : `91${phone}`,
        language: form.language,
        groupIds: form.groupIds,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      toast.success('User added ✅');
      setForm({ name: '', phone: '', language: 'hi', groupIds: [] });
      setShowAdd(false);
      fetchUsers();
    } else {
      toast.error(data.error || 'Failed to add user');
    }
    setAdding(false);
  }

  async function handleToggle(id: string, current: string) {
    const next = current === 'active' ? 'inactive' : 'active';
    const res = await fetch(`/api/users/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) { toast.success(`User ${next}`); fetchUsers(); }
    else { toast.error('Update failed'); }
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Delete user "${name}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/users/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('User deleted');
      setSelectedIds(prev => prev.filter(x => x !== id));
      fetchUsers();
    } else {
      toast.error('Delete failed');
    }
  }

  async function handleSendToUser(u: QuizUser) {
    setSendingId(u.id);
    const t = toast.loading(`Sending today's Catholic Gospel Reading + Quiz Flow to ${u.name}...`);
    try {
      const res = await fetch('/api/send-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: today, targetType: 'users', userIds: [u.id] }),
      });
      const data = await res.json();
      if (res.ok && data.sent > 0) {
        toast.success(`✅ Sent today's quiz to ${u.name}!`, { id: t });
        fetchUsers();
      } else {
        toast.error(data.error || 'Failed to send quiz', { id: t });
      }
    } catch {
      toast.error('Network error', { id: t });
    }
    setSendingId(null);
  }

  async function handleSendToUnsentOrSelected(userIdsOverride?: string[]) {
    setSendingBulk(true);
    const isSelected = Boolean(userIdsOverride && userIdsOverride.length > 0);
    const t = toast.loading(
      isSelected
        ? `Sending today's quiz to selected user(s)...`
        : `Sending today's quiz to ${unsentCount} unsent active user(s)...`
    );
    try {
      const res = await fetch('/api/send-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: today,
          targetType: isSelected ? 'users' : 'unsent',
          userIds: isSelected ? userIdsOverride : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`✅ Sent to ${data.sent} user(s)!`, { id: t });
        fetchUsers();
      } else {
        toast.error(data.error || 'Send failed', { id: t });
      }
    } catch {
      toast.error('Network error', { id: t });
    }
    setSendingBulk(false);
  }

  async function handleCreateGroupFromSelected() {
    if (!newGroupName.trim()) return toast.error('Group name required');
    setCreatingGroup(true);
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newGroupName.trim(),
        description: newGroupDesc.trim(),
        memberIds: selectedIds,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      toast.success(`Created group "${data.data?.name}" ✅`);
      setShowGroupCreate(false);
      setNewGroupName('');
      setNewGroupDesc('');
      setSelectedIds([]);
      fetchUsers();
    } else {
      toast.error(data.error || 'Failed to create group');
    }
    setCreatingGroup(false);
  }

  function openEditUserGroups(u: QuizUser) {
    setEditUserGroupsFor(u);
    setUserGroupDraft((u.groups || []).map(g => g.id));
  }

  async function handleSaveUserGroups() {
    if (!editUserGroupsFor) return;
    setSavingUserGroups(true);
    const res = await fetch(`/api/users/${editUserGroupsFor.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupIds: userGroupDraft }),
    });
    if (res.ok) {
      toast.success(`Updated groups for ${editUserGroupsFor.name} ✅`);
      setEditUserGroupsFor(null);
      fetchUsers();
    } else {
      toast.error('Failed to update groups');
    }
    setSavingUserGroups(false);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => setCsvText(ev.target?.result as string);
    reader.readAsText(file);
  }

  async function handleBulkImport() {
    if (!csvText.trim()) return toast.error('No CSV data');
    setImporting(true);
    const res = await fetch('/api/users/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv: csvText, groupId: bulkGroupId || undefined }),
    });
    const data = await res.json();
    if (res.ok) {
      toast.success(`✅ Imported ${data.imported} users (${data.skipped} skipped)`);
      setShowBulk(false); setCsvText(''); setBulkGroupId(''); fetchUsers();
    } else {
      toast.error(data.error || 'Import failed');
    }
    setImporting(false);
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const activeCount   = users.filter(u => u.status === 'active').length;
  const inactiveCount = users.filter(u => u.status !== 'active').length;

  return (
    <div className="page-pad" style={{ maxWidth: 1200, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 10 }}>
            <UsersRound size={22} style={{ color: 'var(--primary-light)' }} />
            User Management
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {activeCount} active · {inactiveCount} inactive · {sentCount} sent today · {unsentCount} unsent today
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {unsentCount > 0 && (
            <button onClick={() => handleSendToUnsentOrSelected()} disabled={sendingBulk} className="btn-success" style={{ fontSize: 13 }}>
              {sendingBulk ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Sparkles size={14} />}
              Send Today&apos;s Quiz to {unsentCount} Unsent User(s)
            </button>
          )}
          <button onClick={() => setShowBulk(true)} className="btn-ghost" style={{ fontSize: 13 }}>
            <Upload size={14} /> Bulk Import CSV
          </button>
          <button onClick={() => setShowAdd(true)} className="btn-primary">
            <Plus size={14} /> Add User
          </button>
        </div>
      </div>

      {/* Selected Bulk Bar */}
      {selectedIds.length > 0 && (
        <div className="glass-card fade-up" style={{
          padding: '12px 16px', marginBottom: 16,
          background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.3)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap',
        }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {selectedIds.length} user(s) selected
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => setShowGroupCreate(true)} className="btn-primary" style={{ fontSize: 12.5 }}>
              <Layers size={13} /> Create Custom Group ({selectedIds.length})
            </button>
            <button onClick={() => handleSendToUnsentOrSelected(selectedIds)} disabled={sendingBulk} className="btn-ghost" style={{ fontSize: 12.5 }}>
              <Send size={13} /> Send Today&apos;s Quiz to Selected
            </button>
            <button onClick={() => setSelectedIds([])} className="btn-ghost" style={{ fontSize: 12 }}>Clear</button>
          </div>
        </div>
      )}

      {/* Search + Group Filter */}
      <div className="glass-card" style={{ padding: '12px 16px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
          <Search size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            type="text" placeholder="Search by name or phone…"
            value={search} onChange={e => setSearch(e.target.value)}
            className="glass-input"
            style={{ flex: 1, border: 'none', background: 'transparent', padding: '4px 0', fontSize: 13.5, outline: 'none' }}
          />
          {search && <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2 }}><X size={14} /></button>}
        </div>
        <select
          value={groupFilter}
          onChange={e => setGroupFilter(e.target.value)}
          className="glass-input"
          style={{ padding: '7px 12px', fontSize: 12.5 }}
        >
          <option value="">All Groups ({allGroups.length})</option>
          {allGroups.map(g => (
            <option key={g.id} value={g.id}>{g.name} ({g.memberCount ?? 0})</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="glass-card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={28} style={{ animation: 'spin 1s linear infinite', marginBottom: 12 }} />
              <p>Loading users…</p>
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 60, textAlign: 'center', color: 'var(--text-muted)' }}>
              <UsersRound size={40} style={{ marginBottom: 12, opacity: 0.3 }} />
              <p style={{ fontWeight: 600, marginBottom: 6 }}>{search || groupFilter ? 'No users found' : 'No users yet'}</p>
              <p style={{ fontSize: 13 }}>{search || groupFilter ? 'Try a different filter' : 'Add users individually or bulk import a CSV'}</p>
            </div>
          ) : (
            <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }}>
                    <input
                      type="checkbox"
                      checked={filtered.length > 0 && filtered.every(u => selectedIds.includes(u.id))}
                      onChange={e => setSelectedIds(e.target.checked ? filtered.map(u => u.id) : [])}
                    />
                  </th>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Today&apos;s Quiz</th>
                  <th>Custom Groups</th>
                  <th>Joined</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(u => (
                  <tr key={u.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(u.id)}
                        onChange={() => toggleSelect(u.id)}
                      />
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      {u.name}
                      <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--text-muted)' }}>
                        ({u.language?.toUpperCase() || 'HI'})
                      </span>
                    </td>
                    <td style={{ fontFamily: 'monospace', fontSize: 12.5 }}>{u.phone}</td>
                    <td>
                      <span className={`badge ${u.status === 'active' ? 'badge-approved' : 'badge-rejected'}`}>
                        {u.status === 'active' ? '● Active' : `○ ${u.status}`}
                      </span>
                    </td>
                    <td>
                      {u.status !== 'active' ? (
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>—</span>
                      ) : u.sentToday ? (
                        <span className="badge badge-approved" style={{ fontSize: 11 }}>✅ Sent Today</span>
                      ) : (
                        <button
                          onClick={() => handleSendToUser(u)}
                          disabled={sendingId === u.id}
                          className="btn-primary"
                          style={{ fontSize: 11, padding: '4px 10px' }}
                        >
                          {sendingId === u.id ? <Loader2 size={11} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={11} />}
                          Send Quiz
                        </button>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                        {(u.groups || []).map(g => (
                          <span key={g.id} className="badge badge-gospel" style={{ fontSize: 10 }}>{g.name}</span>
                        ))}
                        <button
                          onClick={() => openEditUserGroups(u)}
                          className="btn-ghost"
                          style={{ fontSize: 10.5, padding: '2px 7px' }}
                        >
                          + Groups
                        </button>
                      </div>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {u.joined_date ? new Date(u.joined_date).toLocaleDateString('en-IN') : '—'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <button onClick={() => handleToggle(u.id, u.status)}
                          title={u.status === 'active' ? 'Deactivate' : 'Activate'}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: u.status === 'active' ? 'var(--green)' : 'var(--text-muted)', padding: 4 }}>
                          {u.status === 'active' ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
                        </button>
                        <button onClick={() => handleDelete(u.id, u.name)}
                          title="Delete"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, transition: 'color 0.15s' }}
                          onMouseEnter={e => (e.currentTarget.style.color = '#ef4444')}
                          onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-muted)')}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      </div>

      {/* CSV template helper */}
      <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
        CSV format: <code style={{ background: 'var(--bg-glass)', padding: '2px 6px', borderRadius: 4 }}>name,phone,language</code> &nbsp;
        Phone: country code + number (e.g. 919993612014) · Language: hi / en
      </div>

      {/* ── Add User Modal ── */}
      {showAdd && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowAdd(false)}>
          <div className="modal-box">
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Add User</div>
              <button onClick={() => setShowAdd(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Full Name *</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <User size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  <input type="text" placeholder="e.g. Rajesh Kumar" value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="glass-input" style={{ flex: 1, padding: '9px 12px', fontSize: 13.5 }} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>WhatsApp Phone *</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Phone size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  <input type="tel" placeholder="e.g. 9993612014 (Indian number)" value={form.phone}
                    onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    className="glass-input" style={{ flex: 1, padding: '9px 12px', fontSize: 13.5 }} />
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>Will be stored as 91XXXXXXXXXX</div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Language</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Globe size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  <select value={form.language} onChange={e => setForm(f => ({ ...f, language: e.target.value }))}
                    className="glass-input" style={{ flex: 1, padding: '9px 12px', fontSize: 13.5 }}>
                    <option value="hi">Hindi (हिंदी)</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>
              {allGroups.length > 0 && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>Add to Custom Groups (optional)</label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {allGroups.map(g => {
                      const checked = form.groupIds.includes(g.id);
                      return (
                        <label key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--border)', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => setForm(f => ({
                              ...f,
                              groupIds: checked ? f.groupIds.filter(x => x !== g.id) : [...f.groupIds, g.id],
                            }))}
                          />
                          {g.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, paddingTop: 8 }}>
                <button onClick={() => setShowAdd(false)} className="btn-ghost" style={{ flex: 1 }}>Cancel</button>
                <button onClick={handleAdd} disabled={adding} className="btn-primary" style={{ flex: 2 }}>
                  {adding ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Plus size={14} />}
                  Add User
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Import Modal ── */}
      {showBulk && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowBulk(false)}>
          <div className="modal-box">
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Bulk Import Users</div>
              <button onClick={() => setShowBulk(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}><X size={18} /></button>
            </div>
            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ padding: 12, background: 'rgba(37,99,235,0.08)', borderRadius: 10, border: '1px solid rgba(37,99,235,0.15)', fontSize: 12.5, color: 'var(--text-sub)' }}>
                <strong>CSV Format (first row = header):</strong><br />
                <code style={{ fontSize: 12 }}>name,phone,language</code><br />
                <code style={{ fontSize: 12 }}>Rajesh Kumar,919993612014,hi</code><br />
                <code style={{ fontSize: 12 }}>Priya Singh,917654321098,en</code>
              </div>

              {allGroups.length > 0 && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                    Assign imported users to Custom Group (optional)
                  </label>
                  <select value={bulkGroupId} onChange={e => setBulkGroupId(e.target.value)}
                    className="glass-input" style={{ width: '100%', padding: '8px 12px', fontSize: 13 }}>
                    <option value="">-- No Group --</option>
                    {allGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
              )}

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                  Upload CSV File or Paste CSV Data
                </label>
                <button onClick={() => fileRef.current?.click()} className="btn-ghost" style={{ width: '100%', justifyContent: 'center', marginBottom: 10 }}>
                  <Upload size={14} /> Choose CSV File
                </button>
                <input ref={fileRef} type="file" accept=".csv" onChange={handleFileChange} style={{ display: 'none' }} />
                <textarea
                  value={csvText} onChange={e => setCsvText(e.target.value)}
                  placeholder="Or paste CSV data here…"
                  className="glass-input"
                  style={{ width: '100%', minHeight: 140, padding: '10px 12px', fontSize: 12.5, resize: 'vertical', fontFamily: 'monospace' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => { setShowBulk(false); setCsvText(''); }} className="btn-ghost" style={{ flex: 1 }}>Cancel</button>
                <button onClick={handleBulkImport} disabled={importing || !csvText.trim()} className="btn-primary" style={{ flex: 2 }}>
                  {importing ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Download size={14} />}
                  Import Users
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Create Group From Selection Modal ── */}
      {showGroupCreate && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowGroupCreate(false)}>
          <div className="modal-box">
            <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Create Custom Group ({selectedIds.length} member(s))</div>
              <button onClick={() => setShowGroupCreate(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
            </div>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <input
                type="text"
                value={newGroupName}
                onChange={e => setNewGroupName(e.target.value)}
                placeholder="Group Name (e.g. Choir, Youth, New Members)"
                className="glass-input"
                style={{ width: '100%', padding: '9px 12px', fontSize: 13.5 }}
              />
              <input
                type="text"
                value={newGroupDesc}
                onChange={e => setNewGroupDesc(e.target.value)}
                placeholder="Description (optional)"
                className="glass-input"
                style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setShowGroupCreate(false)} className="btn-ghost" style={{ flex: 1 }}>Cancel</button>
                <button onClick={handleCreateGroupFromSelected} disabled={creatingGroup} className="btn-primary" style={{ flex: 2, justifyContent: 'center' }}>
                  {creatingGroup ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Layers size={14} />}
                  Create Group
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Edit User Groups Modal ── */}
      {editUserGroupsFor && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setEditUserGroupsFor(null)}>
          <div className="modal-box">
            <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>Groups for {editUserGroupsFor.name}</div>
              <button onClick={() => setEditUserGroupsFor(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={18} /></button>
            </div>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {allGroups.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  No custom groups created yet. Select users above or visit Custom Groups to create one.
                </div>
              ) : (
                allGroups.map(g => {
                  const checked = userGroupDraft.includes(g.id);
                  return (
                    <label key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', cursor: 'pointer', fontSize: 13 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setUserGroupDraft(prev => checked ? prev.filter(x => x !== g.id) : [...prev, g.id])}
                      />
                      <span style={{ flex: 1 }}>{g.name}</span>
                    </label>
                  );
                })
              )}
              <div style={{ display: 'flex', gap: 8, paddingTop: 6 }}>
                <button onClick={() => setEditUserGroupsFor(null)} className="btn-ghost" style={{ flex: 1 }}>Cancel</button>
                <button onClick={handleSaveUserGroups} disabled={savingUserGroups} className="btn-primary" style={{ flex: 2, justifyContent: 'center' }}>
                  {savingUserGroups ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <CheckSquare size={14} />}
                  Save Groups
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
