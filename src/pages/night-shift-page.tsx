// 「Night Shift とは」：大会の形式と、配信される試合のチームがどう決まるか。
// 形式は EDL.GG の大会ページ（各シリーズの bestOf・開始時刻）と、配信チャンネルの動画タイトルで確かめた（2026-12-03）。
// 下の「これまでの流れ」は reports/*.json から作るので、レポートを足せば自動で増える
import { Label, Note, Panel, SiteBar, SiteFoot } from "@/components/report/parts"
import { isFinal, reportPath, reports, stageOf } from "@/lib/report"
import { teamPath } from "@/lib/stats"
import type { Series } from "@/types"

const STREAM = "https://www.youtube.com/@DeadlockNightShift"

/** 勝ち上がりの3段。teams は「そこで戦うチーム」 */
const STEPS = [
  { stage: "予選", bo: "Bo3", when: "本番の1〜2日前・配信なし", teams: ["予選に出たチーム"], next: "勝者がチャレンジャーへ" },
  { stage: "チャレンジャー", bo: "Bo1（1マップ）", when: "配信", teams: ["予選の勝者", "前回の決勝で負けたチーム"], next: "勝者が決勝へ" },
  { stage: "決勝", bo: "Bo3", when: "配信", teams: ["チャレンジャーの勝者", "前回の優勝チーム"], next: "勝者が優勝" },
]

/** 地域ごとに、古い順の [回, そのレポートのシリーズ] */
function history() {
  const byRegion = new Map<string, { id: number; label: string; series: Series[] }[]>()
  for (const r of [...reports].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    for (const region of new Set(r.series.map((s) => s.region))) {
      const list = byRegion.get(region) ?? []
      list.push({
        id: r.id,
        label: r.event.replace(/^Deadlock Night Shift\s*/, "").replace(/^APAC\s*/, ""),
        series: r.series.filter((s) => s.region === region),
      })
      byRegion.set(region, list)
    }
  }
  return [...byRegion.entries()]
}

function SeriesCell({ s }: { s?: Series }) {
  if (!s) return <span className="text-mute">—</span>
  const w = s.score[0] > s.score[1] ? 0 : 1
  const win = s.teams[w]
  const lose = s.teams[1 - w]
  return (
    <span className="whitespace-nowrap">
      <a href={teamPath(win)} className="font-semibold text-ink">{win}</a>{" "}
      <span className="num font-num">{s.score[w]}-{s.score[1 - w]}</span>{" "}
      <a href={teamPath(lose)} className="text-mute">{lose}</a>
    </span>
  )
}

