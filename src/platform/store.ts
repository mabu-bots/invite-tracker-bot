// ============================================================
// 💾 状態ストア（JSON ファイル）
// 📝 招待リンクの対応表・参加記録・スナップショット・サーバー設定を
// JSON ファイルに保持する。書き込みは一時ファイルへ書いてから
// rename する原子的（atomic）な方式で、書き込み途中の終了で
// ファイルが壊れないようにする。読み込みに失敗した場合は、元ファイルを
// 退避してから空の状態で起動する（無言で上書きして全データを失わない）。
// ============================================================
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type {
  GuildSettings,
  InviteSnapshotEntry,
  JoinRecord,
  LinkRecord,
} from "../domain/invites.js";
import {
  computeRanking,
  computeStats,
  type InviteStats,
  type RankingEntry,
} from "../domain/invites.js";

// ------------------
// 🧩 状態の形
// ------------------
export interface State {
  links: LinkRecord[];
  joins: JoinRecord[];
  // -----------------------------------------
  // ギルド ID → 招待コード → スナップショット
  // -----------------------------------------
  snapshots: Record<string, Record<string, InviteSnapshotEntry>>;
  // ------------------
  // ギルド ID → 設定
  // ------------------
  settings: Record<string, GuildSettings>;
}

export function emptyState(): State {
  return { links: [], joins: [], snapshots: {}, settings: {} };
}

// ------------------------------------------------------------
// 🗑️ 参加記録の保持上限の既定値（超えたら退出済みの古いものから間引く）
// ------------------------------------------------------------
export const JOINS_CAP = 5000;

export interface StoreOptions {
  // ------------------------------
  // 参加記録の保持上限 (既定 5000)
  // ------------------------------
  joinRecordMax?: number;
  // ------------------------------------------------------------
  // この日数より古い参加記録を保存時に削除する。null/未指定 = 期間では消さない
  // ------------------------------------------------------------
  joinRecordRetentionDays?: number | null;
  // ----------------------
  // テスト用の現在時刻注入
  // ----------------------
  now?: () => number;
}

// ------------------
// 🗄️ ストア本体
// ------------------
export class Store {
  private state: State;
  private readonly path: string;
  private readonly joinRecordMax: number;
  private readonly joinRecordRetentionDays: number | null;
  private readonly now: () => number;

