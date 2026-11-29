// コーラス練習ソフト 受付窓口（自動生成。直接書き換えず gas/src を直して npm run build:gas）
"use strict";
var Chorus = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/main.ts
  var main_exports = {};
  __export(main_exports, {
    dailyCleanup: () => dailyCleanup,
    doGet: () => doGet,
    doPost: () => doPost,
    newAdminLink: () => newAdminLink,
    setup: () => setup
  });

  // ../shared/src/types.ts
  var BPM_MIN = 20;
  var BPM_MAX = 300;
  var TIME_SIG_NUM_MIN = 1;
  var TIME_SIG_NUM_MAX = 32;

  // ../shared/src/applyOps.ts
  var NAME_MAX = 100;
  var OpError = class extends Error {
    constructor(reason, message) {
      super(message);
      this.reason = reason;
    }
  };
  var fail = (reason, message) => {
    throw new OpError(reason, message);
  };
  function cleanName(name) {
    if (typeof name !== "string") return fail("invalid", "名前が文字ではありません");
    const t = name.trim();
    if (!t) return fail("invalid", "名前が空です");
    if (t.length > NAME_MAX) return fail("invalid", `名前は${NAME_MAX}文字までです`);
    return t;
  }
  function finite(x, what) {
    if (typeof x !== "number" || !Number.isFinite(x)) return fail("invalid", `${what}が数ではありません`);
    return x;
  }
  function validId(id2, what) {
    if (typeof id2 !== "string" || !/^[\w-]{1,64}$/.test(id2)) return fail("invalid", `${what}のidが不正です`);
    return id2;
  }
  function findClip(p, clipId) {
    var _a;
    return (_a = p.clips.find((c) => c.id === clipId)) != null ? _a : fail("not_found", `クリップ ${clipId} がありません`);
  }
  function requireTrack(p, trackId) {
    var _a;
    return (_a = p.tracks.find((t) => t.id === trackId)) != null ? _a : fail("not_found", `トラック ${trackId} がありません`);
  }
  function applyOne(p, op, ctx) {
    var _a, _b, _c, _d, _e;
    const touch = (c) => {
      c.updatedAt = ctx.now;
      c.updatedBy = ctx.memberName;
    };
    switch (op.type) {
      case "addTrack": {
        const id2 = validId((_a = op.track) == null ? void 0 : _a.id, "トラック");
        if (p.tracks.some((t) => t.id === id2)) fail("duplicate_id", `トラック ${id2} はもうあります`);
        const name = cleanName(op.track.name);
        const order = finite(op.track.order, "並び順");
        p.tracks.push({ id: id2, name, order });
        return;
      }
      case "renameTrack": {
        const name = cleanName(op.name);
        requireTrack(p, op.trackId).name = name;
        return;
      }
      case "reorderTracks": {
        if (!Array.isArray(op.trackIds)) fail("invalid", "trackIds が配列ではありません");
        const known = op.trackIds.filter((id2, i) => p.tracks.some((t) => t.id === id2) && op.trackIds.indexOf(id2) === i);
        if (known.length === 0) fail("not_found", "並べ替えるトラックがありません");
        const rest = sortTracks(p.tracks).filter((t) => !known.includes(t.id)).map((t) => t.id);
        [...known, ...rest].forEach((id2, i) => {
          requireTrack(p, id2).order = i;
        });
        return;
      }
      case "deleteTrack": {
        requireTrack(p, op.trackId);
        p.tracks = p.tracks.filter((t) => t.id !== op.trackId);
        p.clips = p.clips.filter((c) => c.trackId !== op.trackId);
        return;
      }
      case "addClip": {
        const c = op.clip;
        const id2 = validId(c == null ? void 0 : c.id, "クリップ");
        if (p.clips.some((x) => x.id === id2)) fail("duplicate_id", `クリップ ${id2} はもうあります`);
        requireTrack(p, c.trackId);
        const asset = (_b = p.assets.find((a) => a.id === c.assetId)) != null ? _b : fail("not_found", `音源 ${c.assetId} がありません`);
        if (asset.state !== "ready") fail("invalid", "音源のアップロードが終わっていません");
        const clip = {
          id: id2,
          trackId: c.trackId,
          assetId: c.assetId,
          startSec: finite(c.startSec, "開始位置"),
          locked: !!c.locked,
          name: cleanName(c.name),
          updatedAt: ctx.now,
          updatedBy: ctx.memberName
        };
        p.clips.push(clip);
        return;
      }
      case "moveClip": {
        const startSec = finite(op.startSec, "開始位置");
        const c = findClip(p, op.clipId);
        if (c.locked) fail("locked", "ロック中のクリップは動かせません");
        if (op.trackId !== void 0) requireTrack(p, op.trackId);
        c.startSec = startSec;
        if (op.trackId !== void 0) c.trackId = op.trackId;
        touch(c);
        return;
      }
      case "setClipLock": {
        const c = findClip(p, op.clipId);
        c.locked = !!op.locked;
        touch(c);
        return;
      }
      case "renameClip": {
        const name = cleanName(op.name);
        const c = findClip(p, op.clipId);
        c.name = name;
        touch(c);
        return;
      }
      case "deleteClip": {
        findClip(p, op.clipId);
        p.clips = p.clips.filter((c) => c.id !== op.clipId);
        return;
      }
      case "setTempo": {
        const bpm = finite(op.bpm, "テンポ");
        if (bpm < BPM_MIN || bpm > BPM_MAX) fail("invalid", `テンポは${BPM_MIN}〜${BPM_MAX}です`);
        p.bpm = bpm;
        return;
      }
      case "setTimeSig": {
        const num = (_c = op.timeSig) == null ? void 0 : _c.num, den = (_d = op.timeSig) == null ? void 0 : _d.den;
        if (!Number.isInteger(num) || num < TIME_SIG_NUM_MIN || num > TIME_SIG_NUM_MAX) fail("invalid", `拍子の分子は${TIME_SIG_NUM_MIN}〜${TIME_SIG_NUM_MAX}の整数です`);
        if (den !== 2 && den !== 4 && den !== 8) fail("invalid", "拍子の分母は2・4・8です");
        p.timeSig = { num, den };
        return;
      }
      case "renameProject": {
        p.title = cleanName(op.title);
        return;
      }
      case "setOnset": {
        const a = (_e = p.assets.find((x) => x.id === op.assetId)) != null ? _e : fail("not_found", `音源 ${op.assetId} がありません`);
        if (op.onsetSec !== null) {
          const s = finite(op.onsetSec, "立ち上がり");
          if (s < 0 || s > a.frames / a.sampleRate) fail("invalid", "立ち上がりが音源の外です");
        }
        a.onsetSec = op.onsetSec;
        return;
      }
      default: {
        const t = op;
        fail("invalid", `知らない操作です: ${t.type}`);
      }
    }
  }
  function cloneProject(p) {
    return JSON.parse(JSON.stringify(p));
  }
  function applyOps(project, ops, ctx) {
    let draft = cloneProject(project);
    const failed = [];
    let applied = 0;
    ops.forEach((op, index) => {
      const trial = cloneProject(draft);
      try {
        applyOne(trial, op, ctx);
        draft = trial;
        applied++;
      } catch (e) {
        if (e instanceof OpError) failed.push({ index, op, reason: e.reason, message: e.message });
        else failed.push({ index, op, reason: "invalid", message: String(e) });
      }
    });
    if (applied > 0) {
      draft.updatedAt = ctx.now;
      draft.updatedBy = ctx.memberName;
    }
    return { project: draft, failed, applied };
  }
  function sortTracks(tracks) {
    return [...tracks].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  // ../shared/src/model.ts
  function emptyProject(args) {
    var _a;
    return {
      id: args.id,
      title: args.title,
      version: 1,
      bpm: args.bpm,
      timeSig: (_a = args.timeSig) != null ? _a : { num: 4, den: 4 },
      tracks: [],
      clips: [],
      assets: [],
      updatedAt: args.now,
      updatedBy: args.memberName
    };
  }

  // ../shared/src/api.ts
  var WRITE_ACTIONS = /* @__PURE__ */ new Set(["applyOps", "createProject", "commitAsset", "deleteProject", "beginAsset", "createInvite", "revokeMember"]);
  var ADMIN_ACTIONS = /* @__PURE__ */ new Set(["createInvite", "listMembers", "revokeMember"]);

  // ../shared/src/drive.ts
  var DRIVE_CHUNK_BYTES = 8 * 1024 * 1024;
  var DRIVE_MAX_BYTES = 300 * 1e3 * 1e3;

  // src/backend.ts
  var BusyError = class extends Error {
  };

  // src/core.ts
  var ApiFail = class extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  };
  var fail2 = (code, message) => {
    throw new ApiFail(code, message);
  };
  var MEMBERS = "MEMBERS";
  var SUMMARY = (id2) => "P_" + id2;
  var MAX_WAV_BYTES = 200 * 1e3 * 1e3;
  var PART_BYTES = 8 * 1024 * 1024;
  var STALE_MS = 24 * 60 * 60 * 1e3;
  var projectDir = (id2) => ["projects", id2];
  var projectFile = (id2) => ["projects", id2, "project.json"];
  var assetDir = (pid, aid) => ["projects", pid, "assets", aid];
  var partName = (i) => `part-${String(i).padStart(3, "0")}.bin`;
  var ID_RE = /^[\w-]{1,64}$/;
  function id(x, what) {
    if (typeof x !== "string" || !ID_RE.test(x)) fail2("bad_request", `${what} が不正です`);
    return x;
  }
  function loadMembers(b) {
    var _a;
    try {
      return JSON.parse((_a = b.getProp(MEMBERS)) != null ? _a : "[]");
    } catch {
      return [];
    }
  }
  function saveMembers(b, ms) {
    b.setProp(MEMBERS, JSON.stringify(ms));
  }
  function sameText(a, c) {
    if (a.length !== c.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ c.charCodeAt(i);
    return d === 0;
  }
  function authenticate(b, key) {
    if (typeof key !== "string" || key.length < 32) fail2("bad_key", "招待リンクから開いてください");
    const h = b.sha256Hex(key);
    let found = null;
    for (const m of loadMembers(b)) if (sameText(m.keyHash, h)) found = m;
    if (!found) return fail2("bad_key", "このリンクは使えません");
    if (found.revoked) fail2("revoked", "このリンクは使えなくなりました。船長に新しいリンクをもらってください");
    return { id: found.id, name: found.name, role: found.role };
  }
  function newMember(b, name, role) {
    const key = (b.randomId() + b.randomId()).replace(/-/g, "");
    const m = { id: "m_" + b.randomId().replace(/-/g, "").slice(0, 12), name, role, createdAt: b.now(), revoked: false, keyHash: b.sha256Hex(key) };
    const ms = loadMembers(b);
    ms.push(m);
    saveMembers(b, ms);
    const { keyHash: _k, ...info } = m;
    void _k;
    return { member: info, key };
  }
  function inviteUrl(b, key) {
    const app = b.getProp("APP_URL");
    return app ? `${app.replace(/#.*$/, "")}#k=${key}` : null;
  }
  function readProject(b, pid) {
    const t = b.readText(projectFile(pid));
    if (!t) return fail2("not_found", "この曲はありません");
    return JSON.parse(t);
  }
  function writeProject(b, p) {
    b.writeText(projectFile(p.id), JSON.stringify(p));
    const s = { id: p.id, title: p.title, version: p.version, updatedAt: p.updatedAt, updatedBy: p.updatedBy };
    b.setProp(SUMMARY(p.id), JSON.stringify(s));
  }
  function summaries(b) {
    return b.propKeys().filter((k) => k.startsWith("P_")).flatMap((k) => {
      try {
        return [JSON.parse(b.getProp(k))];
      } catch {
        return [];
      }
    }).sort((x, y) => x.updatedAt < y.updatedAt ? 1 : -1);
  }
  function bump(p, me, now) {
    return { ...p, version: p.version + 1, updatedAt: now, updatedBy: me.name };
  }
  var handlers = {
    ping: (_a, me, b) => ({ serverTime: b.now(), me }),
    listProjects: (_a, _me, b) => ({ projects: summaries(b) }),
    createProject: (a, me, b) => {
      const pid = id(a.projectId, "projectId");
      if (b.readText(projectFile(pid))) fail2("bad_request", "同じ id の曲があります");
      const base = emptyProject({ id: pid, title: "x", bpm: 120, now: b.now(), memberName: me.name });
      const r = applyOps(base, [
        { type: "renameProject", title: a.title },
        { type: "setTempo", bpm: a.bpm },
        { type: "setTimeSig", timeSig: a.timeSig }
      ], { memberName: me.name, now: b.now() });
      if (r.failed.length) fail2("bad_request", r.failed[0].message);
      const p = { ...r.project, version: 1 };
      writeProject(b, p);
      return { project: p };
    },
    getProject: (a, _me, b) => ({ project: readProject(b, id(a.projectId, "projectId")) }),
    getVersion: (a, _me, b) => {
      const raw = b.getProp(SUMMARY(id(a.projectId, "projectId")));
      if (!raw) return fail2("not_found", "この曲はありません");
      const s = JSON.parse(raw);
      return { version: s.version, updatedAt: s.updatedAt, updatedBy: s.updatedBy };
    },
    applyOps: (a, me, b) => {
      if (!Array.isArray(a.ops)) fail2("bad_request", "ops がありません");
      const p = readProject(b, id(a.projectId, "projectId"));
      const now = b.now();
      const r = applyOps(p, a.ops, { memberName: me.name, now });
      if (r.applied === 0) return { project: p, failed: r.failed };
      const next = bump(r.project, me, now);
      writeProject(b, next);
      return { project: next, failed: r.failed };
    },
    deleteProject: (a, _me, b) => {
      const pid = id(a.projectId, "projectId");
      readProject(b, pid);
      b.trash(projectDir(pid));
      b.deleteProp(SUMMARY(pid));
      return {};
    },
    beginAsset: (a, me, b) => {
      const pid = id(a.projectId, "projectId");
      const p = readProject(b, pid);
      const m = a.meta;
      if (!m || typeof m.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(m.sha256)) fail2("bad_request", "sha256 が不正です");
      if (!(m.bytes > 0) || m.bytes > MAX_WAV_BYTES) fail2("too_large", "変換後の大きさは200MBまでです");
      if (m.partCount !== Math.ceil(m.bytes / PART_BYTES)) fail2("bad_request", "partCount が合いません");
      if (m.channels !== 1 && m.channels !== 2) fail2("bad_request", "channels が不正です");
      const same = p.assets.find((x) => x.sha256 === m.sha256 && x.state === "ready");
      if (same) return { assetId: same.id, existing: true };
      const aid = "a_" + b.randomId().replace(/-/g, "").slice(0, 16);
      const pending = { meta: m, createdAt: b.now(), createdBy: me.name };
      b.writeText([...assetDir(pid, aid), "meta.json"], JSON.stringify(pending));
      return { assetId: aid, existing: false };
    },
    putPart: (a, _me, b) => {
      const pid = id(a.projectId, "projectId"), aid = id(a.assetId, "assetId");
      const pending = readPending(b, pid, aid);
      if (!Number.isInteger(a.index) || a.index < 0 || a.index >= pending.meta.partCount) fail2("bad_request", "index が範囲外です");
      if (typeof a.base64 !== "string") fail2("bad_request", "base64 がありません");
      const path = [...assetDir(pid, aid), partName(a.index)];
      const have = b.blobInfo(path);
      if (have && have.sha256 === a.sha256) return { bytes: have.size, skipped: true };
      const saved = b.putBase64(path, a.base64);
      if (saved.sha256 !== a.sha256) fail2("bad_request", "パーツの中身が途中で変わりました。もう一度送ってください");
      return { bytes: saved.size, skipped: false };
    },
    commitAsset: (a, me, b) => {
      var _a;
      const pid = id(a.projectId, "projectId"), aid = id(a.assetId, "assetId");
      const p = readProject(b, pid);
      let asset = (_a = p.assets.find((x) => x.id === aid)) != null ? _a : null;
      if (!asset) {
        const pending = readPending(b, pid, aid);
        const parts = [];
        let total = 0;
        for (let i = 0; i < pending.meta.partCount; i++) {
          const info = b.blobInfo([...assetDir(pid, aid), partName(i)]);
          if (!info) return fail2("incomplete", `パーツ ${i} がまだ届いていません`);
          parts.push({ index: i, driveFileId: info.id, bytes: info.size });
          total += info.size;
        }
        if (total !== pending.meta.bytes) fail2("incomplete", "大きさが合いません");
        const m = pending.meta;
        asset = {
          id: aid,
          originalName: String(m.originalName).slice(0, 200),
          sampleRate: 48e3,
          channels: m.channels,
          frames: m.frames,
          onsetSec: m.onsetSec,
          sourceWasCompressed: !!m.sourceWasCompressed,
          sha256: m.sha256,
          parts,
          state: "ready",
          source: m.source === "recording" ? "recording" : "upload",
          createdAt: pending.createdAt,
          createdBy: pending.createdBy
        };
      }
      const now = b.now();
      let next = p.assets.some((x) => x.id === aid) ? p : { ...p, assets: [...p.assets, asset] };
      if (a.clip) {
        const r = applyOps(next, [{ type: "addClip", clip: { id: a.clip.clipId, trackId: a.clip.trackId, assetId: aid, startSec: a.clip.startSec, locked: false, name: a.clip.name } }], { memberName: me.name, now });
        if (r.failed.length) fail2("bad_request", r.failed[0].message);
        next = r.project;
      }
      next = bump(next, me, now);
      writeProject(b, next);
      b.trash([...assetDir(pid, aid), "meta.json"]);
      return { project: next };
    },
    getPart: (a, _me, b) => {
      const pid = id(a.projectId, "projectId"), aid = id(a.assetId, "assetId");
      if (!Number.isInteger(a.index) || a.index < 0) fail2("bad_request", "index が不正です");
      const s = b.getBase64([...assetDir(pid, aid), partName(a.index)]);
      if (s === null) return fail2("not_found", "パーツがありません");
      return { base64: s };
    },
    createInvite: (a, _me, b) => {
      const name = typeof a.name === "string" ? a.name.trim() : "";
      if (!name || name.length > 40) fail2("bad_request", "名前は1〜40文字です");
      const r = newMember(b, name, "member");
      return { ...r, inviteUrl: inviteUrl(b, r.key) };
    },
    listMembers: (_a, _me, b) => ({ members: loadMembers(b).map(({ keyHash: _k, ...m }) => (void _k, m)) }),
    driveInfo: (a, _me, b) => {
      const fileId = driveId(a.fileId), rk = driveKey(a.resourceKey);
      const m = b.driveMeta(fileId, rk);
      if (m.status === "not_found" || m.status === "no_access") {
        return fail2("not_found", "ファイルを開けませんでした。Drive の「共有」で「リンクを知っている全員」にするか、船長のアカウントに共有してください。");
      }
      if (m.status !== "ok") return fail2("server", `Drive を読めませんでした（${m.message}）`);
      if (m.mimeType === "application/vnd.google-apps.folder") fail2("bad_request", "フォルダのリンクです。音声ファイルのリンクを貼ってください。");
      if (m.mimeType.startsWith("application/vnd.google-apps.")) fail2("bad_request", "ドキュメントなどのリンクです。音声ファイルのリンクを貼ってください。");
      if (!(m.size > 0)) fail2("bad_request", "ファイルが空です。");
      if (m.size > DRIVE_MAX_BYTES) fail2("too_large", "ファイルが大きすぎます（300MB まで）。");
      return { name: m.name, size: m.size, mimeType: m.mimeType, chunkCount: Math.ceil(m.size / DRIVE_CHUNK_BYTES) };
    },
    driveChunk: (a, _me, b) => {
      const fileId = driveId(a.fileId), rk = driveKey(a.resourceKey);
      if (!Number.isInteger(a.index) || a.index < 0 || a.index * DRIVE_CHUNK_BYTES >= DRIVE_MAX_BYTES) fail2("bad_request", "index が不正です");
      const start = a.index * DRIVE_CHUNK_BYTES;
      return { base64: b.driveRange(fileId, rk, start, start + DRIVE_CHUNK_BYTES - 1) };
    },
    revokeMember: (a, me, b) => {
      var _a;
      const mid = id(a.memberId, "memberId");
      if (mid === me.id) fail2("bad_request", "自分自身は取り消せません");
      const ms = loadMembers(b);
      const m = (_a = ms.find((x) => x.id === mid)) != null ? _a : fail2("not_found", "そのメンバーはいません");
      m.revoked = true;
      saveMembers(b, ms);
      return {};
    }
  };
  function driveId(x) {
    if (typeof x !== "string" || !/^[\w-]{20,200}$/.test(x)) fail2("bad_request", "Drive のファイルの ID が不正です");
    return x;
  }
  function driveKey(x) {
    if (x === null || x === void 0 || x === "") return null;
    if (typeof x !== "string" || !/^[\w-]{1,200}$/.test(x)) fail2("bad_request", "resourcekey が不正です");
    return x;
  }
  function readPending(b, pid, aid) {
    const t = b.readText([...assetDir(pid, aid), "meta.json"]);
    if (!t) return fail2("not_found", "アップロードが見つかりません。最初からやり直してください");
    return JSON.parse(t);
  }
  function handle(body, b) {
    var _a;
    let req;
    try {
      req = JSON.parse(body);
    } catch {
      return { ok: false, error: { code: "bad_request", message: "JSON ではありません" } };
    }
    try {
      const action = req.action;
      if (typeof action !== "string" || !(action in handlers)) fail2("bad_request", `知らない操作です: ${String(action)}`);
      const me = authenticate(b, req.key);
      if (ADMIN_ACTIONS.has(action) && me.role !== "admin") fail2("forbidden", "船長だけができる操作です");
      const run = () => handlers[action](req, me, b);
      const data = WRITE_ACTIONS.has(action) ? b.withLock(run) : run();
      return { ok: true, data };
    } catch (e) {
      if (e instanceof ApiFail) return { ok: false, error: { code: e.code, message: e.message } };
      if (e instanceof BusyError) return { ok: false, error: { code: "busy", message: "混み合っています" } };
      return { ok: false, error: { code: "server", message: String((_a = e == null ? void 0 : e.message) != null ? _a : e) } };
    }
  }
  function cleanupStale(b) {
    let n = 0;
    const nowMs = Date.parse(b.now());
    for (const p of b.list(["projects"])) {
      if (!p.isFolder) continue;
      for (const a of b.list(["projects", p.name, "assets"])) {
        if (!a.isFolder) continue;
        const t = b.readText(["projects", p.name, "assets", a.name, "meta.json"]);
        if (!t) continue;
        try {
          const pending = JSON.parse(t);
          if (nowMs - Date.parse(pending.createdAt) > STALE_MS) {
            b.trash(["projects", p.name, "assets", a.name]);
            n++;
          }
        } catch {
        }
      }
    }
    return n;
  }
  function setupAdmin(b, name = "船長", force = false) {
    const hasAdmin = loadMembers(b).some((m) => m.role === "admin" && !m.revoked);
    if (hasAdmin && !force) return { created: false, inviteUrl: null, key: null };
    const r = newMember(b, name, "admin");
    return { created: true, inviteUrl: inviteUrl(b, r.key), key: r.key };
  }

  // src/gasBackend.ts
  var hex = (bytes) => bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, "0")).join("");
  var GasBackend = class {
    constructor() {
      this.props = PropertiesService.getScriptProperties();
      this.rootCache = null;
    }
    getProp(k) {
      return this.props.getProperty(k);
    }
    setProp(k, v) {
      this.props.setProperty(k, v);
    }
    deleteProp(k) {
      this.props.deleteProperty(k);
    }
    propKeys() {
      return this.props.getKeys();
    }
    withLock(fn) {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(3e4)) throw new BusyError("lock");
      try {
        return fn();
      } finally {
        lock.releaseLock();
      }
    }
    now() {
      return (/* @__PURE__ */ new Date()).toISOString();
    }
    randomId() {
      return Utilities.getUuid();
    }
    sha256Hex(text) {
      return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
    }
    root() {
      if (this.rootCache) return this.rootCache;
      const id2 = this.getProp("ROOT_FOLDER_ID");
      if (!id2) throw new Error("スクリプトのプロパティ ROOT_FOLDER_ID がありません。setup() を実行してください");
      this.rootCache = DriveApp.getFolderById(id2);
      return this.rootCache;
    }
    folder(dirs, create) {
      let f = this.root();
      for (const name of dirs) {
        const it = f.getFoldersByName(name);
        if (it.hasNext()) f = it.next();
        else if (create) f = f.createFolder(name);
        else return null;
      }
      return f;
    }
    file(p) {
      const dir = this.folder(p.slice(0, -1), false);
      if (!dir) return null;
      const it = dir.getFilesByName(p[p.length - 1]);
      return it.hasNext() ? it.next() : null;
    }
    readText(p) {
      const f = this.file(p);
      return f ? f.getBlob().getDataAsString("UTF-8") : null;
    }
    writeText(p, text) {
      const f = this.file(p);
      if (f) {
        f.setContent(text);
        return;
      }
      this.folder(p.slice(0, -1), true).createFile(p[p.length - 1], text, "application/json");
    }
    putBase64(p, base64) {
      const bytes = Utilities.base64Decode(base64);
      const sha = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes));
      const old = this.file(p);
      if (old) old.setTrashed(true);
      const name = p[p.length - 1];
      const f = this.folder(p.slice(0, -1), true).createFile(Utilities.newBlob(bytes, "application/octet-stream", name));
      f.setDescription(sha);
      return { id: f.getId(), size: bytes.length, sha256: sha };
    }
    blobInfo(p) {
      var _a;
      const f = this.file(p);
      if (!f) return null;
      let sha = (_a = f.getDescription()) != null ? _a : "";
      if (!/^[0-9a-f]{64}$/.test(sha)) sha = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, f.getBlob().getBytes()));
      return { id: f.getId(), size: f.getSize(), sha256: sha };
    }
    getBase64(p) {
      const f = this.file(p);
      return f ? Utilities.base64Encode(f.getBlob().getBytes()) : null;
    }
    list(p) {
      const dir = this.folder(p, false);
      if (!dir) return [];
      const out = [];
      const fs = dir.getFolders();
      while (fs.hasNext()) out.push({ name: fs.next().getName(), isFolder: true });
      const fl = dir.getFiles();
      while (fl.hasNext()) out.push({ name: fl.next().getName(), isFolder: false });
      return out;
    }
    // ---- P1-16：Drive の REST API を、船長のトークンでサーバーの中から呼ぶ（トークンは返さない。B-03） ----
    driveFetch(url, resourceKey, fileId, extra = {}) {
      const headers = { Authorization: "Bearer " + ScriptApp.getOAuthToken(), ...extra };
      if (resourceKey) headers["X-Goog-Drive-Resource-Keys"] = `${fileId}/${resourceKey}`;
      return UrlFetchApp.fetch(url, { headers, muteHttpExceptions: true });
    }
    driveMeta(fileId, resourceKey) {
      var _a;
      const r = this.driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=name,size,mimeType&supportsAllDrives=true`, resourceKey, fileId);
      const code = r.getResponseCode();
      if (code === 404) return { status: "not_found", message: "見つかりません" };
      if (code === 403 || code === 401) return { status: "no_access", message: "見る権限がありません" };
      if (code !== 200) return { status: "error", message: `HTTP ${code}` };
      const j = JSON.parse(r.getContentText());
      return { status: "ok", name: j.name, size: Number((_a = j.size) != null ? _a : 0), mimeType: j.mimeType };
    }
    driveRange(fileId, resourceKey, start, end) {
      const r = this.driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, resourceKey, fileId, { Range: `bytes=${start}-${end}` });
      const code = r.getResponseCode();
      if (code !== 200 && code !== 206) throw new Error(`Drive から受け取れませんでした（HTTP ${code}）`);
      return Utilities.base64Encode(r.getContent());
    }
    trash(p) {
      const f = this.file(p);
      if (f) {
        f.setTrashed(true);
        return;
      }
      const d = this.folder(p, false);
      if (d && p.length > 0) d.setTrashed(true);
    }
  };

  // src/main.ts
  var json = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  function doPost(e) {
    var _a, _b;
    return json(handle((_b = (_a = e == null ? void 0 : e.postData) == null ? void 0 : _a.contents) != null ? _b : "", new GasBackend()));
  }
  function doGet() {
    return json({ ok: true, data: { hello: "コーラス練習ソフトの受付窓口です。POST で呼んでください。" } });
  }
  function setup() {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty("ROOT_FOLDER_ID")) {
      const f = DriveApp.createFolder("コーラス練習ソフト");
      props.setProperty("ROOT_FOLDER_ID", f.getId());
      Logger.log("Drive にフォルダ「コーラス練習ソフト」を作りました。ROOT_FOLDER_ID = " + f.getId());
    }
    if (!props.getProperty("APP_URL")) {
      Logger.log("⚠ スクリプトのプロパティ APP_URL（公開した画面の URL）がまだありません。入れてからもう一度 setup() を実行してください。");
      return;
    }
    if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === "dailyCleanup")) {
      ScriptApp.newTrigger("dailyCleanup").timeBased().everyDays(1).atHour(4).create();
      Logger.log("毎日の後片付けのトリガーを作りました。");
    }
    const r = setupAdmin(new GasBackend());
    if (r.created) Logger.log("船長の招待リンク（この1回だけ表示します）：\n" + r.inviteUrl);
    else Logger.log("船長はもう登録されています。リンクをなくした時は newAdminLink() を実行してください。");
  }
  function newAdminLink() {
    const r = setupAdmin(new GasBackend(), "船長", true);
    Logger.log("新しい船長の招待リンク（この1回だけ表示します）：\n" + r.inviteUrl + "\n古いリンクはアプリの「メンバー管理」で取り消してください。");
  }
  function dailyCleanup() {
    const n = cleanupStale(new GasBackend());
    Logger.log(`途中で止まった音源を ${n} 件ゴミ箱へ移しました。`);
  }
  return __toCommonJS(main_exports);
})();

function doPost(e) { return Chorus.doPost(e); }
function doGet(e) { return Chorus.doGet(e); }
function setup(e) { return Chorus.setup(e); }
function newAdminLink(e) { return Chorus.newAdminLink(e); }
function dailyCleanup(e) { return Chorus.dailyCleanup(e); }