export function NightShiftPage() {
  const rows = history()
  return (
    <>
      <SiteBar />
      <main className="mx-auto grid max-w-[760px] grid-cols-[minmax(0,1fr)] gap-3 px-4 pt-5 pb-3 max-sm:px-3">
        <Panel>
          <div className="px-4 pt-4 pb-4">
            <h1 className="text-[20px] leading-snug font-bold max-sm:text-[18px]">Night Shift とは</h1>
            <p className="m-0 mt-1 leading-[1.7]">
              Deadlock Night Shift（DLNS）は、毎週開かれている Deadlock のチーム戦の大会。EU・NA・APAC の地域ごとに分かれていて、試合の記録は <a href="https://edl.gg/">EDL.GG</a>、配信は <a href={STREAM}>YouTube</a> と <a href="https://www.twitch.tv/deadlocknightshift">Twitch</a>。このサイトのレポートは、毎回この大会の配信試合を扱っています。
            </p>
            <p className="m-0 mt-2 leading-[1.7]">
              ひとことで言うと<b>「勝ち残り」</b>の大会です。前回の優勝チームが決勝で待ち、挑戦者が下から勝ち上がってくる。勝てば次の週も決勝で待つ側になります。
            </p>
          </div>
        </Panel>

        <Panel delay={0.05}>
          <Label>配信される試合のチームの決まり方</Label>
          <p className="m-0 px-4 pt-1 leading-[1.7]">
            配信されるのは毎回 <b>チャレンジャー</b> と <b>決勝</b> の2試合。それぞれのチームは次のように決まります。
          </p>
          <ol className="m-0 grid list-none grid-cols-3 gap-[3px] px-4 pt-3 pb-1 max-sm:grid-cols-1">
            {STEPS.map((s, i) => (
              <li key={s.stage} className={`bg-cell px-3 py-2.5 ${s.when === "配信" ? "border-l-[3px] border-win" : ""}`}>
                <span className="block text-[13px] text-mute"><span className="num font-num font-semibold">{i + 1}</span>　{s.when}</span>
                <span className="block text-[17px] font-bold">{s.stage} <span className="font-num text-[14px] font-semibold">{s.bo}</span></span>
                <span className="mt-1.5 block text-[13px] text-mute">戦うチーム</span>
                <ul className="m-0 list-none p-0 text-[14px] font-semibold">
                  {s.teams.map((t, j) => <li key={t}>{j > 0 && <span className="text-mute">vs </span>}{t}</li>)}
                </ul>
                <span className="mt-1.5 block text-[13px]">→ {s.next}</span>
              </li>
            ))}
          </ol>
          <ul className="m-0 list-disc py-2 pr-4 pl-9 leading-[1.7]">
            <li><b>決勝の勝者</b>は、次の回も決勝で待つ（優勝チームは決勝の1試合だけ戦う）。</li>
            <li><b>決勝の敗者</b>は、次の回のチャレンジャーで待つ。</li>
            <li><b>チャレンジャーの相手</b>は、予選の勝者。チャレンジャーで負けたチームは、次の回はまた予選から。</li>
          </ul>
          <p className="m-0 px-4 pb-3 text-[14px] leading-[1.7] text-mute">
            なので、前の週の決勝の2チームのうち、どちらかは次の週の配信にもほぼ必ず出てきます。新しいチームが配信に出るには、予選とチャレンジャーを続けて勝つ必要があります。
          </p>
          <Note label="予選について">
            予選は本番の1〜2日前に Bo3 で行われ、YouTube のチャンネルには上がりません（#66 の EU・NA、APAC #5 は EDL.GG に予選のページがあります）。回によっては EDL.GG に予選のページがないこともあり、そのときこのサイトでは予選の結果を載せていません。予選への参加の受付や細かいルールは、大会の公式 Discord で案内されています。
          </Note>
        </Panel>

        <Panel delay={0.08}>
          <Label>参加するには</Label>
          <ol className="m-0 list-decimal py-2 pr-4 pl-9 leading-[1.7]">
            <li>
              大会の公式 Discord <a href="https://discord.gg/dlns">discord.gg/dlns</a> に入る。参加の受付・締め切り・ルールはここで案内されています（EDL.GG の大会ページには申し込みボタンはありません）。
            </li>
            <li>チームで予選に申し込む。新しいチームは、ほぼ必ず予選からです。</li>
            <li>予選（Bo3）に勝つと、本番の配信でチャレンジャーに出られる。そこでも勝てば決勝で前回の優勝チームと戦います。</li>
          </ol>
          <Note label="分かっていないこと">
            参加の条件（ランク・地域・人数など）と申し込みのやり方は、Discord の中でしか案内されておらず、このサイトでは確かめられていません。APAC の受付が同じ Discord かどうかも未確認です。過去の特別大会（Night Shift Open）では Challonge で受け付けていたこともあり、回によって変わることがあります。Discord の説明文では、開催は「毎週水曜 EU 22時／米東部 16時」とされています。
          </Note>
        </Panel>

        <Panel delay={0.1}>
          <Label>日程（日本時間）</Label>
          <div className="overflow-x-auto px-4 pt-2 pb-2">
            <table className="w-full border-separate border-spacing-y-[3px] text-[14px]">
              <thead>
                <tr className="text-left text-[13px] text-mute">
                  <th className="pr-3 font-normal">地域</th>
                  <th className="pr-3 font-normal">配信の始まり</th>
                  <th className="font-normal">回の数え方</th>
                </tr>
              </thead>
              <tbody>
                <tr><td className="bg-cell px-2 py-1.5 font-semibold">EU</td><td className="bg-cell px-2 py-1.5 whitespace-nowrap">木曜 6:00ごろ</td><td className="bg-cell px-2 py-1.5">EU・NA で共通（#67 など）</td></tr>
                <tr><td className="bg-cell px-2 py-1.5 font-semibold">NA</td><td className="bg-cell px-2 py-1.5 whitespace-nowrap">木曜 9:00ごろ</td><td className="bg-cell px-2 py-1.5">EU・NA で共通</td></tr>
                <tr><td className="bg-cell px-2 py-1.5 font-semibold">APAC</td><td className="bg-cell px-2 py-1.5 whitespace-nowrap">金曜 18:00ごろ</td><td className="bg-cell px-2 py-1.5">別に数える（APAC #5 など）</td></tr>
              </tbody>
            </table>
          </div>
          <p className="m-0 px-4 pb-3 text-[13px] text-mute">
            2026年12月時点の、EDL.GG の開始時刻から。夏時間などでずれることがあります。次の回の時刻は<a href="/deadlock-report/">トップページの「次の大会」</a>に出ます。
          </p>
        </Panel>

        <Panel delay={0.15}>
          <Label>これまでの流れ</Label>
          <p className="m-0 px-4 pt-1 text-[14px] leading-[1.7] text-mute">
            このサイトのレポートにある回だけ。左が勝ったチーム。決勝で負けたチームが、次の回のチャレンジャーにいるのが分かります。
          </p>
          {rows.map(([region, list]) => (
            <div key={region} className="px-4 pt-3 pb-2">
              <h3 className="m-0 pb-1 text-[15px] font-bold">{region}</h3>
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-y-[3px] text-[14px]">
                  <thead>
                    <tr className="text-left text-[13px] text-mute">
                      <th className="pr-3 font-normal">回</th>
                      <th className="pr-3 font-normal">予選</th>
                      <th className="pr-3 font-normal">チャレンジャー</th>
                      <th className="font-normal">決勝</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((x) => (
                      <tr key={x.id}>
                        <td className="bg-cell px-2 py-1.5 whitespace-nowrap"><a href={reportPath(x.id)} className="font-num font-semibold">{x.label}</a></td>
                        <td className="bg-cell px-2 py-1.5"><SeriesCell s={x.series.find((s) => stageOf(s) === "予選")} /></td>
                        <td className="bg-cell px-2 py-1.5"><SeriesCell s={x.series.find((s) => stageOf(s) === "チャレンジャー")} /></td>
                        <td className="bg-cell px-2 py-1.5"><SeriesCell s={x.series.find(isFinal)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <Note label="出典">
            形式（各試合の Bo 数と開始時刻）は EDL.GG の各回の大会ページ（例：<a href="https://edl.gg/events/deadlock-night-shift-66-eu">#66 EU</a>、<a href="https://edl.gg/events/deadlock-night-shift-5-apac">APAC #5</a>）、配信される試合は <a href={STREAM}>Deadlock Night Shift の YouTube</a> の動画タイトル（「Challenger Match」「Finals Match」）で確認（2026年12月3日）。運営の都合で形式が変わることがあります。
          </Note>
        </Panel>
      </main>
      <SiteFoot />
    </>
  )
}
