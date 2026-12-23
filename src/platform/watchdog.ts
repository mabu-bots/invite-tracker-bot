// 🐕 Gateway 安全構造（READY ウォッチドッグ）
// 📝 ログイン後に READY が来ない「サイレント停滞」を検知し、プロセスを
// 終了させて pm2 に再起動させるための保険。接続自体は生きていて
// ハートビート ACK も返る状態では、discord.js の自動再接続が働かない
// 場合がある。discord.js は Client を destroy すると同じインスタンスで
// 再ログインできないため、回復はプロセス再起動に委ねる。

// 🕐 ⏱️ READY でない状態がこの時間続いたら停滞とみなす
export const NOT_READY_LIMIT_MS = 120_000;
// 🔁 ウォッチドッグの確認間隔
export const WATCHDOG_INTERVAL_MS = 30_000;

// 🧠 READY 受信状況の追跡（判定ロジック）
export class ReadyWatchdog {
  // 📌 READY でなくなった時刻（READY 中は null）
  private notReadySince: number | null;

  constructor(now: number) {
    this.notReadySince = now;
  }

  // 👀 現在の READY 状態を観測させる。READY でなくなった瞬間から数える
  observe(isReady: boolean, now: number): void {
    if (isReady) {
      this.notReadySince = null;
    } else if (this.notReadySince === null) {
      this.notReadySince = now;
    }
  }

  // 🔄 発動（プロセス終了）の起点をリセットする
  onFire(now: number): void {
    this.notReadySince = now;
  }

  // 🕐 ⌛ READY でない時間が上限に達したか
  isExpired(now: number, limitMs: number): boolean {
    return this.notReadySince !== null && now - this.notReadySince >= limitMs;
  }
}
