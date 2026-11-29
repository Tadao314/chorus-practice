// 曲の一覧（U-02・U-03・P1-02）と、船長だけのメンバー管理（U-24・U-25）。

import { useCallback, useEffect, useState } from 'react';
import type { ApiError, MemberInfo, Project, ProjectSummary, Role } from '@chorus/shared';
import { makeId } from '../model/projectStore';
import { errorText, type ApiClient } from '../storage/client';
import * as cache from '../storage/cache';
import { ConfirmDialog, NumberField, Toasts, useToasts } from './common';

const DEFAULT_PARTS = ['ソプラノ', 'アルト', 'テノール', 'バス'];
const fmtDate = (iso: string) => new Date(iso).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const isNetwork = (e: ApiError) => e.code === 'network' || e.code === 'http' || e.code === 'not_json';

export function SongList(p: { client: ApiClient; me: { id: string; name: string; role: Role }; onOpen: (project: Project, offline: boolean) => void; onAuthError: (e: ApiError) => void }) {
  const toasts = useToasts();
  const [songs, setSongs] = useState<ProjectSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<ProjectSummary | null>(null);
  const [members, setMembers] = useState(false);
  const [device, setDevice] = useState(false);
  const [offline, setOffline] = useState(false);
  const fail = (e: ApiError) => { if (e.code === 'bad_key' || e.code === 'revoked') p.onAuthError(e); else toasts.push(errorText(e), 'warn', 6000); };

  const load = useCallback(async () => {
    const r = await p.client.call('listProjects', {});
    if (r.ok) { setSongs(r.data.projects); setOffline(false); return; }
    if (isNetwork(r.error)) {
      // C-06：通信できない時は、この端末に保存した曲だけ出す
      const saved = await cache.listSavedProjects();
      setSongs(saved.map((x) => ({ id: x.project.id, title: x.project.title, version: x.project.version, updatedAt: x.project.updatedAt, updatedBy: x.project.updatedBy })));
      setOffline(true);
    } else fail(r.error);
  }, [p.client]);
  useEffect(() => { void load(); }, [load]);

  const open = async (id: string) => {
    setBusy(true);
    const r = await p.client.call('getProject', { projectId: id });
    setBusy(false);
    if (r.ok) { void cache.saveProject(r.data.project); p.onOpen(r.data.project, false); return; }
    const saved = isNetwork(r.error) ? await cache.loadProject(id) : null;
    if (saved) p.onOpen(saved, true); else fail(r.error);
  };

  const create = async (title: string, bpm: number, num: number, den: 2 | 4 | 8) => {
    setBusy(true);
    const projectId = makeId('p_');
    const r = await p.client.call('createProject', { projectId, title, bpm, timeSig: { num, den } });
    if (!r.ok) { setBusy(false); fail(r.error); return; }
    // パートの見出しを最初から入れておく（名前はあとで変えられる）
    const t = await p.client.call('applyOps', {
      projectId, baseVersion: r.data.project.version,
      ops: DEFAULT_PARTS.map((name, i) => ({ type: 'addTrack' as const, track: { id: makeId('t_'), name, order: i } })),
    });
    setBusy(false);
    setCreating(false);
    p.onOpen(t.ok ? t.data.project : r.data.project, false);
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>コーラス練習</h1>
        <span className="muted">{p.me.name}{p.client.mode === 'local' ? '（お試しモード：サーバーなし・読み込み直すと消えます）' : ''}</span>
        <span className="spacer" />
        {p.me.role === 'admin' && <button onClick={() => setMembers(true)} disabled={offline}>メンバー管理</button>}
        <button onClick={() => setDevice(true)}>この端末</button>
        <button onClick={() => void load()}>更新</button>
        <button className="primary" onClick={() => setCreating(true)} disabled={offline}>＋ 新しい曲</button>
      </header>
      {offline && <div className="notice">通信できないので、この端末に保存した曲だけ出しています。再生はできますが、編集はできません。</div>}
      <div className="songs">
        {songs === null && <p className="muted">読み込んでいます…</p>}
        {songs?.length === 0 && <p className="muted">まだ曲がありません。「＋ 新しい曲」から作ってください。</p>}
        {songs?.map((s) => (
          <div key={s.id} className="song-row">
            <button className="song-open" disabled={busy} onClick={() => void open(s.id)}>
              <span className="song-title">{s.title}</span>
              <span className="muted">{fmtDate(s.updatedAt)}　{s.updatedBy} さんが更新</span>
            </button>
            <button className="danger small" onClick={() => setDel(s)}>削除</button>
          </div>
        ))}
      </div>
      {creating && <NewSongDialog busy={busy} onCancel={() => setCreating(false)} onCreate={create} />}
      {device && <DeviceDialog onClose={() => setDevice(false)} />}
      {members && <MembersDialog client={p.client} meId={p.me.id} onClose={() => setMembers(false)} onError={fail} />}
      <ConfirmDialog open={!!del} title={`「${del?.title}」を消しますか？`} okLabel="消す"
        body="曲のフォルダを船長の Google Drive のゴミ箱へ移します（ゴミ箱からなら戻せます）。"
        onCancel={() => setDel(null)}
        onOk={async () => {
          const s = del!; setDel(null);
          const r = await p.client.call('deleteProject', { projectId: s.id });
          if (r.ok) { toasts.push(`「${s.title}」を消しました。`); void load(); } else fail(r.error);
        }} />
      <Toasts items={toasts.items} />
    </div>
  );
}

