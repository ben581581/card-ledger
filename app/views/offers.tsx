'use client';
import { useDeferredValue, useMemo, useState } from 'react';
import { CalendarClock, Check, ChevronDown, ChevronRight, Search, Tag, X } from 'lucide-react';
import {
  type Campaign,
  type Card,
  type Ledger,
  addDays,
  progress,
  range,
  tracksProgress,
} from '../../lib/ledger';
import { opensOnDay, registeredFor, registrationClosed } from '../../lib/registration';
import { featuredChannels, normalizeChannel } from '../../lib/channels';
import { type Advice, advise, adviceState } from '../../lib/advise';
import { type Catalog, betterAtMerchant } from '../../lib/catalog';
import { offerActive } from '../../lib/insights';
import { indexEntriesByCampaign } from '../../lib/entry-index';
import { type UnicardPlan, isUnicard, unicardPlan, unicardPlanMeta } from '../../lib/unicard';
import { CardArt, CatalogFace } from '../ui/card-art';
import { Meter } from '../ui/meter';
import { UnicardPlanSwitch } from '../ui/unicard-plan';
import { money, rate as rateNumber, shortDate, shortRate, whole } from '../format';

type Props = {
  data: Ledger;
  today: string;
  catalog: Catalog | null;
  busy?: boolean;
  onOffer: (campaignId: string, query: string) => void;
  onCard: (id: string) => void;
  onCatalog: (id: string) => void;
  onRecord: (cardId: string, note: string, amount: number | null) => void;
  onAddCampaign: () => void;
  onRegister: (campaignId: string, done: boolean) => void;
  onPlan?: (cardId: string, plan: UnicardPlan) => void;
};

function adviceLine(a: Advice) {
  const lead = a.parts.find(p => !p.full) || a.parts[0];
  const name = lead ? lead.c.name : a.extras[0]?.name || '';
  if (!a.parts.length) return `${name} · 需符合條件`;
  if (a.parts.every(p => p.full)) return `${name} · 本期已用滿`;
  return a.room !== null ? `${name} · 還能刷 ${whole(a.room)}` : name;
}

/** A row has room for the figure only: 「3.5～10%・生日月限定」 reads 「3.5～10%」 there. */
const rowRate = (label: string) => label.split(/[・｜]/)[0].trim() || label;

/** A card with only conditional offers shows what they pay once met; otherwise the rate this purchase gets. */
function rateLabel(a: Advice) {
  if (!a.parts.length && a.extras[0]) return shortRate(a.extras[0]);
  return a.label && !a.parts.some(p => p.full) && a.parts.length === 1 ? a.label : `${rateNumber(a.rate)}%`;
}

/** 「最高4.5%」sets the number large with a small %; a worded label such as「3～8%・依通路」stays as written. */
function RateFigure({ text }: { text: string }) {
  const figure = /^(.*?[\d.]+)%$/.exec(text);
  return figure ? (
    <>
      {figure[1]}
      <small>%</small>
    </>
  ) : (
    <span className="rate-words">{text}</span>
  );
}

const bestLabel = { live: '刷這張最划算', spent: '額度都用完了', conditional: '要符合條件才有回饋' };

