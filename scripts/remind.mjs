// 大会が始まる少し前に、Discord にお知らせを投稿する（src/schedule.json を見る）。
//
// GitHub の cron は「30分ごと」と書いても実際は数時間〜半日おきにしか動かない
// （2026-12-02 の EU・NA はこれで抜けた）。なので cron は「起こすきっかけ」にだけ使い、
// 1回の実行の中で「開始の LEAD 分前」まで待ってから投稿する。
// 1回の実行は最大 MAX_WAIT 分しか待てないので、それより先なら MAX_WAIT 分待ったあと
// 自分をもう一度起動する（リレー）。RELAY_HORIZON 時間より先の大会は、次の cron に任せる。
//
// どの大会を投稿済みかは、Actions のキャッシュ（キー remind-sent-<大会>）で覚える。
//
// GitHub Actions（.github/workflows/remind.yml）からの使い方：
//   node scripts/remind.mjs plan          … 次にやること（post / relay / none）を GITHUB_OUTPUT に書く
//   node scripts/remind.mjs post --id X   … X の「LEAD 分前」まで待って投稿する
//   node scripts/remind.mjs relay --seconds N … N 秒待つだけ
//
// 手元で文面だけ確かめる（投稿はしない）：
//   npm run remind -- --at 2026-12-02T20:10:00Z
import { readFileSync, appendFileSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const SITE = "https://nishi-yura.github.io/deadlock-report/"
const STREAM = "https://www.youtube.com/@DeadlockNightShift"
/** 開始の何分前に知らせるか */
export const LEAD = 60
/** 開始から何分たつまでなら、遅れても投稿するか */
const LATE_OK = 30
/** 1回の実行で待てる長さ（分）。Actions のジョブは 6 時間で切られる */
const MAX_WAIT = 330
/** この時間（時間）以内に知らせる大会があれば、リレーで起き続ける */
const RELAY_HORIZON = 20
export const CACHE_PREFIX = "remind-sent-"

const MIN = 60_000
const args = process.argv.slice(2)
const cmd = args[0] && !args[0].startsWith("--") ? args[0] : "preview"
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? undefined : args[i + 1]
}

const jst = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h23",
})

/** 大会の ID（EDL.GG の URL の最後。例 deadlock-night-shift-67-eu） */
export const eventId = (s) =>
  s.url?.replace(/\/+$/, "").split("/").pop() ||
  `${s.event}-${s.region}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")

export function remindMessage(s, now = Date.now()) {
  const p = Object.fromEntries(jst.formatToParts(new Date(s.start)).map((x) => [x.type, x.value]))
  const started = now >= Date.parse(s.start)
  const name = [s.event, s.region].filter(Boolean).join(" ")
  return [
    started ? `**${name} が始まりました**` : `**まもなく ${name}**`,
    `日本時間 ${p.month}/${p.day}（${p.weekday}）${p.hour}:${p.minute} から。最初の試合はふつう 15〜30 分あと。`,
    `配信：${STREAM}`,
    `大会ページ：${s.url}`,
    `出場チームの成績・よく使うヒーロー：${SITE}teams/`,
  ].join("\n")
}

const schedule = JSON.parse(readFileSync(join(root, "src", "schedule.json"), "utf8")).map((s) => ({
  ...s,
  id: eventId(s),
  t: Date.parse(s.start),
}))
const fmt = (t) => new Date(t).toISOString().slice(0, 16) + "Z"
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)))
const output = (pairs) => {
  for (const [k, v] of Object.entries(pairs)) console.log(`${k}=${v}`)
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(pairs).map(([k, v]) => `${k}=${v}\n`).join(""))
}

/** 投稿済みの大会 ID（Actions のキャッシュの一覧から） */
async function sentIds() {
  const repo = process.env.GITHUB_REPOSITORY
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  if (!repo || !token) return new Set()
  const api = process.env.GITHUB_API_URL || "https://api.github.com"
  const res = await fetch(`${api}/repos/${repo}/actions/caches?per_page=100&key=${CACHE_PREFIX}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
  })
  if (!res.ok) throw new Error(`キャッシュ一覧が読めない（${res.status}）: ${(await res.text()).slice(0, 200)}`)
  const { actions_caches = [] } = await res.json()
  return new Set(actions_caches.map((c) => c.key.slice(CACHE_PREFIX.length)))
}