function NewSongDialog(p: { busy: boolean; onCancel: () => void; onCreate: (title: string, bpm: number, num: number, den: 2 | 4 | 8) => void }) {
  const [title, setTitle] = useState('');
  const [bpm, setBpm] = useState(120);
  const [num, setNum] = useState(4);
  const [den, setDen] = useState<2 | 4 | 8>(4);
  return (
    <div className="modal-back" onPointerDown={p.onCancel}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="新しい曲" onPointerDown={(e) => e.stopPropagation()}>
        <h2>新しい曲</h2>
        <div className="form">
          <label>曲名 <input autoFocus value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} /></label>
          <label>テンポ <NumberField label="テンポ" value={bpm} min={20} max={300} step={1} width="5em" onCommit={setBpm} /></label>
          <label>拍子
            <select value={num} onChange={(e) => setNum(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}</select> /
            <select value={den} onChange={(e) => setDen(Number(e.target.value) as 2 | 4 | 8)}>{[2, 4, 8].map((n) => <option key={n}>{n}</option>)}</select>
          </label>
          <p className="muted">テンポと拍子はあとから変えられます。ソプラノ・アルト・テノール・バスのトラックが入った状態で始まります（名前は変えられます）。</p>
        </div>
        <div className="modal-actions">
          <button onClick={p.onCancel}>やめる</button>
          <button className="primary" disabled={!title.trim() || p.busy} onClick={() => p.onCreate(title.trim(), bpm, num, den)}>作る</button>
        </div>
      </div>
    </div>
  );
}

