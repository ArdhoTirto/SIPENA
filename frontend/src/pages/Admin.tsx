import { useState } from 'react';
import Portal from '../components/Portal';
import { UserPlus, X, ShieldCheck, KeyRound } from 'lucide-react';
import { useStore, useApi, ROLE_LABEL, type Role } from '../store';
import { api, type AuditRes, type UserRes } from '../api';
import { Loading, ErrorBox } from '../components/Status';
import { tglFull, jamMenit, cx } from '../lib/format';

const inputCls = 'mb-3 min-h-[46px] w-full rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3.5 text-[14px] outline-none focus:border-[hsl(var(--primary))]';

function UserDialog({ edit, onClose }: { edit: UserRes | null; onClose: (saved?: boolean) => void }) {
  const { notify } = useStore();
  const [name, setName] = useState(edit?.full_name ?? '');
  const [username, setUsername] = useState(edit?.username ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(edit?.role ?? 'kasir');
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim()) { setErr('Nama dan username wajib diisi.'); return; }
    if (!edit && password.length < 6) { setErr('Kata sandi minimal 6 karakter.'); return; }
    if (edit && password && password.length < 6) { setErr('Kata sandi baru minimal 6 karakter.'); return; }
    setSaving(true); setErr(null);
    try {
      if (edit) {
        await api.patch(`/api/users/${edit.id}`, { full_name: name.trim(), role, ...(password ? { password } : {}) });
        notify(`Data ${edit.username} diperbarui.`);
      } else {
        await api.post('/api/users', { username: username.trim().toLowerCase(), full_name: name.trim(), password, role });
        notify(`Pengguna ${username.trim().toLowerCase()} ditambahkan.`);
      }
      onClose(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Portal>
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={edit ? 'Ubah pengguna' : 'Tambah pengguna'}>
      <div className="absolute inset-0 bg-black/40" onClick={() => onClose()} />
      <form onSubmit={submit} className="anim-in relative max-h-[calc(100dvh-2rem)] w-full max-w-[400px] overflow-y-auto rounded-[18px] bg-[hsl(var(--card))] p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <h3 className="text-[18px] font-bold">{edit ? 'Ubah Pengguna' : 'Tambah Pengguna'}</h3>
          <button type="button" onClick={() => onClose()} aria-label="Tutup" className="press grid size-10 place-items-center rounded-[10px] hover:bg-black/[0.05]"><X size={18} /></button>
        </div>
        <label htmlFor="us-name" className="micro-label mb-1.5 block">Nama lengkap</label>
        <input id="us-name" value={name} onChange={e => setName(e.target.value)} placeholder="mis. Kasir 2" className={inputCls} />
        <label htmlFor="us-user" className="micro-label mb-1.5 block">Username</label>
        <input id="us-user" value={username} onChange={e => setUsername(e.target.value)} placeholder="mis. kasir2" disabled={!!edit}
          className={cx(inputCls, edit && 'opacity-60')} />
        <label htmlFor="us-pass" className="micro-label mb-1.5 block">{edit ? 'Reset kata sandi (opsional)' : 'Kata sandi'}</label>
        <input id="us-pass" type="password" value={password} onChange={e => setPassword(e.target.value)}
          placeholder={edit ? 'kosongkan jika tidak diubah' : 'min. 6 karakter'} autoComplete="new-password" className={inputCls} />
        <label htmlFor="us-role" className="micro-label mb-1.5 block">Peran</label>
        <select id="us-role" value={role} onChange={e => setRole(e.target.value as Role)} className={inputCls}>
          {(Object.keys(ROLE_LABEL) as Role[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
        {err && <p role="alert" className="mb-3 rounded-[9px] bg-[hsl(var(--destructive)/0.08)] px-3.5 py-2.5 text-[13px] font-medium text-[hsl(var(--destructive))]">{err}</p>}
        <button type="submit" disabled={saving} className="press min-h-[46px] w-full rounded-[11px] bg-[hsl(var(--primary))] text-[14.5px] font-bold text-white hover:bg-[hsl(214_100%_40%)] disabled:opacity-60">
          {saving ? 'Menyimpan…' : 'Simpan'}
        </button>
      </form>
    </div>
    </Portal>
  );
}

export function Pengguna() {
  const { session, notify } = useStore();
  const users = useApi(() => api.get<UserRes[]>('/api/users'), []);
  const [dialog, setDialog] = useState<false | 'new' | UserRes>(false);

  const toggle = async (u: UserRes) => {
    try {
      await api.patch(`/api/users/${u.id}`, { is_active: !u.is_active });
      notify(`${u.username} ${u.is_active ? 'dinonaktifkan' : 'diaktifkan'}.`);
      users.reload();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Gagal mengubah status.', 'err');
    }
  };

  return (
    <div className="card-surface anim-in overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b hairline p-4 sm:p-5">
        <div>
          <h2 className="text-[16px] font-bold tracking-tight">Pengguna</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Hak akses ditegakkan di backend (RBAC) — menu menyesuaikan peran</p>
        </div>
        <button onClick={() => setDialog('new')}
          className="press flex min-h-[42px] items-center gap-1.5 rounded-[10px] bg-[hsl(var(--primary))] px-4 text-[13.5px] font-bold text-white hover:bg-[hsl(214_100%_40%)]">
          <UserPlus size={15} /> Pengguna
        </button>
      </div>
      {users.error && <div className="p-4"><ErrorBox msg={users.error} onRetry={users.reload} /></div>}
      {!users.data && !users.error && <Loading />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-[13.5px]">
          <thead>
            <tr className="border-b hairline text-left">
              {['Pengguna', 'Username', 'Peran', 'Status', ''].map(h => <th key={h} className="micro-label px-4 py-3 sm:px-5">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[hsl(var(--border))]">
            {(users.data ?? []).map(u => {
              const self = u.username === session?.username;
              return (
                <tr key={u.id} className="transition-colors hover:bg-black/[0.025]">
                  <td className="px-4 py-3 sm:px-5">
                    <span className="flex items-center gap-2.5">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[hsl(var(--secondary))] text-[12px] font-bold uppercase">{u.full_name.slice(0, 1)}</span>
                      <span className="font-medium">{u.full_name}{self && <span className="ml-1.5 text-[11.5px] font-normal text-[hsl(var(--muted-foreground))]">(Anda)</span>}</span>
                    </span>
                  </td>
                  <td className="mono px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5">{u.username}</td>
                  <td className="px-4 py-3 sm:px-5"><span className="rounded-full bg-[hsl(var(--accent))] px-2.5 py-1 text-[11.5px] font-semibold text-[hsl(var(--accent-foreground))]">{ROLE_LABEL[u.role]}</span></td>
                  <td className="px-4 py-3 sm:px-5">
                    <span className={cx('rounded-full px-2.5 py-1 text-[11.5px] font-semibold',
                      u.is_active ? 'bg-[hsl(var(--success)/0.1)] text-[hsl(var(--success))]' : 'bg-[hsl(var(--destructive)/0.08)] text-[hsl(var(--destructive))]')}>
                      {u.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="px-4 py-3 sm:px-5">
                    <span className="flex items-center justify-end gap-2">
                      <button onClick={() => setDialog(u)} aria-label={`Ubah ${u.username}`} title="Ubah / reset kata sandi"
                        className="press grid size-9 place-items-center rounded-[9px] text-[hsl(var(--muted-foreground))] hover:bg-black/[0.05] hover:text-[hsl(var(--primary))]">
                        <KeyRound size={15} />
                      </button>
                      <button onClick={() => toggle(u)} disabled={self}
                        role="switch" aria-checked={u.is_active} aria-label={`${u.is_active ? 'Nonaktifkan' : 'Aktifkan'} ${u.full_name}`}
                        className={cx('press relative h-6 w-11 rounded-full transition-colors disabled:opacity-40', u.is_active ? 'bg-[hsl(var(--success))]' : 'bg-[hsl(140_2%_75%)]')}>
                        <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', u.is_active ? 'left-[22px]' : 'left-0.5')} />
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {dialog !== false && (
        <UserDialog edit={dialog === 'new' ? null : dialog} onClose={saved => { setDialog(false); if (saved) users.reload(); }} />
      )}
    </div>
  );
}

const ACTIONS = ['', 'LOGIN', 'CREATE', 'UPDATE', 'STOCK_IN', 'ADJUST', 'IMPORT', 'RETRAIN'];

export function Audit() {
  const [action, setAction] = useState('');
  const audit = useApi(() => api.get<AuditRes[]>('/api/audit-logs', { limit: 300, action }), [action]);
  return (
    <div className="card-surface anim-in overflow-hidden">
      <div className="flex flex-col gap-3 border-b hairline p-4 sm:flex-row sm:items-center sm:p-5">
        <ShieldCheck size={18} className="hidden text-[hsl(var(--primary))] sm:block" />
        <div className="flex-1">
          <h2 className="text-[16px] font-bold tracking-tight">Log Audit</h2>
          <p className="text-[12.5px] text-[hsl(var(--muted-foreground))]">Setiap aksi penting tercatat: login, transaksi, stok, impor, pelatihan model</p>
        </div>
        <select value={action} onChange={e => setAction(e.target.value)} aria-label="Filter aksi"
          className="min-h-[42px] rounded-[10px] border border-[hsl(var(--input))] bg-[hsl(var(--card))] px-3 text-[13.5px] outline-none focus:border-[hsl(var(--primary))]">
          {ACTIONS.map(a => <option key={a} value={a}>{a || 'Semua aksi'}</option>)}
        </select>
      </div>
      {audit.error && <div className="p-4"><ErrorBox msg={audit.error} onRetry={audit.reload} /></div>}
      {!audit.data && !audit.error && <Loading />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-[13.5px]">
          <thead>
            <tr className="border-b hairline text-left">
              {['Waktu', 'Pengguna', 'Aksi', 'Entitas', 'Detail'].map(h => <th key={h} className="micro-label px-4 py-3 sm:px-5">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[hsl(var(--border))]">
            {(audit.data ?? []).map(a => (
              <tr key={a.id} className="transition-colors hover:bg-black/[0.025]">
                <td className="tnum whitespace-nowrap px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5">{tglFull(a.time)} · {jamMenit(a.time)}</td>
                <td className="px-4 py-3 font-medium sm:px-5">{a.user}</td>
                <td className="mono px-4 py-3 text-[12.5px] sm:px-5"><span className="rounded-[6px] bg-[hsl(var(--secondary))] px-2 py-1">{a.action}</span></td>
                <td className="px-4 py-3 text-[hsl(var(--muted-foreground))] sm:px-5">{a.entity}{a.entity_id ? ` #${a.entity_id}` : ''}</td>
                <td className="max-w-[320px] truncate px-4 py-3 text-[12.5px] text-[hsl(var(--muted-foreground))] sm:px-5" title={a.detail ?? ''}>{a.detail ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