/** まだ投稿していなくて、今からでも間に合う大会（知らせる時刻の早い順） */
const pending = (now, sent) =>
  schedule.filter((s) => !sent.has(s.id) && s.t + LATE_OK * MIN > now).sort((a, b) => a.t - b.t)

if (cmd === "plan") {
  const now = Date.now()
  const sent = await sentIds()
  const next = pending(now, sent)[0]
  if (!next) {
    console.log(`remind: 知らせる大会なし（投稿済み ${sent.size} 件）`)
    output({ action: "none" })
  } else {
    const at = next.t - LEAD * MIN
    const wait = at - now
    console.log(`remind: 次は ${next.id}（開始 ${fmt(next.t)}、知らせる時刻 ${fmt(at)}）`)
    if (wait <= MAX_WAIT * MIN) output({ action: "post", id: next.id })
    else if (wait <= RELAY_HORIZON * 60 * MIN) output({ action: "relay", seconds: MAX_WAIT * 60 })
    else output({ action: "none" })
  }
} else if (cmd === "post") {
  // --test N：N 分後が「知らせる時刻」になる、テスト用の大会を作って本番と同じ手順で投稿する
  const testMin = Number(opt("test"))
  const s = testMin
    ? {
        id: "test",
        event: "【テスト投稿】お知らせの動作確認",
        region: "",
        url: SITE,
        start: new Date(Date.now() + (LEAD + testMin) * MIN).toISOString(),
        t: Date.now() + (LEAD + testMin) * MIN,
      }
    : schedule.find((x) => x.id === opt("id"))
  if (!s) throw new Error(`schedule.json に ${opt("id")} がない`)
  const at = s.t - LEAD * MIN
  if (at > Date.now()) {
    console.log(`remind: ${fmt(at)} まで待つ`)
    await sleep(at - Date.now())
  }
  if (Date.now() > s.t + LATE_OK * MIN) {
    console.log("remind: もう遅いので投稿しない")
    process.exit(0)
  }
  const content = remindMessage(s)
  console.log(`---\n${content}\n---`)
  const webhook = process.env.DISCORD_WEBHOOK_URL ?? ""
  if (!webhook) {
    console.log("remind: DISCORD_WEBHOOK_URL が設定されていないので投稿しない")
    process.exit(0)
  }
  if (testMin) {
    // テストのときは、ウェブフックがどこに投稿するのかを出す（URL とトークンは出さない）
    const info = await fetch(webhook).then((r) => r.json()).catch((e) => ({ error: String(e) }))
    console.log(`remind: ウェブフック名「${info.name}」 サーバー ID ${info.guild_id} チャンネル ID ${info.channel_id}`)
  }
  const url = new URL(webhook)
  url.searchParams.set("wait", "true")
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  })
  if (!res.ok) throw new Error(`Discord への投稿に失敗（${res.status}）: ${(await res.text()).slice(0, 200)}`)
  const msg = await res.json().catch(() => ({}))
  console.log(`remind: ${s.id} を投稿した（${res.status}、メッセージ ID ${msg.id}、チャンネル ID ${msg.channel_id}）`)
} else if (cmd === "relay") {
  const sec = Number(opt("seconds")) || 0
  console.log(`remind: ${sec} 秒待ってから、次の実行に引き継ぐ`)
  await sleep(sec * 1000)
} else {
  // 文面の確認だけ：--at の時刻に「知らせる時刻を過ぎていて、まだ間に合う」大会を出す
  const now = opt("at") ? Date.parse(opt("at")) : Date.now()
  if (Number.isNaN(now)) throw new Error(`--at の時刻が読めない: ${opt("at")}`)
  const due = pending(now, new Set()).filter((s) => s.t - LEAD * MIN <= now)
  console.log(`remind: ${fmt(now)} の時点で知らせる大会 ${due.length} 件`)
  for (const s of due) console.log(`---\n${remindMessage(s, now)}`)
  if (due.length) console.log("---")
}
