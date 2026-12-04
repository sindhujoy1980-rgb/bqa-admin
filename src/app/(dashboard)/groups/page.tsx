'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Layers, Plus, Trash2, Pencil, Send, FileText, BookOpen,
  Loader2, Users, X, CheckCircle2, AlertCircle, Upload, RefreshCw, Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getTodayIST } from '@/lib/date';

type GroupMember = {
  id: string;
  name: string;
  phone: string;
  status: string;
  sentToday?: boolean;
};

type CustomGroupView = {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  members: GroupMember[];
  memberCount: number;
  activeCount: number;
  unsentTodayCount: number;
  sentTodayCount: number;
};

type SimpleUser = {
  id: string;
  name: string;
  phone: string;
  status: 'active' | 'inactive' | 'blocked';
  sentToday?: boolean;
};

type DeliverySummary = {
  sentCount: number;
  unsentCount: number;
  totalActiveUsers: number;
};

type SendResultRow = {
  id: string;
  name: string;
  phone: string;
  status: 'sent' | 'failed';
  messageId?: string;
  error?: string;
};

export default function GroupsPage() {
  const [groups, setGroups] = useState<CustomGroupView[]>([]);
  const [users, setUsers] = useState<SimpleUser[]>([]);
  const [deliverySummary, setDeliverySummary] = useState<DeliverySummary>({ sentCount: 0, unsentCount: 0, totalActiveUsers: 0 });
  const [today, setToday] = useState(() => getTodayIST());
  const [loading, setLoading] = useState(true);

  // Create / Edit Group modal
  const [showModal, setShowModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState<CustomGroupView | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  // Send panel state
  const [targetType, setTargetType] = useState<'group' | 'unsent' | 'users'>('group');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [customSendUserIds, setCustomSendUserIds] = useState<string[]>([]);
  const [sendTab, setSendTab] = useState<'quiz_flow' | 'file' | 'reading_reflection'>('quiz_flow');

  // File payload state
  const [mediaType, setMediaType] = useState<'document' | 'image' | 'audio' | 'video'>('document');
  const [fileSource, setFileSource] = useState<'upload' | 'url'>('upload');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('application/pdf');
  const [fileBase64, setFileBase64] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [templateName, setTemplateName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reading / Reflection text state
  const [messageText, setMessageText] = useState('');
  const [loadingReading, setLoadingReading] = useState(false);

  const [sending, setSending] = useState(false);
  const [sendResults, setSendResults] = useState<SendResultRow[]>([]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, uRes] = await Promise.all([
        fetch('/api/groups'),
        fetch('/api/users'),
      ]);
      const [gData, uData] = await Promise.all([gRes.json(), uRes.json()]);
      const loadedGroups: CustomGroupView[] = gData.data || [];
      setGroups(loadedGroups);
      if (gData.today) setToday(gData.today);
      if (gData.deliverySummary) setDeliverySummary(gData.deliverySummary);
      setUsers(uData.data || []);

      setSelectedGroupId(prev => {
        if (prev && loadedGroups.some(g => g.id === prev)) return prev;
        return loadedGroups[0]?.id || '';
      });
    } catch {
      toast.error('Failed to load groups and users');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { void fetchData(); }, 0);
    return () => clearTimeout(t);
  }, [fetchData]);

  const openCreateModal = () => {
    setEditingGroup(null);
    setGroupName('');
    setGroupDesc('');
    setSelectedMemberIds([]);
    setMemberSearch('');
    setShowModal(true);
  };

  const openEditModal = (grp: CustomGroupView) => {
    setEditingGroup(grp);
    setGroupName(grp.name);
    setGroupDesc(grp.description || '');
    setSelectedMemberIds([...grp.memberIds]);
    setMemberSearch('');
    setShowModal(true);
  };

  const toggleMember = (id: string) => {
    setSelectedMemberIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleSaveGroup = async () => {
    if (!groupName.trim()) return toast.error('Group name is required');
    setSavingGroup(true);
    try {
      const url = editingGroup ? `/api/groups/${editingGroup.id}` : '/api/groups';
      const method = editingGroup ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: groupName.trim(),
          description: groupDesc.trim(),
          memberIds: selectedMemberIds,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(editingGroup ? 'Group updated ✅' : 'Custom group created ✅');
        setShowModal(false);
        if (!editingGroup && data.data?.id) {
          setSelectedGroupId(data.data.id);
          setTargetType('group');
        }
        await fetchData();
      } else {
        toast.error(data.error || 'Save failed');
      }
    } catch {
      toast.error('Network error');
    }
    setSavingGroup(false);
  };

  const handleDeleteGroup = async (grp: CustomGroupView) => {
    if (!confirm(`Delete custom group "${grp.name}"? Users themselves will not be deleted.`)) return;
    const res = await fetch(`/api/groups/${grp.id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Group deleted');
      await fetchData();
    } else {
      const d = await res.json();
      toast.error(d.error || 'Delete failed');
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.error('Direct file upload max size is 3 MB. For larger files, switch to "Public URL".');
      return;
    }
    setFileName(file.name);
    setMimeType(file.type || 'application/octet-stream');
    if (file.type.startsWith('image/')) setMediaType('image');
    else if (file.type.startsWith('audio/')) setMediaType('audio');
    else if (file.type.startsWith('video/')) setMediaType('video');
    else setMediaType('document');

    const reader = new FileReader();
    reader.onload = ev => {
      const result = typeof ev.target?.result === 'string' ? ev.target.result : '';
      setFileBase64(result);
    };
    reader.readAsDataURL(file);
  };

  const loadTodaysGospelIntoMessage = async () => {
    setLoadingReading(true);
    try {
      const res = await fetch(`/api/daily-readings?date=${today}`);
      const json = await res.json();
      const r = json.data;
      if (!res.ok || !r) {
        toast.error("Could not load today's Gospel reading.");
        setLoadingReading(false);
        return;
      }
      const gospelRef = r.gospel_ref || r.gospel || "Today's Gospel";
      const lines = [
        `✝️ *${r.liturgical_day || 'Catholic Daily Mass'}* (${today})`,
        `📖 *Gospel: ${gospelRef}*`,
        r.gospel_text ? `\n${r.gospel_text}` : '',
        r.reflection_hi ? `\n🙏 *चिंतन (Reflection):*\n${r.reflection_hi}` : '',
        r.reflection_en ? `\n💡 *Reflection (EN):*\n${r.reflection_en}` : '',
      ].filter(Boolean);
      setMessageText(lines.join('\n').trim());
      toast.success("Loaded today's Gospel & Reflection");
    } catch {
      toast.error("Failed to fetch today's reading");
    }
    setLoadingReading(false);
  };

  const handleSend = async () => {
    if (targetType === 'group' && !selectedGroupId) return toast.error('Select a custom group first');
    if (targetType === 'users' && customSendUserIds.length === 0) return toast.error('Select at least one user');

    setSending(true);
    setSendResults([]);
    const t = toast.loading(
      sendTab === 'quiz_flow'
        ? 'Sending Gospel Reading + Reflection + Flow...'
        : sendTab === 'file'
        ? 'Sending file to WhatsApp...'
        : 'Sending message to WhatsApp...'
    );

    try {
      if (sendTab === 'quiz_flow') {
        const res = await fetch('/api/send-quiz', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: today,
            targetType: targetType === 'unsent' ? 'unsent' : targetType,
            groupId: targetType === 'group' ? selectedGroupId : undefined,
            userIds: targetType === 'users' ? customSendUserIds : undefined,
          }),
        });
        const data = await res.json();
        if (res.ok) {
          toast.success(`✅ Sent to ${data.sent} user(s)! Failed: ${data.failed}`, { id: t, duration: 5000 });
          if (Array.isArray(data.debug)) setSendResults(data.debug);
          await fetchData();
        } else {
          toast.error(data.error || 'Send failed', { id: t });
        }
      } else {
        if (sendTab === 'file') {
          if (fileSource === 'upload' && !fileBase64) {
            toast.error('Choose a file to upload first', { id: t });
            setSending(false);
            return;
          }
          if (fileSource === 'url' && !mediaUrl.trim()) {
            toast.error('Enter a public HTTPS file URL', { id: t });
            setSending(false);
            return;
          }
        }

        const effectiveTarget = targetType === 'unsent' ? 'all_active' : targetType;
        const effectiveUserIds =
          targetType === 'unsent'
            ? users.filter(u => u.status === 'active' && !u.sentToday).map(u => u.id)
            : customSendUserIds;

        const res = await fetch('/api/groups/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetType: targetType === 'unsent' ? 'users' : effectiveTarget,
            groupId: targetType === 'group' ? selectedGroupId : undefined,
            userIds: targetType === 'users' || targetType === 'unsent' ? effectiveUserIds : undefined,
            contentType: sendTab,
            text: messageText,
            caption,
            mediaType,
            mediaUrl: fileSource === 'url' ? mediaUrl.trim() : undefined,
            fileBase64: fileSource === 'upload' ? fileBase64 : undefined,
            fileName: fileSource === 'upload' ? fileName : undefined,
            mimeType: fileSource === 'upload' ? mimeType : undefined,
            templateName: templateName.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (Array.isArray(data.results)) setSendResults(data.results);
        if (res.ok && data.sent > 0) {
          toast.success(`✅ Delivered to ${data.sent}/${data.total} user(s)`, { id: t, duration: 5000 });
        } else {
          toast.error(data.error || `Sent: ${data.sent ?? 0}, Failed: ${data.failed ?? 0}`, { id: t, duration: 5000 });
        }
      }
    } catch {
      toast.error('Network error', { id: t });
    }

    setSending(false);
  };

  const selectedGroup = groups.find(g => g.id === selectedGroupId) || null;
  const activeUsers = users.filter(u => u.status === 'active');
  const unsentActiveUsers = activeUsers.filter(u => !u.sentToday);
  const filteredModalUsers = users.filter(u =>
    u.name.toLowerCase().includes(memberSearch.toLowerCase()) || u.phone.includes(memberSearch)
  );

  return (
    <div style={{ padding: '32px 28px', maxWidth: 1280, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Layers size={22} style={{ color: 'var(--primary-light)' }} />
            Custom Groups &amp; Files
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Organize users into custom WhatsApp groups to send files, daily Gospel readings &amp; reflections, or today&apos;s quiz Flow to new users.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={fetchData} className="btn-ghost" style={{ fontSize: 13 }}>
            <RefreshCw size={13} /> Refresh
          </button>
          <button onClick={openCreateModal} className="btn-primary">
            <Plus size={14} /> New Custom Group
          </button>
        </div>
      </div>

      {/* Unsent New Users Highlight Banner */}
      {deliverySummary.unsentCount > 0 && (
        <div className="glass-card fade-up" style={{
          padding: '14px 18px', marginBottom: 20,
          background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.28)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={16} style={{ color: 'var(--indigo)', flexShrink: 0 }} />
            <div style={{ fontSize: 13, color: 'var(--text)' }}>
              <strong>{deliverySummary.unsentCount} active user(s)</strong> haven&apos;t received today&apos;s ({today}) quiz &amp; reflection yet:
              <span style={{ color: 'var(--text-sub)', marginLeft: 6 }}>
                {unsentActiveUsers.slice(0, 5).map(u => u.name).join(', ')}{unsentActiveUsers.length > 5 ? '…' : ''}
              </span>
            </div>
          </div>
          <button
            className="btn-primary"
            style={{ fontSize: 12.5 }}
            onClick={() => { setTargetType('unsent'); setSendTab('quiz_flow'); }}
          >
            Select Unsent Users →
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 480px', gap: 24, alignItems: 'start' }}>
        {/* Left: Custom Groups List */}
        <div className="glass-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={16} style={{ color: 'var(--indigo)' }} />
              Your Custom Groups ({groups.length})
            </div>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: 50, color: 'var(--text-muted)' }}>
              <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
          ) : groups.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 50, color: 'var(--text-muted)' }}>
              <Layers size={40} style={{ opacity: 0.3, marginBottom: 12 }} />
              <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>No custom groups yet</p>
              <p style={{ fontSize: 12.5, marginBottom: 16 }}>
                Create separate groups (e.g. Youth Choir, New Members, Parish Volunteers) to send files and readings selectively.
              </p>
              <button onClick={openCreateModal} className="btn-primary" style={{ margin: '0 auto' }}>
                <Plus size={14} /> Create First Group
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {groups.map(grp => {
                const isSelected = targetType === 'group' && selectedGroupId === grp.id;
                return (
                  <div
                    key={grp.id}
                    onClick={() => { setTargetType('group'); setSelectedGroupId(grp.id); }}
                    style={{
                      padding: '16px',
                      borderRadius: 12,
                      cursor: 'pointer',
                      background: isSelected ? 'rgba(99,102,241,0.12)' : 'rgba(255,255,255,0.03)',
                      border: `1px solid ${isSelected ? 'var(--indigo)' : 'var(--border)'}`,
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text)', marginBottom: 3 }}>
                          {grp.name}
                        </div>
                        {grp.description && (
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                            {grp.description}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }} onClick={e => e.stopPropagation()}>
                        <button className="btn-ghost" onClick={() => openEditModal(grp)} style={{ fontSize: 11.5, padding: '4px 9px' }}>
                          <Pencil size={11} /> Edit
                        </button>
                        <button
                          className="btn-ghost"
                          onClick={() => handleDeleteGroup(grp)}
                          style={{ fontSize: 11.5, padding: '4px 9px', color: '#ef4444', borderColor: 'rgba(239,68,68,0.3)' }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                      <span className="badge badge-gospel" style={{ fontSize: 11 }}>
                        👥 {grp.memberCount} member(s)
                      </span>
                      <span className="badge badge-approved" style={{ fontSize: 11 }}>
                        ✅ {grp.sentTodayCount} sent today
                      </span>
                      {grp.unsentTodayCount > 0 && (
                        <span className="badge badge-pending" style={{ fontSize: 11 }}>
                          ⏳ {grp.unsentTodayCount} unsent today
                        </span>
                      )}
                    </div>

                    {grp.members.length > 0 && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {grp.members.slice(0, 8).map(m => (
                          <span key={m.id} style={{
                            fontSize: 11, padding: '2px 8px', borderRadius: 99,
                            background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)',
                            color: m.status === 'active' ? 'var(--text-sub)' : 'var(--text-muted)',
                          }}>
                            {m.name} {m.sentToday ? '✓' : ''}
                          </span>
                        ))}
                        {grp.members.length > 8 && (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>+{grp.members.length - 8} more</span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Send Panel */}
        <div className="glass-card" style={{ padding: 22 }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Send size={15} style={{ color: 'var(--indigo)' }} />
            Send to Group / Users
          </div>

          {/* Target selector */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>
              1. Recipients
            </label>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              {[
                { key: 'group', label: 'Custom Group' },
                { key: 'unsent', label: `New / Unsent (${deliverySummary.unsentCount})` },
                { key: 'users', label: 'Pick Users' },
              ].map(t => (
                <button
                  key={t.key}
                  onClick={() => setTargetType(t.key as typeof targetType)}
                  className={targetType === t.key ? 'btn-primary' : 'btn-ghost'}
                  style={{ flex: 1, fontSize: 12, padding: '7px 8px', justifyContent: 'center' }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {targetType === 'group' && (
              <select
                value={selectedGroupId}
                onChange={e => setSelectedGroupId(e.target.value)}
                className="glass-input"
                style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
              >
                <option value="">-- Select Custom Group --</option>
                {groups.map(g => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.activeCount} active · {g.unsentTodayCount} unsent today)
                  </option>
                ))}
              </select>
            )}

            {targetType === 'unsent' && (
              <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border)', fontSize: 12.5, color: 'var(--text-sub)' }}>
                {unsentActiveUsers.length === 0 ? (
                  'All active users have already received today\'s quiz.'
                ) : (
                  <>
                    Targeting <strong>{unsentActiveUsers.length}</strong> unsent user(s):{' '}
                    {unsentActiveUsers.map(u => u.name).join(', ')}
                  </>
                )}
              </div>
            )}

            {targetType === 'users' && (
              <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10, padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {activeUsers.map(u => {
                  const checked = customSendUserIds.includes(u.id);
                  return (
                    <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, padding: '4px 6px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setCustomSendUserIds(prev => checked ? prev.filter(x => x !== u.id) : [...prev, u.id])}
                      />
                      <span style={{ flex: 1 }}>{u.name} ({u.phone})</span>
                      <span style={{ fontSize: 11, color: u.sentToday ? '#10b981' : '#f59e0b' }}>
                        {u.sentToday ? 'Sent today' : 'Not sent'}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Content Type Tabs */}
          <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>
            2. What to Send
          </label>
          <div style={{ display: 'flex', gap: 4, marginBottom: 14, borderBottom: '1px solid var(--border)' }}>
            {[
              { key: 'quiz_flow', label: 'Quiz + Flow', Icon: Sparkles },
              { key: 'file', label: 'Send File', Icon: FileText },
              { key: 'reading_reflection', label: 'Reading & Text', Icon: BookOpen },
            ].map(({ key, label, Icon }) => (
              <button
                key={key}
                onClick={() => setSendTab(key as typeof sendTab)}
                style={{
                  flex: 1, padding: '8px 6px', background: 'none', border: 'none', cursor: 'pointer',
                  fontSize: 12, fontWeight: sendTab === key ? 700 : 500, fontFamily: 'inherit',
                  color: sendTab === key ? 'var(--indigo)' : 'var(--text-muted)',
                  borderBottom: sendTab === key ? '2px solid var(--indigo)' : '2px solid transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                }}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>

          {/* Tab 1: Quiz + Flow */}
          {sendTab === 'quiz_flow' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.2)', fontSize: 12.5, lineHeight: 1.5, color: 'var(--text-sub)' }}>
                Sends today&apos;s approved <strong>Gospel Reading + Reflection + WhatsApp Quiz Flow</strong> template (`bible_quiz_with_readings`).
                <br />
                Users who already received today&apos;s quiz are automatically skipped so no one receives duplicates.
              </div>
              {targetType === 'group' && selectedGroup && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Group <strong>{selectedGroup.name}</strong>: {selectedGroup.unsentTodayCount} unsent / {selectedGroup.activeCount} active
                </div>
              )}
            </div>
          )}

          {/* Tab 2: File Upload / URL */}
          {sendTab === 'file' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  value={mediaType}
                  onChange={e => setMediaType(e.target.value as typeof mediaType)}
                  className="glass-input"
                  style={{ flex: 1, padding: '8px 10px', fontSize: 12.5 }}
                >
                  <option value="document">📄 Document (PDF/DOCX)</option>
                  <option value="image">🖼️ Image (JPG/PNG)</option>
                  <option value="audio">🎧 Audio (MP3/OGG)</option>
                  <option value="video">🎬 Video (MP4)</option>
                </select>
                <select
                  value={fileSource}
                  onChange={e => setFileSource(e.target.value as typeof fileSource)}
                  className="glass-input"
                  style={{ flex: 1, padding: '8px 10px', fontSize: 12.5 }}
                >
                  <option value="upload">Upload File (&lt;=3 MB)</option>
                  <option value="url">Public HTTPS URL</option>
                </select>
              </div>

              {fileSource === 'upload' ? (
                <div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-ghost"
                    style={{ width: '100%', justifyContent: 'center', fontSize: 12.5 }}
                  >
                    <Upload size={13} />
                    {fileName ? `Selected: ${fileName}` : 'Choose File from Computer'}
                  </button>
                  <input ref={fileInputRef} type="file" onChange={handleFilePick} style={{ display: 'none' }} />
                </div>
              ) : (
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={e => setMediaUrl(e.target.value)}
                  placeholder="https://example.com/bulletin.pdf"
                  className="glass-input"
                  style={{ width: '100%', padding: '9px 12px', fontSize: 12.5 }}
                />
              )}

              <input
                type="text"
                value={caption}
                onChange={e => setCaption(e.target.value)}
                placeholder="Optional caption / file title..."
                className="glass-input"
                style={{ width: '100%', padding: '9px 12px', fontSize: 12.5 }}
              />

              <input
                type="text"
                value={templateName}
                onChange={e => setTemplateName(e.target.value)}
                placeholder="Optional Meta Media Template name (needed if user >24h inactive)"
                className="glass-input"
                style={{ width: '100%', padding: '9px 12px', fontSize: 12 }}
              />

              <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Note: Free-form WhatsApp files deliver immediately to users who interacted in the last 24h (or completed today&apos;s Flow). Outside 24h, Meta requires an approved media template name.
              </div>
            </div>
          )}

          {/* Tab 3: Reading & Reflection / Custom Text */}
          {sendTab === 'reading_reflection' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                onClick={loadTodaysGospelIntoMessage}
                disabled={loadingReading}
                className="btn-ghost"
                style={{ fontSize: 12, justifyContent: 'center' }}
              >
                {loadingReading ? <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> : <BookOpen size={12} />}
                Prefill Today&apos;s Gospel Reading &amp; Reflection
              </button>
              <textarea
                value={messageText}
                onChange={e => setMessageText(e.target.value)}
                placeholder="Leave blank to auto-send today's formatted Gospel Reading & Reflection, or type your custom message..."
                className="glass-input"
                style={{ width: '100%', minHeight: 140, padding: '10px 12px', fontSize: 12.5, resize: 'vertical' }}
              />
            </div>
          )}

          <button
            onClick={handleSend}
            disabled={sending}
            className="btn-primary"
            style={{ width: '100%', justifyContent: 'center', marginTop: 16 }}
          >
            {sending ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={14} />}
            {sendTab === 'quiz_flow'
              ? 'Send Reading + Reflection + Quiz Flow'
              : sendTab === 'file'
              ? 'Send File on WhatsApp'
              : 'Send Reading / Message on WhatsApp'}
          </button>

          {/* Per-user Delivery Result Log */}
          {sendResults.length > 0 && (
            <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                Delivery Report ({sendResults.filter(r => r.status === 'sent').length} sent · {sendResults.filter(r => r.status === 'failed').length} failed)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                {sendResults.map(r => (
                  <div key={r.id || r.phone} style={{
                    padding: '8px 10px', borderRadius: 8, fontSize: 12,
                    background: r.status === 'sent' ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)',
                    border: `1px solid ${r.status === 'sent' ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'}`,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      {r.status === 'sent' ? <CheckCircle2 size={13} style={{ color: '#10b981' }} /> : <AlertCircle size={13} style={{ color: '#ef4444' }} />}
                      <span>{r.name} ({r.phone})</span>
                    </div>
                    {r.error && (
                      <div style={{ fontSize: 11, color: '#ef4444', marginTop: 3 }}>{r.error}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Group Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal-box" style={{ maxWidth: 520 }}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>
                {editingGroup ? `Edit Group: ${editingGroup.name}` : 'Create Custom Group'}
              </div>
              <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                  Group Name *
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={e => setGroupName(e.target.value)}
                  placeholder="e.g. New Members, Choir, Youth Group"
                  className="glass-input"
                  style={{ width: '100%', padding: '9px 12px', fontSize: 13.5 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={groupDesc}
                  onChange={e => setGroupDesc(e.target.value)}
                  placeholder="e.g. Members receiving parish bulletins and files"
                  className="glass-input"
                  style={{ width: '100%', padding: '9px 12px', fontSize: 13 }}
                />
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
                    Select Members ({selectedMemberIds.length} chosen)
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px' }}
                      onClick={() => setSelectedMemberIds(users.map(u => u.id))}>Select All</button>
                    <button type="button" className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px' }}
                      onClick={() => setSelectedMemberIds([])}>Clear</button>
                  </div>
                </div>
                <input
                  type="text"
                  value={memberSearch}
                  onChange={e => setMemberSearch(e.target.value)}
                  placeholder="Search user name or phone..."
                  className="glass-input"
                  style={{ width: '100%', padding: '7px 10px', fontSize: 12.5, marginBottom: 8 }}
                />
                <div style={{ maxHeight: 210, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10, padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {filteredModalUsers.map(u => {
                    const checked = selectedMemberIds.includes(u.id);
                    return (
                      <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>
                        <input type="checkbox" checked={checked} onChange={() => toggleMember(u.id)} />
                        <span style={{ flex: 1, fontWeight: 500 }}>{u.name}</span>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'monospace' }}>{u.phone}</span>
                        {u.status !== 'active' && (
                          <span className="badge badge-rejected" style={{ fontSize: 10 }}>{u.status}</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, paddingTop: 6 }}>
                <button onClick={() => setShowModal(false)} className="btn-ghost" style={{ flex: 1 }}>Cancel</button>
                <button onClick={handleSaveGroup} disabled={savingGroup} className="btn-primary" style={{ flex: 2, justifyContent: 'center' }}>
                  {savingGroup ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Plus size={14} />}
                  {editingGroup ? 'Save Group Changes' : 'Create Group'}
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
