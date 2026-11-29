// いちばん外側：招待リンクの鍵を確かめ（U-01・B-20）、曲の一覧と曲の画面を切り替える。

import { useEffect, useState } from 'react';
import type { ApiError, Project, Role } from '@chorus/shared';
import { GAS_URL } from '../config';
import { errorText, GasClient, LocalClient, type ApiClient } from '../storage/client';
import { forgetKey, inAppBrowser, storedKey, takeKeyFromUrl } from '../storage/session';
import { requestPersist } from '../storage/cache';

import { SongList } from './SongList';
import { SongScreen } from './SongScreen';

type Me = { id: string; name: string; role: Role };
const ME_KEY = 'chorus.me';
const saveMe = (me: Me) => { try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch { /* M-08 */ } };
const savedMe = (): Me | null => { try { return JSON.parse(localStorage.getItem(ME_KEY) ?? 'null') as Me | null; } catch { return null; } };
type State =
  | { kind: 'loading' }
  | { kind: 'needInvite'; reason: string | null }
  | { kind: 'error'; message: string }
  | { kind: 'list'; client: ApiClient; me: Me }
  | { kind: 'song'; client: ApiClient; me: Me; project: Project; offline: boolean };

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const kicked = (e: ApiError) => {
    forgetKey(); // B-22：保存した鍵を消す
    setState({ kind: 'needInvite', reason: e.code === 'revoked' ? 'このリンクは使えなくなりました。船長に新しいリンクをもらってください。' : 'このリンクは使えません。船長に招待リンクをもらってください。' });
  };

  useEffect(() => {
    (async () => {
      let client: ApiClient;
      if (GAS_URL) {
        const key = takeKeyFromUrl() ?? storedKey();
        if (!key) { setState({ kind: 'needInvite', reason: null }); return; }
        client = new GasClient(GAS_URL, () => storedKey() ?? key);
      } else {
        takeKeyFromUrl();
        client = await LocalClient.create(); // お試しモード
      }
      const r = await client.call('ping', {});
      if (r.ok) { saveMe(r.data.me); void requestPersist(); setState({ kind: 'list', client, me: r.data.me }); }
      // 通信できない時は、前に入れた時の名前で一覧へ（保存した曲だけ再生できる。C-06）
      else if ((r.error.code === 'network' || r.error.code === 'http' || r.error.code === 'not_json') && savedMe()) setState({ kind: 'list', client, me: savedMe()! });
      else if (r.error.code === 'bad_key' || r.error.code === 'revoked') kicked(r.error);
      else setState({ kind: 'error', message: errorText(r.error) });
    })();
  }, []);

  switch (state.kind) {
    case 'loading': return <div className="center">読み込んでいます…</div>;
    case 'error': return <div className="center"><p>{state.message}</p><button onClick={() => location.reload()}>もう一度</button></div>;
    case 'needInvite': return <NeedInvite reason={state.reason} />;
    case 'list':
      return <SongList client={state.client} me={state.me} onAuthError={kicked}
        onOpen={(project, offline) => setState({ kind: 'song', client: state.client, me: state.me, project, offline })} />;
    case 'song':
      return <SongScreen key={state.project.id} client={state.client} initial={state.project} me={state.me} offline={state.offline}
        onBack={() => setState({ kind: 'list', client: state.client, me: state.me })} onAuthError={kicked} />;
  }
}

/** U-01：招待リンクなしで開いた時。アプリ内ブラウザなら開き直しを案内する */
function NeedInvite({ reason }: { reason: string | null }) {
  const app = inAppBrowser();
  return (
    <div className="center">
      <h1>コーラス練習</h1>
      <p>{reason ?? '招待リンクから開いてください。'}</p>
      {app && <p className="muted">いま {app} の中で開いています。うまく動かない時は、右上のメニューから「Safari で開く」「ブラウザで開く」を選んでください。</p>}
    </div>
  );
}