export function OffersView({
  data,
  today,
  catalog,
  busy = false,
  onOffer,
  onCard,
  onCatalog,
  onRecord,
  onAddCampaign,
  onRegister,
  onPlan,
}: Props) {
  const [query, setQuery] = useState('');
  const [amountText, setAmountText] = useState('');
  const deferred = useDeferredValue(query.trim());
  const amount = Number(amountText.replaceAll(',', '')) > 0 ? Number(amountText.replaceAll(',', '')) : null;
  const index = useMemo(() => indexEntriesByCampaign(data.entries), [data.entries]);
  const featured = useMemo(() => featuredChannels(data, today), [data, today]);
  const results = useMemo(
    () => (deferred ? advise(data, deferred, amount, today, index) : []),
    [data, deferred, amount, today, index],
  );
  const better = useMemo(
    () =>
      catalog ? betterAtMerchant(catalog.cards, data.cards, deferred, results[0]?.rate ?? 0, today) : [],
    [catalog, data.cards, deferred, results, today],
  );
  const [best, ...rest] = results;
  const state = best ? adviceState(best) : 'live';
  const dead = state !== 'live';
  const unicardInResults = results.find(a => isUnicard(a.card))?.card;

  return (
    <div className="view">
      <div className="search">
        <Search size={18} />
        <input
          type="search"
          enterKeyHint="search"
          aria-label="搜尋通路"
          placeholder="在哪裡刷？"
          value={query}
          maxLength={80}
          onChange={e => setQuery(e.target.value)}
        />
        {query && (
          <button className="clear" aria-label="清除" onClick={() => setQuery('')}>
            <X size={12} strokeWidth={3} />
          </button>
        )}
        <label className="search-amount">
          NT$
          <input
            inputMode="numeric"
            aria-label="消費金額（選填）"
            placeholder="金額"
            value={amountText}
            onChange={e => setAmountText(e.target.value.replace(/[^\d.]/g, ''))}
          />
        </label>
      </div>
      {!deferred && (
        <p className="caption search-tip">輸入通路，所有卡一起比；加上金額，算出這筆實拿多少。</p>
      )}
      {!!featured.length && (
        <div className="chips" role="group" aria-label="熱門通路">
          {featured.map(({ channel, cardCount }) => {
            const on = normalizeChannel(query) === normalizeChannel(channel);
            return (
              <button
                key={channel}
                className="chip"
                aria-pressed={on}
                onClick={() => setQuery(on ? '' : channel)}
              >
                {channel}
                <em>{cardCount} 張</em>
              </button>
            );
          })}
        </div>
      )}

      {deferred ? (
        <>
          {unicardInResults && onPlan && (
            <UnicardPlanSwitch
              card={unicardInResults}
              compact
              disabled={busy}
              onChange={plan => onPlan(unicardInResults.id, plan)}
            />
          )}
          {best ? (
            <button
              className={`best${dead ? ' dead' : ''}`}
              onClick={() => {
                const c = best.parts[0]?.c || best.extras[0];
                if (c) onOffer(c.id, deferred);
              }}
            >
              <span className="best-label">{bestLabel[state]}</span>
              <div className="best-main">
                <CardArt card={best.card} />
                <div style={{ minWidth: 0 }}>
                  <h3>{best.card.name}</h3>
                  <p>{best.card.bank || '信用卡'}</p>
                </div>
                <div className="best-rate num">
                  <RateFigure text={rateLabel(best)} />
                </div>
              </div>
              <div className="best-foot">
                <span>{adviceLine(best)}</span>
                {best.gain !== null && best.gain > 0 && (
                  <span className="gain">· 預估回饋 NT$ {money(best.gain)}</span>
                )}
              </div>
            </button>
          ) : (
            <p className="caption" style={{ marginTop: 16 }}>
              手上的卡在這裡沒有符合的優惠，也沒有一般回饋活動。
              {data.campaigns.some(c => c.channels?.length)
                ? '換個通路名稱試試。'
                : '先在卡片的優惠活動中填入適用通路。'}
            </p>
          )}
          {best && !best.card.lookupOnly && (
            <button
              className="pill"
              style={{ marginTop: 10 }}
              onClick={() => onRecord(best.card.id, deferred, amount)}
            >
              用這張記一筆
            </button>
          )}

          {rest.length > 0 && (
            <>
              <div className="section-head">
                <h2>其他卡片</h2>
                <span className="num">{rest.length}</span>
              </div>
              <div className="group">
                {rest.map(a => (
                  <AdviceCell
                    key={a.card.id}
                    advice={a}
                    onOpen={() => {
                      const c = a.parts[0]?.c || a.extras[0];
                      if (c) onOffer(c.id, deferred);
                    }}
                  />
                ))}
              </div>
            </>
          )}
          {results.length > 1 && (
            <p className="caption">
              依「這筆實際能拿到的回饋」排序：同卡加碼會相加，切換型方案取最高，已用滿的上限不計。有條件的優惠不列入，以銀行公告為準。
            </p>
          )}

          {better.length > 0 && (
            <>
              <div className="section-head">
                <h2>還沒有的卡，這裡更高</h2>
              </div>
              <div className="group">
                {better.map(({ entry, rate }) => (
                  <button key={entry.id} className="card-tile" onClick={() => onCatalog(entry.id)}>
                    <CatalogFace entry={entry} />
                    <div className="card-tile-main">
                      <h3>
                        <span>{entry.name}</span>
                      </h3>
                      <p>
                        {entry.bank} · 年費 {entry.fee ? `NT$ ${whole(entry.fee)}` : '免'}
                      </p>
                    </div>
                    <span className="rate num">{rateNumber(rate)}%</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <Browse
          data={data}
          today={today}
          onOffer={onOffer}
          onCard={onCard}
          onAdd={onAddCampaign}
          onRegister={onRegister}
        />
      )}
    </div>
  );
}

function AdviceCell({ advice: a, onOpen }: { advice: Advice; onOpen: () => void }) {
  const state = adviceState(a);
  const spent = state === 'spent';
  const tight = a.parts.find(p => p.room !== null && p.specific);
  return (
    <button className="cell" style={{ opacity: spent ? 0.55 : 1 }} onClick={onOpen}>
      <CardArt card={a.card} compact />
      <div className="cell-main">
        <span className="cell-title">{a.card.name}</span>
        <span className="cell-sub clip">{adviceLine(a)}</span>
        {tight && !spent && tight.c.target > 0 && (
          <div className="preview mini-meter">
            <Meter value={100 - ((tight.room! * tight.rate) / 100 / tight.c.target) * 100} />
          </div>
        )}
      </div>
      <div className={`cell-end${state === 'conditional' ? ' dim' : ''}`}>
        {rowRate(rateLabel(a))}
        {state === 'conditional' ? (
          <small>需條件</small>
        ) : (
          a.gain !== null && <small>NT$ {money(a.gain)}</small>
        )}
      </div>
    </button>
  );
}

function Browse({
  data,
  today,
  onOffer,
  onCard,
  onAdd,
  onRegister,
}: {
  data: Ledger;
  today: string;
  onOffer: (id: string, query: string) => void;
  onCard: (id: string) => void;
  onAdd: () => void;
  onRegister: (campaignId: string, done: boolean) => void;
}) {
  const [allTasks, setAllTasks] = useState(false);
  const [handledOpen, setHandledOpen] = useState(false);
  const [openDates, setOpenDates] = useState<string[]>([]);
  const cards = useMemo(() => new Map(data.cards.map(c => [c.id, c])), [data.cards]);
  const live = useMemo(
    () =>
      data.campaigns.filter(c => {
        const card = cards.get(c.cardId);
        return !!card && range(c, card, today).active;
      }),
    [data.campaigns, cards, today],
  );
  // Many offers often end together (a year-end turnover); one line per date keeps the list readable.
  const ending = useMemo(() => {
    const limit = addDays(today, 30);
    const soon = live.filter(c => c.end && c.end <= limit).sort((a, b) => a.end.localeCompare(b.end));
    const byDate = new Map<string, Campaign[]>();
    for (const c of soon) byDate.set(c.end, [...(byDate.get(c.end) || []), c]);
    return { count: soon.length, groups: [...byDate.entries()] };
  }, [live, today]);
  const index = useMemo(() => indexEntriesByCampaign(data.entries), [data.entries]);
  // A registration is done once the person ticks it, or moot once the goal is met or the quota gone.
  const { tasks, handled } = useMemo(() => {
    const day = Number(today.slice(8, 10));
    const all = live
      .filter(c => c.registration?.type === 'required' && !c.queryOnly)
      .map(c => {
        const card = cards.get(c.cardId)!;
        const done = registeredFor(c.registration, today, c.start);
        const met =
          tracksProgress(c) &&
          !card.lookupOnly &&
          progress(c, card, index.get(c.id) || [], today).remaining === 0 &&
          c.target > 0;
        const reason = done ? '已登錄' : met ? (c.kind === 'spend' ? '已達標' : '已領滿') : '';
        const closed = !reason && registrationClosed(c.registration) ? '名額已額滿' : '';
        const opens = opensOnDay(c.registration!.label);
        // Already open this month comes first, then by how soon it opens; no date last.
        const wait = opens === null ? 40 : opens <= day ? -1 : opens - day;
        return { c, card, done, why: reason || closed, wait };
      });
    return {
      tasks: all.filter(t => !t.why).sort((a, b) => a.wait - b.wait),
      handled: all.filter(t => t.why),
    };
  }, [live, cards, today, index]);
  const grouped = useMemo(
    () =>
      data.cards
        .map(card => ({ card, offers: data.campaigns.filter(c => c.cardId === card.id) }))
        .filter(g => g.offers.length),
    [data],
  );
  if (!grouped.length)
    return (
      <div className="empty" style={{ marginTop: 20 }}>
        <div className="empty-icon">
          <Tag size={24} />
        </div>
        <h3>還沒有優惠資料</h3>
        <p>為卡片新增優惠活動並填入通路，就能用通路名稱一次比較所有卡。</p>
        <button className="btn btn-primary" onClick={onAdd}>
          新增優惠
        </button>
      </div>
    );
  const shownTasks = allTasks ? tasks : tasks.slice(0, 4);
  let endingShown = 0;
  return (
    <>
      {tasks.length + handled.length > 0 && (
        <>
          <div className="section-head">
            <h2 className="tone near">需要登錄才有回饋</h2>
            <span className="num">{tasks.length}</span>
          </div>
          {tasks.length > 0 ? (
            <div className="group">
              {shownTasks.map(({ c, card }) => (
                <TaskLine
                  key={c.id}
                  c={c}
                  card={card}
                  done={false}
                  sub={c.registration?.label || ''}
                  onToggle={() => onRegister(c.id, true)}
                  onOpen={() => onOffer(c.id, '')}
                />
              ))}
            </div>
          ) : (
            <p className="caption" style={{ marginTop: 4 }}>
              這期要登錄的都處理好了。
            </p>
          )}
          {tasks.length > 4 && (
            <button className="disclosure" aria-expanded={allTasks} onClick={() => setAllTasks(v => !v)}>
              {allTasks ? '收起' : `全部 ${tasks.length} 項`}
              <ChevronDown size={15} />
            </button>
          )}
          <div className="task-foot">
            <span>{tasks.length ? '登錄好了就點左邊圓圈，這期不再出現' : ''}</span>
            {handled.length > 0 && (
              <button aria-expanded={handledOpen} onClick={() => setHandledOpen(v => !v)}>
                已處理 <span className="num">{handled.length}</span>
                <ChevronDown size={13} />
              </button>
            )}
          </div>
          {handledOpen && handled.length > 0 && (
            <div className="group" style={{ marginTop: 6 }}>
              {handled.map(({ c, card, done, why }) => (
                <TaskLine
                  key={c.id}
                  c={c}
                  card={card}
                  done={done}
                  sub={why}
                  onToggle={done ? () => onRegister(c.id, false) : undefined}
                  onOpen={() => onOffer(c.id, '')}
                />
              ))}
            </div>
          )}
        </>
      )}
      {ending.count > 0 && (
        <>
          <div className="section-head">
            <h2>即將結束</h2>
            <span className="num">{ending.count}</span>
          </div>
          <div className="group">
            {ending.groups.map(([date, list]) => {
              if (endingShown >= 5) return null;
              if (list.length < 3 || openDates.includes(date)) {
                const rows = list.slice(0, openDates.includes(date) ? list.length : 5 - endingShown);
                endingShown += rows.length;
                return rows.map(c => (
                  <Line
                    key={c.id}
                    c={c}
                    card={cards.get(c.cardId)!}
                    icon={<CalendarClock size={18} style={{ color: 'var(--t2)' }} />}
                    sub={`${shortDate(c.end)} 結束`}
                    onOpen={() => onOffer(c.id, '')}
                  />
                ));
              }
              endingShown += 1;
              const holders = new Set(list.map(c => c.cardId)).size;
              return (
                <button key={date} className="cell" onClick={() => setOpenDates(v => [...v, date])}>
                  <CalendarClock size={18} style={{ color: 'var(--t2)' }} />
                  <div className="cell-main">
                    <span className="cell-title">
                      {list.length} 項活動 {shortDate(date)} 一起結束
                    </span>
                    <span className="cell-sub">{holders} 張卡 · 點開看全部</span>
                  </div>
                  <ChevronDown size={16} className="chev" />
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="section-head">
        <h2>我的卡片</h2>
        <span className="num">{data.cards.length} 張</span>
      </div>
      <div className="group">
        {grouped.map(({ card, offers }) => {
          const active = offers.filter(c => offerActive(c, card, today));
          const top = Math.max(0, ...active.filter(c => c.kind !== 'spend').map(c => c.rate));
          const planTag = isUnicard(card) ? unicardPlanMeta(unicardPlan(card)).label : '';
          return (
            <button key={card.id} className="cell" onClick={() => onCard(card.id)}>
              <CardArt card={card} compact />
              <div className="cell-main">
                <span className="cell-title">{card.name}</span>
                <span className="cell-sub">
                  {planTag ? `${planTag} · ` : ''}
                  {active.length} 項當期優惠{top > 0 && ` · 最高 ${top}%`}
                </span>
              </div>
              <ChevronRight size={16} className="chev" />
            </button>
          );
        })}
      </div>
    </>
  );
}

/** A registration to do: the ring marks it registered for this round, the rest opens the offer. */
function TaskLine({
  c,
  card,
  done,
  sub,
  onToggle,
  onOpen,
}: {
  c: Campaign;
  card: Card;
  done: boolean;
  sub: string;
  onToggle?: () => void;
  onOpen: () => void;
}) {
  return (
    <div className="cell task">
      {onToggle ? (
        <button
          className={`task-ring${done ? ' on' : ''}`}
          aria-pressed={done}
          aria-label={done ? `${c.name} 取消已登錄` : `${c.name} 標記為已登錄`}
          onClick={onToggle}
        >
          {done && <Check size={13} strokeWidth={2.6} />}
        </button>
      ) : (
        <span className="task-ring off" aria-hidden="true" />
      )}
      <button className="task-main" onClick={onOpen}>
        <div className="cell-main">
          <span className="cell-title">{c.name}</span>
          <span className="cell-sub clip">
            {card.name} · {sub}
          </span>
        </div>
        <span className={`rate num${c.kind === 'spend' ? ' dim' : ''}`}>{shortRate(c)}</span>
      </button>
    </div>
  );
}

function Line({
  c,
  card,
  icon,
  sub,
  onOpen,
}: {
  c: Campaign;
  card: Card;
  icon: React.ReactNode;
  sub: string;
  onOpen: () => void;
}) {
  return (
    <button className="cell" onClick={onOpen}>
      {icon}
      <div className="cell-main">
        <span className="cell-title">{c.name}</span>
        <span className="cell-sub clip">
          {card.name} · {sub}
        </span>
      </div>
      <span className={`rate num${c.kind === 'spend' ? ' dim' : ''}`}>{shortRate(c)}</span>
    </button>
  );
}