function MembersDialog(p: { client: ApiClient; meId: string; onClose: () => void; onError: (e: ApiError) => void }) {
  const [list, setList] = useState<MemberInfo[] | null>(null);
  const [name, setName] = useState('');
  const [made, setMade] = useState<{ name: string; url: string } | null>(null);
  const [revoke, setRevoke] = useState<MemberInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const load = async () => { const r = await p.client.call('listMembers', {}); if (r.ok) setList(r.data.members); else p.onError(r.error); };
  useEffect(() => { void load(); }, []);
  const invite = async () => {
    const r = await p.client.call('createInvite', { name: name.trim() });
    if (!r.ok) { p.onError(r.error); return; }
    // リンクが表示されるのは作った時の1回だけ（U-24）
    const url = r.data.inviteUrl ?? `${location.origin}${location.pathname}#k=${r.data.key}`;
    setMade({ name: r.data.member.name, url }); setName(''); setCopied(false);
    void load();
  };
  return (
    <div className="modal-back" onPointerDown={p.onClose}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label="メンバー管理" onPointerDown={(e) => e.stopPropagation()}>
        <h2>メンバー管理</h2>
        <div className="form row">
          <input value={name} maxLength={40} placeholder="名前（例：アルト 山田）" onChange={(e) => setName(e.target.value)} aria-label="名前" />
          <button className="primary" disabled={!name.trim()} onClick={() => void invite()}>招待リンクを作る</button>
        </div>
        {made && (
          <div className="invite">
            <div><b>{made.name}</b> さんの招待リンク（この画面を閉じると二度と表示されません）</div>
            <input readOnly value={made.url} onFocus={(e) => e.target.select()} aria-label="招待リンク" />
            <button onClick={async () => { try { await navigator.clipboard.writeText(made.url); setCopied(true); } catch { /* 手でコピーしてもらう */ } }}>{copied ? 'コピーしました' : 'コピー'}</button>
          </div>
        )}
        <table className="members">
          <thead><tr><th>名前</th><th>役割</th><th>作った日</th><th /></tr></thead>
          <tbody>
            {list?.map((m) => (
              <tr key={m.id} className={m.revoked ? 'revoked' : ''}>
                <td>{m.name}</td><td>{m.role === 'admin' ? '船長' : 'メンバー'}</td><td>{fmtDate(m.createdAt)}</td>
                <td>{m.revoked ? '取り消し済み' : m.id === p.meId ? '（自分）' : <button className="small danger" onClick={() => setRevoke(m)}>取り消し</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">リンクをなくした人は、取り消してから新しく作ってください（U-25）。</p>
        <div className="modal-actions"><button onClick={p.onClose}>閉じる</button></div>
        <ConfirmDialog open={!!revoke} title={`${revoke?.name} さんの招待を取り消しますか？`} okLabel="取り消す"
          body="そのリンクで登録した端末は、次の通信から何も読めなくなります。"
          onCancel={() => setRevoke(null)}
          onOk={async () => {
            const m = revoke!; setRevoke(null);
            const r = await p.client.call('revokeMember', { memberId: m.id });
            if (r.ok) void load(); else p.onError(r.error);
          }} />
      </div>
    </div>
  );
}

/** C-05：この端末の保存量と「保存した音源を消す」 */
function DeviceDialog(p: { onClose: () => void }) {
  const [u, setU] = useState<Awaited<ReturnType<typeof cache.usage>> | null>(null);
  const [ask, setAsk] = useState(false);
  const load = async () => setU(await cache.usage());
  useEffect(() => { void load(); }, []);
  const mb = (n: number | null) => (n === null ? '不明' : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`);
  return (
    <div className="modal-back" onPointerDown={p.onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="この端末" onPointerDown={(e) => e.stopPropagation()}>
        <h2>この端末に保存した音源</h2>
        {u ? (
          <div className="modal-body">
            <div>音源 {u.assetCount} 個・{mb(u.assetsBytes)}</div>
            <div>このサイト全体の使用量 {mb(u.usage)}（使える量の目安 {mb(u.quota)}）</div>
            <div className="muted">一度受け取った音源は、次からは通信せずに使います。ブラウザの都合で消えることがありますが、その時は自動で取り直します。{u.persisted ? '' : '（この端末では「消さないでほしい」設定が使えませんでした）'}</div>
          </div>
        ) : <div className="modal-body">調べています…</div>}
        <div className="modal-actions">
          <button className="danger" disabled={!u || u.assetCount === 0} onClick={() => setAsk(true)}>保存した音源を消す</button>
          <button onClick={p.onClose}>閉じる</button>
        </div>
        <ConfirmDialog open={ask} title="この端末に保存した音源を消しますか？" okLabel="消す"
          body="曲の中身は消えません。次に曲を開いた時に、音源を受け取り直します（少し時間がかかります）。"
          onCancel={() => setAsk(false)} onOk={async () => { setAsk(false); await cache.clearAssets(); void load(); }} />
      </div>
    </div>
  );
}