  constructor(path: string, options: StoreOptions = {}) {
    this.path = path;
    this.joinRecordMax = options.joinRecordMax ?? JOINS_CAP;
    this.joinRecordRetentionDays = options.joinRecordRetentionDays ?? null;
    this.now = options.now ?? Date.now;
    this.state = emptyState();
    if (!existsSync(path)) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(path, "utf-8"));
    } catch (err) {
      // ------------------------------------------------------------
      // ⚠️ 壊れた状態ファイルで Bot を止めない。ただし元ファイルは退避し、
      // エラーログを残す（このまま保存すると復旧不能になるため）
      // ------------------------------------------------------------
      const message = err instanceof Error ? err.message : String(err);
      console.error(`状態ファイルの読み込みに失敗しました (${path}): ${message}`);
      this.keepCorruptFileAside(message);
      return;
    }

    if (isState(parsed)) {
      this.state = parsed;
    } else {
      // -------------------------------------------------------
      // ⚠️ 形が不正なファイルも破損として扱う（無言で捨てない）
      // -------------------------------------------------------
      this.keepCorruptFileAside("状態ファイルの形式が不正です");
    }
  }

  // ------------------------------------------------------------
  // 🛟 破損した状態ファイルを別名へ退避する。退避自体が失敗しても
  // ログだけ残して起動は続行する
  // ------------------------------------------------------------
  private keepCorruptFileAside(reason: string): void {
    try {
      const backupPath = `${this.path}.corrupt-${Date.now()}`;
      renameSync(this.path, backupPath);
      console.error(
        `破損した状態ファイルを退避しました: ${this.path} -> ${backupPath} (${reason})`,
      );
    } catch (backupErr) {
      const message = backupErr instanceof Error ? backupErr.message : String(backupErr);
      console.error(`破損した状態ファイルの退避に失敗しました (${this.path}): ${message}`);
    }
  }

  get data(): State {
    return this.state;
  }

  // ---------------------------------------------------------
  // ✍️ 現在の状態を保存する（間引き → 一時ファイル → rename）
  // ---------------------------------------------------------
  save(): void {
    this.trimJoins();
    mkdirSync(dirname(this.path), { recursive: true });
    const tmpPath = `${this.path}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), "utf-8");
    renameSync(tmpPath, this.path);
  }

  // ---------------------------------------------------------
  // 🗑️ 参加記録が上限を超えたら、退出済みの古い記録から間引く
  // ---------------------------------------------------------
  private trimJoins(): void {
    if (this.joinRecordRetentionDays !== null) {
      const cutoff = this.now() - this.joinRecordRetentionDays * 24 * 60 * 60 * 1000;
      this.state.joins = this.state.joins.filter((j) => j.joinedAt >= cutoff);
    }
    if (this.state.joins.length <= this.joinRecordMax) return;
    const overflow = this.state.joins.length - this.joinRecordMax;
    const droppable = [...this.state.joins]
      .filter((j) => j.leftAt !== null)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .slice(0, overflow)
      .map((j) => j.id);
    const dropIds = new Set(
      droppable.length >= overflow
        ? droppable
        : [
            ...droppable,
            ...[...this.state.joins]
              .sort((a, b) => a.joinedAt - b.joinedAt)
              .slice(0, overflow - droppable.length)
              .map((j) => j.id),
          ],
    );
    this.state.joins = this.state.joins.filter((j) => !dropIds.has(j.id));
  }

  // -------------------------
  // 🎫 招待リンク対応表の操作
  // -------------------------

  // -----------------------------------------------------------
  // 📌 そのメンバーがそのサーバーで生成したリンク（1人1件まで）
  // -----------------------------------------------------------
  linkForOwner(guildId: string, ownerId: string): LinkRecord | undefined {
    return this.state.links.find((l) => l.guildId === guildId && l.ownerId === ownerId);
  }

  linkByCode(code: string): LinkRecord | undefined {
    return this.state.links.find((l) => l.code === code);
  }

  linksForGuild(guildId: string): LinkRecord[] {
    return this.state.links.filter((l) => l.guildId === guildId);
  }

  addLink(link: LinkRecord): void {
    this.state.links = this.state.links.filter((l) => l.code !== link.code);
    this.state.links.push(link);
    this.save();
  }

  removeLink(code: string): void {
    const before = this.state.links.length;
    this.state.links = this.state.links.filter((l) => l.code !== code);
    if (this.state.links.length !== before) this.save();
  }

  // ------------------
  // 📥 参加記録の操作
  // ------------------

  recordJoin(join: JoinRecord): void {
    this.state.joins.push(join);
    this.save();
  }

  // --------------------------------------------------------
  // 📌 退出したメンバーの、まだ開いている参加記録を閉じる。
  // 閉じた記録を返す（通知で「誰の招待で来たか」を出すため）
  // --------------------------------------------------------
  markLeft(guildId: string, memberId: string, at: number): JoinRecord | null {
    const open = this.state.joins
      .filter((j) => j.guildId === guildId && j.memberId === memberId && j.leftAt === null)
      .sort((a, b) => b.joinedAt - a.joinedAt)[0];
    if (!open) return null;
    open.leftAt = at;
    this.save();
    return open;
  }

  joinsForGuild(guildId: string): JoinRecord[] {
    return this.state.joins.filter((j) => j.guildId === guildId);
  }

  recentJoins(guildId: string, limit = 10): JoinRecord[] {
    return this.joinsForGuild(guildId)
      .sort((a, b) => b.joinedAt - a.joinedAt)
      .slice(0, limit);
  }

  statsFor(guildId: string, userId: string): InviteStats {
    return computeStats(this.state.joins, guildId, userId);
  }

  rankingFor(guildId: string, limit = 10): RankingEntry[] {
    return computeRanking(this.state.joins, guildId, limit);
  }

  // -------------------------
  // 📸 スナップショットの操作
  // -------------------------

  snapshotFor(guildId: string): Map<string, InviteSnapshotEntry> {
    return new Map(Object.entries(this.state.snapshots[guildId] ?? {}));
  }

  setSnapshot(guildId: string, snapshot: ReadonlyMap<string, InviteSnapshotEntry>): void {
    this.state.snapshots[guildId] = Object.fromEntries(snapshot);
    this.save();
  }

  // ------------------------------------------------------------
  // 🧹 個人データの削除
  // 指定サーバーにおける指定ユーザーの記録を消す: 本人の参加記録、
  // 本人が招待者になっている参加記録、本人の専用リンク対応表。
  // 戻り値は削除件数。Bot 停止中に erase-user スクリプトから使う想定。
  // ------------------------------------------------------------
  eraseUser(guildId: string, userId: string): { joins: number; links: number } {
    const joinsBefore = this.state.joins.length;
    this.state.joins = this.state.joins.filter(
      (j) => !(j.guildId === guildId && (j.memberId === userId || j.inviterId === userId)),
    );
    const linksBefore = this.state.links.length;
    this.state.links = this.state.links.filter(
      (l) => !(l.guildId === guildId && l.ownerId === userId),
    );
    const removed = {
      joins: joinsBefore - this.state.joins.length,
      links: linksBefore - this.state.links.length,
    };
    if (removed.joins > 0 || removed.links > 0) this.save();
    return removed;
  }

  // ---------------------
  // 🏠 サーバー設定の操作
  // ---------------------

  settingsFor(guildId: string): GuildSettings {
    return this.state.settings[guildId] ?? { logChannelId: null };
  }

  setLogChannel(guildId: string, channelId: string | null): void {
    this.state.settings[guildId] = { ...this.settingsFor(guildId), logChannelId: channelId };
    this.save();
  }
}

// -------------------------------------------------------
// 📌 読み込んだ JSON が状態の形をしているかの大まかな検証
// -------------------------------------------------------
function isState(value: unknown): value is State {
  if (value === null || typeof value !== "object") return false;
  const v = value as Partial<State>;
  return (
    Array.isArray(v.links) &&
    Array.isArray(v.joins) &&
    v.snapshots !== null &&
    typeof v.snapshots === "object" &&
    v.settings !== null &&
    typeof v.settings === "object"
  );
}
